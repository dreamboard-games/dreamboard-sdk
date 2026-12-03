import { ProjectedTileSchema } from "./seat-topology-schema.js";
import { SeatTileRefSchema } from "./domain/seat-reference.js";
import { ViewCardSchema } from "./domain/cards.js";
import * as z from "zod";
import { BoardSpaceTargetSchema } from "./board-target.js";
import { RuntimeJsonSchema } from "./runtime-json.js";

export const InteractionCommitPolicySchema = z.discriminatedUnion("mode", [
  z.object({ mode: z.literal("manual") }).strict(),
  z.object({ mode: z.literal("autoWhenReady") }).strict(),
]);

export const InputSelectionSchema = z.discriminatedUnion("mode", [
  z.object({ mode: z.literal("single") }).strict(),
  z
    .object({
      mode: z.literal("many"),
      min: z.number().int().nonnegative(),
      max: z.number().int().nonnegative().optional(),
      distinct: z.boolean().optional(),
    })
    .strict()
    .refine(({ min, max }) => max === undefined || max >= min, {
      path: ["max"],
      message: "Maximum selection count must be at least the minimum.",
    }),
]);

export const InteractionChoiceOptionSchema = z
  .object({
    value: z.string().nullable(),
    label: z.string(),
    icon: z.string().optional(),
    badge: z.string().optional(),
    description: z.string().optional(),
    disabled: z.boolean().optional(),
    disabledReason: z.string().optional(),
  })
  .strict();

const selection = { selection: InputSelectionSchema.optional() };
export const InputDomainSchema = z.discriminatedUnion("type", [
  z.strictObject({
    type: z.literal("cardTarget"),
    projection: z.literal("resolved"),
    targetKind: z.literal("card"),
    zoneIds: z.array(z.string()),
    eligibleTargets: z.array(z.string()),
    ...selection,
  }),
  z.strictObject({
    type: z.literal("tileTarget"),
    projection: z.literal("resolved"),
    targetKind: z.literal("tile"),
    zoneIds: z.array(z.string()),
    boardIds: z.array(z.string()),
    eligibleTargets: z.array(SeatTileRefSchema),
    ...selection,
  }),
  z.discriminatedUnion("valueKind", [
    z.strictObject({
      type: z.literal("boardTarget"),
      projection: z.literal("resolved"),
      targetKind: z.enum(["edge", "vertex", "space"]),
      boardId: z.string(),
      valueKind: z.literal("board-id"),
      eligibleTargets: z.array(z.string()),
      ...selection,
    }),
    z.strictObject({
      type: z.literal("boardTarget"),
      projection: z.literal("resolved"),
      targetKind: z.literal("space"),
      boardBaseId: z.string(),
      valueKind: z.literal("board-space"),
      eligibleTargets: z.array(BoardSpaceTargetSchema),
      ...selection,
    }),
  ]),
  z.strictObject({
    type: z.literal("zonePosition"),
    /** Each zone host a component may be placed in, and how many it holds now. */
    zones: z.array(
      z.strictObject({
        zoneId: z.string(),
        hostId: z.string(),
        size: z.number().int().nonnegative(),
      }),
    ),
    ...selection,
  }),
  z.strictObject({
    type: z.literal("resourceMap"),
    resources: z.array(
      z.strictObject({
        resourceId: z.string(),
        label: z.string().optional(),
        icon: z.string().optional(),
        min: z.number(),
        max: z.number(),
      }),
    ),
    ...selection,
  }),
  z.strictObject({
    type: z.literal("boundedNumber"),
    min: z.number(),
    max: z.number(),
    step: z.number().optional(),
    ...selection,
  }),
  z.strictObject({
    type: z.literal("choice"),
    choices: z.array(InteractionChoiceOptionSchema),
    ...selection,
  }),
  z.strictObject({
    type: z.literal("choiceList"),
    choices: z.array(
      InteractionChoiceOptionSchema.extend({ value: z.string() }),
    ),
    min: z.number().int().optional(),
    max: z.number().int().optional(),
    ...selection,
  }),
]);

export const InteractionInputDescriptorSchema = z
  .object({
    key: z.string().min(1),
    kind: z.enum([
      "form",
      "board-vertex",
      "board-edge",
      "tile",
      "board-space",
      "card",
      "position",
      "rng",
    ]),
    domain: InputDomainSchema,
    defaultValue: RuntimeJsonSchema.optional(),
  })
  .strict();

export const InteractionAvailabilitySchema = z.discriminatedUnion("status", [
  z.object({ status: z.literal("available") }).strict(),
  z.object({ status: z.literal("notYourTurn"), reason: z.string() }).strict(),
  z
    .object({
      status: z.literal("blocked"),
      reason: z.string(),
      code: z.string().optional(),
    })
    .strict(),
]);

const InteractionBaseSchema = z
  .object({
    phaseName: z.string().min(1),
    interactionKey: z.string().min(1),
    interactionId: z.string().min(1),
    label: z.string().min(1),
    help: z.string().optional(),
    zoneId: z.string().optional(),
    zoneIds: z.array(z.string()).optional(),
    commit: InteractionCommitPolicySchema,
    descriptorDigest: z.string().optional(),
    actorSeat: z.number().int().optional(),
    draftDigest: z.string().optional(),
    inputs: z.array(InteractionInputDescriptorSchema),
    step: z
      .object({
        index: z.number().int().nonnegative(),
        total: z.number().int().positive(),
        selected: z.record(z.string(), RuntimeJsonSchema),
        canCancel: z.boolean(),
      })
      .strict()
      .optional(),
    availability: InteractionAvailabilitySchema,
    reasons: z
      .array(
        z
          .object({
            ruleId: z.string(),
            errorCode: z.string(),
          })
          .strict(),
      )
      .optional(),
  })
  .strict();

export const InteractionDescriptorSchema = InteractionBaseSchema.extend({
  kind: z.literal("action"),
}).strict();

/** Public display information for an already disclosed zone host. */
export const ZoneMetadataSchema = z.strictObject({
  name: z.string(),
  scope: z.enum(["shared", "perPlayer", "attached"]),
  visibility: z.enum(["public", "ownerOnly", "hidden"]),
});
export type ZoneMetadata = Readonly<z.infer<typeof ZoneMetadataSchema>>;

export const ZoneInteractionRefsSchema = z.strictObject({
  metadata: ZoneMetadataSchema.optional(),
  tiles: z.array(ProjectedTileSchema),
  cardIds: z.array(z.string()),
  cardViewsById: z.record(z.string(), ViewCardSchema),
  cardBacksById: z.record(z.string(), z.string()),
  playableByCardId: z.record(z.string(), z.array(z.string())),
  shuffled: z.literal(true).optional(),
});

type DeepReadonly<T> = T extends string | number | boolean | null | undefined
  ? T
  : T extends readonly (infer Item)[]
    ? readonly DeepReadonly<Item>[]
    : T extends object
      ? { readonly [K in keyof T]: DeepReadonly<T[K]> }
      : T;
export type InputDomain = DeepReadonly<z.infer<typeof InputDomainSchema>>;
export type InputSelection = DeepReadonly<z.infer<typeof InputSelectionSchema>>;
export type InteractionCommitPolicy = z.infer<
  typeof InteractionCommitPolicySchema
>;
export type InteractionChoiceOption = DeepReadonly<
  z.infer<typeof InteractionChoiceOptionSchema>
>;
export type InteractionInputDescriptor = Readonly<
  Omit<z.infer<typeof InteractionInputDescriptorSchema>, "domain">
> & { readonly domain: InputDomain };
export type InteractionAvailability = DeepReadonly<
  z.infer<typeof InteractionAvailabilitySchema>
>;
type DescriptorData = z.infer<typeof InteractionDescriptorSchema>;
export type InteractionDescriptor = Readonly<
  Omit<DescriptorData, "inputs" | "step" | "zoneIds" | "reasons">
> & {
  readonly inputs: readonly InteractionInputDescriptor[];
  readonly zoneIds?: readonly string[];
  readonly reasons?: readonly Readonly<
    NonNullable<DescriptorData["reasons"]>[number]
  >[];
  readonly step?: Readonly<
    Omit<NonNullable<DescriptorData["step"]>, "selected">
  > & {
    readonly selected: Readonly<
      NonNullable<DescriptorData["step"]>["selected"]
    >;
  };
};
export type InteractionDiagnosticReason = NonNullable<
  InteractionDescriptor["reasons"]
>[number];
export type ZoneInteractionRefs = DeepReadonly<
  z.infer<typeof ZoneInteractionRefsSchema>
>;
