import * as z from "zod";
import { encodeCanonicalPluginRuntimeJson } from "./protocol/json.js";
import { RuntimeJsonSchema, type RuntimeJson } from "./runtime-json.js";

const seat = z.int().positive();
const text = z.string().trim().min(1);
const params = z.record(z.string(), RuntimeJsonSchema);

const action = z.strictObject({
  seat,
  interactionId: text,
  params,
});
const spotlight = text.optional();
const step = z.discriminatedUnion("kind", [
  z.strictObject({ kind: z.literal("explain"), message: text, spotlight }),
  z.strictObject({
    kind: z.literal("prompt"),
    message: text,
    spotlight,
    action,
    wrongHint: text,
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

export function matchesTutorialAction(
  action: TutorialAction,
  interactionId: string,
  params: RuntimeJson,
): boolean {
  return (
    action.interactionId === interactionId &&
    encodeCanonicalPluginRuntimeJson(action.params) ===
      encodeCanonicalPluginRuntimeJson(params)
  );
}

export const TutorialProgressSchema = z.strictObject({
  stepIndex: z.int().nonnegative(),
  complete: z.boolean(),
  hint: z.string().optional(),
});
export type TutorialProgress = z.infer<typeof TutorialProgressSchema>;
