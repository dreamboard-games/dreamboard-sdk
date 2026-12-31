import { hapticPatterns, type HapticStyle } from "../haptics.js";
import { AmbientCommandSchema } from "../ambient.js";
import { TutorialProgressSchema } from "../tutorial.js";
import { PlayerIdSchema } from "../domain/player-identity.js";
import { ViewCardSchema } from "../domain/cards.js";
import * as ReducerWireZod from "../runtime-schema";
import * as z from "zod";
import {
  DREAMBOARD_PLUGIN_PROTOCOL,
  DREAMBOARD_PLUGIN_PROTOCOL_VERSION,
} from "./protocol.js";
import { RuntimeJsonSchema } from "../runtime-json.js";
import {
  BoardProjectionSchema,
  ProjectedTileSchema,
} from "../seat-topology-schema.js";
import type {
  GameOutcome,
  GameplayBasis,
  PluginGameplayFrame,
  PluginSessionDescriptor,
  ZoneHandlesSnapshot,
} from "./frame.js";
import type {
  HostToPluginPayload,
  InteractionResult,
  PluginProtocolEnvelope,
  PluginToHostPayload,
} from "./protocol.js";

export const GameEventDetailSchema =
  ReducerWireZod.ProjectedGameEventDetailSchema;
export const SystemActionEventSchema = ReducerWireZod.SystemActionEventSchema;
export const GameEventSchema = ReducerWireZod.ProjectedGameEventSchema;
export const SeatProjectionBundleSchema =
  ReducerWireZod.SeatProjectionBundleSchema;

export { PlayerIdSchema } from "../domain/player-identity.js";

export const PluginPlayerSummarySchema = z
  .object({
    playerId: PlayerIdSchema,
    displayName: z.string(),
    color: z.string().optional(),
  })
  .strict();

const preferencesSchema = z
  .object({
    muted: z.boolean(),
    haptics: z.boolean(),
    volume: z.number().min(0).max(1).optional(),
    suppressFrameFeedback: z.boolean().optional(),
  })
  .strict();
const launchModeSchema = z.enum(["play", "rules", "tutorial"]);
export const PluginSessionDescriptorSchema = z
  .object({
    sessionId: z.string().min(1),
    players: z.array(PluginPlayerSummarySchema),
    mode: launchModeSchema.optional(),
    preferences: preferencesSchema.optional(),
    assets: z.record(z.string(), z.instanceof(Blob)).optional(),
  })
  .strict() satisfies z.ZodType<PluginSessionDescriptor>;

export {
  InteractionCommitPolicySchema,
  InputSelectionSchema,
  InputDomainSchema,
  InteractionChoiceOptionSchema,
  InteractionInputDescriptorSchema,
  InteractionAvailabilitySchema,
  InteractionDescriptorSchema,
} from "../interaction-schema.js";
import {
  InteractionDescriptorSchema,
  ZoneInteractionRefsSchema,
  ZoneMetadataSchema,
} from "../interaction-schema.js";
import {
  visitInteractionRefs,
  type CompactGameplayFrame,
} from "./compact-frame.js";

export const ZoneHandlesSnapshotSchema = z
  .object({
    metadata: ZoneMetadataSchema.optional(),
    tiles: z.array(ProjectedTileSchema),
    cardIds: z.array(z.string()),
    cardViewsById: z.record(z.string(), ViewCardSchema),
    cardBacksById: z.record(z.string(), z.string()),
    playableByCardId: z.record(
      z.string(),
      z.array(InteractionDescriptorSchema),
    ),
    shuffled: z.literal(true).optional(),
  })
  .strict() satisfies z.ZodType<ZoneHandlesSnapshot>;

export const SimultaneousPhaseSnapshotSchema =
  ReducerWireZod.SimultaneousPhaseProjectionSchema;

export const GameplayBasisSchema = z
  .object({
    sessionId: z.string().min(1),
    version: z.number().int().nonnegative(),
    actionSetVersion: z.string().min(1),
    perspectivePlayerId: PlayerIdSchema,
  })
  .strict() satisfies z.ZodType<GameplayBasis>;

export const GameOutcomeSchema =
  ReducerWireZod.GameOutcomeSchema satisfies z.ZodType<GameOutcome>;

const ProjectedViewSchema = z
  .record(z.string(), RuntimeJsonSchema)
  .superRefine((view, context) => {
    if (!Object.hasOwn(view, "boards")) return;
    const boards = BoardProjectionSchema.safeParse(view.boards);
    if (!boards.success) {
      for (const issue of boards.error.issues) {
        context.addIssue({
          code: "custom",
          path: ["boards", ...issue.path],
          message: issue.message,
        });
      }
    }
  });

export const SeatFrameSchema = z
  .object({
    players: z.array(PlayerIdSchema),
    causedBy: z.string().min(1).optional(),
    events: z.array(GameEventSchema).max(32),
    view: ProjectedViewSchema.nullable(),
    flow: z
      .object({
        currentPhase: z.string().nullable(),
        activePlayers: z.array(PlayerIdSchema),
        simultaneousPhase: SimultaneousPhaseSnapshotSchema.nullable(),
      })
      .strict(),
    availableInteractions: z.array(InteractionDescriptorSchema),
    zones: z.record(
      z.string(),
      z.record(z.string(), ZoneHandlesSnapshotSchema),
    ),
  })
  .strict();

export const PluginGameplayFrameSchema = SeatFrameSchema.extend({
  basis: GameplayBasisSchema,
}) satisfies z.ZodType<PluginGameplayFrame>;

export const CompactGameplayFrameSchema = PluginGameplayFrameSchema.omit({
  availableInteractions: true,
  zones: true,
})
  .extend({
    interactionsByRef: z.record(z.string(), InteractionDescriptorSchema),
    availableInteractionRefs: z.array(z.string()),
    zones: z.record(
      z.string(),
      z.record(z.string(), ZoneInteractionRefsSchema),
    ),
  })
  .superRefine((frame, context) => {
    const reachable = new Set<string>();
    visitInteractionRefs(frame, (ref, path) => {
      reachable.add(ref);
      if (!Object.hasOwn(frame.interactionsByRef, ref)) {
        context.addIssue({
          code: "custom",
          path,
          message: `Missing interaction reference '${ref}'.`,
        });
      }
    });
    for (const ref of Object.keys(frame.interactionsByRef)) {
      if (!reachable.has(ref)) {
        context.addIssue({
          code: "custom",
          path: ["interactionsByRef", ref],
          message: `Unused interaction reference '${ref}'.`,
        });
      }
    }
  }) satisfies z.ZodType<CompactGameplayFrame>;

/** Only rejections are standalone wire results; success accompanies a frame. */
export const InteractionResultSchema = z
  .object({
    type: z.literal("interaction.result"),
    clientActionId: z.string().min(1),
    accepted: z.literal(false),
    errorCode: z.string().min(1),
    message: z.string().optional(),
  })
  .strict() satisfies z.ZodType<
  Extract<InteractionResult, { accepted: false }>
>;

export const SubmitInteractionCommandSchema = z
  .object({
    type: z.literal("interaction.submit"),
    clientActionId: z.string().min(1),
    basis: GameplayBasisSchema,
    interactionId: z.string().min(1),
    params: RuntimeJsonSchema,
  })
  .strict();

export const CancelInteractionCommandSchema =
  SubmitInteractionCommandSchema.omit({ params: true })
    .extend({ type: z.literal("interaction.cancel") })
    .strict();

export const HostToPluginPayloadSchema = z.discriminatedUnion("type", [
  TutorialProgressSchema.extend({
    type: z.literal("runtime.tutorialProgress"),
  }),
  z
    .object({
      type: z.literal("runtime.preferences"),
      preferences: preferencesSchema,
      mode: launchModeSchema.optional(),
    })
    .strict(),
  z
    .object({
      type: z.literal("runtime.init"),
      session: PluginSessionDescriptorSchema,
    })
    .strict(),
  z
    .object({
      type: z.literal("runtime.assets"),
      assets: z.record(z.string().min(1), z.instanceof(Blob)),
    })
    .strict(),
  z
    .object({
      type: z.literal("gameplay.frame"),
      frame: PluginGameplayFrameSchema,
      acknowledgedClientActionId: z.string().min(1).optional(),
    })
    .strict(),
  z
    .object({
      type: z.literal("gameplay.compact-frame"),
      frame: CompactGameplayFrameSchema,
      acknowledgedClientActionId: z.string().min(1).optional(),
    })
    .strict(),
  InteractionResultSchema,
]) satisfies z.ZodType<HostToPluginPayload>;

export const PluginToHostPayloadSchema = z.discriminatedUnion("type", [
  z.object({ type: z.literal("runtime.ready") }).strict(),
  z.object({ type: z.literal("runtime.tutorialNext") }).strict(),
  z.object({ type: z.literal("runtime.tutorialPrev") }).strict(),
  z.object({ type: z.literal("runtime.tutorialReplay") }).strict(),
  z.object({ type: z.literal("runtime.exitMode") }).strict(),
  z.strictObject({
    type: z.literal("runtime.haptic"),
    style: z.enum(Object.keys(hapticPatterns) as HapticStyle[]),
  }),
  z.strictObject({
    type: z.literal("runtime.ambient"),
    ambient: AmbientCommandSchema.nullable(),
  }),
  z.strictObject({
    type: z.literal("runtime.presentation"),
    version: z.number().int().nonnegative(),
    busy: z.boolean(),
  }),
  z
    .object({
      type: z.literal("runtime.capabilities"),
      compactGameplayFrames: z.literal(true),
      supportsPresentation: z.literal(true).optional(),
      supportsFeedbackPreferences: z.literal(true).optional(),
      supportsAtomicSeatFollow: z.literal(true).optional(),
      supportsDynamicAssets: z.literal(true).optional(),
      ownsTurnFeedback: z.boolean().optional(),
      hasVisualRules: z.boolean().optional(),
      hasTutorial: z.boolean().optional(),
    })
    .strict(),
  z
    .object({
      type: z.literal("runtime.resume"),
      pendingClientActionId: z.string().min(1).optional(),
    })
    .strict(),
  z
    .object({
      type: z.literal("runtime.ack"),
      sequence: z.number().int().nonnegative(),
      clientReceivedAtMs: z.number().finite().optional(),
      clientRenderedAtMs: z.number().finite().optional(),
    })
    .strict(),
  SubmitInteractionCommandSchema,
  CancelInteractionCommandSchema,
  z
    .object({
      type: z.literal("runtime.error"),
      message: z.string(),
      code: z.string().optional(),
    })
    .strict(),
]) satisfies z.ZodType<PluginToHostPayload>;

export function createPluginProtocolEnvelopeSchema<Payload>(
  payloadSchema: z.ZodType<Payload>,
): z.ZodType<PluginProtocolEnvelope<Payload>> {
  return z
    .object({
      protocol: z.literal(DREAMBOARD_PLUGIN_PROTOCOL),
      version: z.literal(DREAMBOARD_PLUGIN_PROTOCOL_VERSION),
      channelId: z.string().min(1),
      sequence: z.number().int().nonnegative(),
      payload: payloadSchema,
    })
    .strict();
}

export const HostToPluginEnvelopeSchema = createPluginProtocolEnvelopeSchema(
  HostToPluginPayloadSchema,
);

export const PluginToHostEnvelopeSchema = createPluginProtocolEnvelopeSchema(
  PluginToHostPayloadSchema,
);

export function parsePluginSessionDescriptor(
  value: unknown,
): PluginSessionDescriptor {
  return PluginSessionDescriptorSchema.parse(value);
}

export function parsePluginGameplayFrame(value: unknown): PluginGameplayFrame {
  return PluginGameplayFrameSchema.parse(value);
}

export function parseHostToPluginEnvelope(
  value: unknown,
): PluginProtocolEnvelope<HostToPluginPayload> {
  return HostToPluginEnvelopeSchema.parse(value);
}

export function parsePluginToHostEnvelope(
  value: unknown,
): PluginProtocolEnvelope<PluginToHostPayload> {
  return PluginToHostEnvelopeSchema.parse(value);
}
