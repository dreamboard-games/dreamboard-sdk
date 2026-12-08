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
const spotlight = text.optional();
const step = z.discriminatedUnion("kind", [
  z.strictObject({
    kind: z.literal("explain"),
    message: text,
    spotlight,
    banner: PresentationBannerSchema.optional(),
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

/** Data shared by the compiled lesson and its isolated host. Seat numbers start at one. */
export const TutorialDefinitionSchema = z
  .strictObject({
    title: text,
    estimatedSeconds: z.int().positive().optional(),
    setup: z.strictObject({
      players: seat,
      learnerSeat: seat,
      seed: z.int(),
      options: params.optional(),
      actions: z.array(action).optional(),
    }),
    steps: z.array(step).min(1),
  })
  .superRefine(({ setup, steps }, context) => {
    function checkSeat(value: number, path: (string | number)[]) {
      if (value > setup.players)
        context.addIssue({
          code: "custom",
          message: "Seat exceeds the tutorial roster.",
          path,
        });
    }
    checkSeat(setup.learnerSeat, ["setup", "learnerSeat"]);
    setup.actions?.forEach((move, i) =>
      checkSeat(move.seat, ["setup", "actions", i, "seat"]),
    );
    steps.forEach((step, i) => {
      if (step.kind === "prompt" && step.action.seat !== setup.learnerSeat)
        context.addIssue({
          code: "custom",
          message: "Prompt actions belong to the learner.",
          path: ["steps", i, "action", "seat"],
        });
      if (step.kind === "scripted")
        step.actions.forEach((move, j) =>
          checkSeat(move.seat, ["steps", i, "actions", j, "seat"]),
        );
    });
  });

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

export const TutorialProgressSchema = z.strictObject({
  stepIndex: z.int().nonnegative(),
  complete: z.boolean(),
  hint: z.string().optional(),
});
export type TutorialProgress = z.infer<typeof TutorialProgressSchema>;
