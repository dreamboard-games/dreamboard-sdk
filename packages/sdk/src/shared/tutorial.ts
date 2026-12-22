import * as z from "zod";
import type { InteractionDescriptor } from "./interaction-schema.js";
import { encodeCanonicalPluginRuntimeJson } from "./protocol/json.js";
import { RuntimeJsonSchema, type RuntimeJson } from "./runtime-json.js";
import { PresentationBannerSchema } from "./presentation-banner.js";

const seat = z.int().positive();
const text = z.string().trim().min(1);
const params = z.record(z.string(), RuntimeJsonSchema);
const index = z.int().nonnegative();

const action = z
  .strictObject({
    seat,
    interactionId: text,
    params,
    targetIndices: z
      .record(z.string(), z.union([index, z.array(index)]))
      .optional(),
  })
  .refine(
    (move) =>
      Object.keys(move.targetIndices ?? {}).every(
        (key) => !(key in move.params),
      ),
    {
      message:
        "A tutorial input must use either a literal value or a projected target.",
    },
  );

const setupBase = {
  players: seat,
  learnerSeat: seat,
  actions: z.array(action).optional(),
};

/** Start from a fresh seeded game, or from a dev scenario registered on the reducer bundle. */
export const TutorialSetupSchema = z.union([
  z.strictObject({
    ...setupBase,
    seed: z.int(),
    options: params.optional(),
    scenario: z.never().optional(),
  }),
  z.strictObject({
    ...setupBase,
    scenario: text,
    seed: z.never().optional(),
    options: z.never().optional(),
  }),
]);

export const TutorialPromptLineSchema = z.strictObject({
  text,
  cue: text.optional(),
  banner: PresentationBannerSchema.optional(),
});

const spotlight = text.optional();

export const TutorialStepSchema = z.discriminatedUnion("kind", [
  z.strictObject({
    kind: z.literal("explain"),
    prompts: z.array(TutorialPromptLineSchema).min(1),
    vignette: text.optional(),
    spotlight,
    focusCard: text.optional(),
  }),
  z.strictObject({
    kind: z.literal("prompt"),
    message: text,
    spotlight,
    action,
    wrongHint: text,
    onWrong: z.enum(["block", "rewind"]).optional(),
  }),
  z.strictObject({
    kind: z.literal("scripted"),
    message: text.optional(),
    actions: z.array(action).min(1),
  }),
]);

export const TutorialChapterSchema = z.strictObject({
  id: text,
  title: text,
  setup: TutorialSetupSchema.optional(),
  steps: z.array(TutorialStepSchema).min(1),
});

/** Data shared by the compiled lesson and its isolated host. Seat numbers start at one. */
export const TutorialDefinitionSchema = z
  .strictObject({
    title: text,
    estimatedSeconds: z.int().positive().optional(),
    chapters: z.array(TutorialChapterSchema).min(1),
  })
  .superRefine(({ chapters }, context) => {
    const seenIds = new Set<string>();
    let activeSetup: z.infer<typeof TutorialSetupSchema> | undefined;

    chapters.forEach((chapter, chapterIndex) => {
      if (seenIds.has(chapter.id)) {
        context.addIssue({
          code: "custom",
          message: `Duplicate tutorial chapter id "${chapter.id}".`,
          path: ["chapters", chapterIndex, "id"],
        });
      }
      seenIds.add(chapter.id);

      if (chapter.setup) {
        activeSetup = chapter.setup;
      } else if (chapterIndex === 0) {
        context.addIssue({
          code: "custom",
          message: "The first tutorial chapter must declare a setup.",
          path: ["chapters", 0, "setup"],
        });
        return;
      }

      if (!activeSetup) return;
      const setup = activeSetup;

      function checkSeat(value: number, path: (string | number)[]) {
        if (value > setup.players) {
          context.addIssue({
            code: "custom",
            message: "Seat exceeds the tutorial roster.",
            path,
          });
        }
      }

      if (chapter.setup) {
        checkSeat(setup.learnerSeat, [
          "chapters",
          chapterIndex,
          "setup",
          "learnerSeat",
        ]);
        setup.actions?.forEach((move, actionIndex) =>
          checkSeat(move.seat, [
            "chapters",
            chapterIndex,
            "setup",
            "actions",
            actionIndex,
            "seat",
          ]),
        );
      }

      chapter.steps.forEach((step, stepIndex) => {
        if (step.kind === "prompt" && step.action.seat !== setup.learnerSeat) {
          context.addIssue({
            code: "custom",
            message: "Prompt actions belong to the learner.",
            path: [
              "chapters",
              chapterIndex,
              "steps",
              stepIndex,
              "action",
              "seat",
            ],
          });
        }
        if (step.kind === "scripted") {
          step.actions.forEach((move, actionIndex) =>
            checkSeat(move.seat, [
              "chapters",
              chapterIndex,
              "steps",
              stepIndex,
              "actions",
              actionIndex,
              "seat",
            ]),
          );
        }
      });
    });
  });

export type TutorialSetup = z.infer<typeof TutorialSetupSchema>;
export type TutorialSeededSetup = Extract<TutorialSetup, { seed: number }>;
export type TutorialPromptLine = z.infer<typeof TutorialPromptLineSchema>;
export type TutorialStep = z.infer<typeof TutorialStepSchema>;
export type TutorialChapter = z.infer<typeof TutorialChapterSchema>;
export type TutorialDefinition = z.infer<typeof TutorialDefinitionSchema>;
export type TutorialAction = z.infer<typeof action>;

export function defineTutorial(input: unknown): TutorialDefinition {
  return TutorialDefinitionSchema.parse(input);
}

/** Bind positional choices to the acting seat's currently disclosed eligible targets. */
export function resolveTutorialParams(
  action: TutorialAction,
  interactions: readonly InteractionDescriptor[],
): Record<string, RuntimeJson> {
  if (!action.targetIndices) return action.params;
  const result = { ...action.params };
  const descriptor = interactions.find(
    (entry) => entry.interactionId === action.interactionId,
  );
  for (const [key, selection] of Object.entries(action.targetIndices)) {
    const domain = descriptor?.inputs.find(
      (input) => input.key === key,
    )?.domain;
    if (!domain || !("eligibleTargets" in domain)) {
      throw new Error(
        `Tutorial input ${action.interactionId}.${key} has no projected targets.`,
      );
    }
    const targets = domain.eligibleTargets;
    function resolve(index: number) {
      const target = targets[index];
      if (target === undefined)
        throw new Error(
          `Tutorial target ${index} is unavailable for ${action.interactionId}.${key}.`,
        );
      return target;
    }
    result[key] = Array.isArray(selection)
      ? selection.map(resolve)
      : resolve(selection);
  }
  return result;
}

/** Extract resolved entity/card target IDs from a tutorial action for automatic UI highlighting. */
export function resolveTutorialTargetIds(
  action: TutorialAction,
  interactions: readonly InteractionDescriptor[],
): string[] {
  const resolved = resolveTutorialParams(action, interactions);
  const descriptor = interactions.find(
    (entry) => entry.interactionId === action.interactionId,
  );
  if (!descriptor) return [];
  const ids: string[] = [];
  for (const input of descriptor.inputs) {
    if (!("eligibleTargets" in input.domain)) continue;
    const value = resolved[input.key];
    if (typeof value === "string") {
      ids.push(value);
    } else if (Array.isArray(value)) {
      for (const item of value) {
        if (typeof item === "string") ids.push(item);
      }
    }
  }
  return ids;
}

export function matchesTutorialAction(
  action: TutorialAction,
  interactionId: string,
  params: RuntimeJson,
  interactions: readonly InteractionDescriptor[],
): boolean {
  return (
    action.interactionId === interactionId &&
    encodeCanonicalPluginRuntimeJson(
      resolveTutorialParams(action, interactions),
    ) === encodeCanonicalPluginRuntimeJson(params)
  );
}

export function getTutorialStep(
  lesson: TutorialDefinition,
  chapterIndex: number,
  stepIndex: number,
): { chapter: TutorialChapter; step: TutorialStep } | undefined {
  const chapter = lesson.chapters[chapterIndex];
  const step = chapter?.steps[stepIndex];
  return chapter && step ? { chapter, step } : undefined;
}

export const TutorialProgressSchema = z.strictObject({
  chapterIndex: z.int().nonnegative(),
  stepIndex: z.int().nonnegative(),
  complete: z.boolean(),
  canGoBack: z.boolean(),
  hint: z.string().optional(),
  targetIds: z.array(z.string()).optional(),
});
export type TutorialProgress = z.infer<typeof TutorialProgressSchema>;
