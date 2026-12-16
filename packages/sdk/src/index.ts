export {
  DREAMBOARD_SDK_PACKAGE_SET,
  DREAMBOARD_SDK_PACKAGES,
  DREAMBOARD_SDK_VERSION,
  type DreamboardSdkPackageName,
  type DreamboardSdkPackageSet,
} from "./package-set.js";
export {
  createGameInstance,
  AmbiguousTargetError,
} from "./headless/instance.js";
export type * from "./headless/model.js";
export * from "./headless/sources/index.js";

export {
  shortcutsFeature,
  type ShortcutBinding,
  type InteractionShortcutBinding,
  type LocalShortcutBinding,
  type ShortcutActivity,
  type ShortcutResult,
  type ShortcutOptions,
  type ShortcutTarget,
  type ShortcutZoneTarget,
  type ShortcutHint,
  type ShortcutsController,
} from "./headless/features/shortcuts.js";
export * from "./headless/features/feedback.js";
export * from "./shared/ambient.js";
export * from "./shared/haptics.js";
export * from "./headless/features/hand.js";
export * from "./headless/features/board.js";
export * from "./headless/features/drag.js";
export * from "./headless/features/pan-zoom.js";
export {
  originsFeature,
  type CardOrigin,
  type ZoneShuffle,
} from "./headless/features/origins.js";
export * from "./headless/gesture.js";
export * from "./headless/fan.js";
export * from "./headless/hand-fan.js";

export type {
  ActionInteractionDescriptor,
  GameEvent,
  GameEventDetail,
  GameOutcome,
  GameplayBasis,
  InteractionAvailability,
  InteractionChoiceOption,
  InteractionCommitPolicy,
  InteractionDescriptor,
  InteractionDiagnosticReason,
  InteractionInputDescriptor,
  InputDomain,
  InputSelection,
  OutcomeResult,
  OutcomeScoreComponent,
  OutcomeStanding,
  OutcomeTieBreak,
  PlayerId,
  PluginGameplayFrame,
  PluginPlayerSummary,
  PluginSessionDescriptor,
  PluginPreferences,
  PluginLaunchMode,
  ReducerSeatProjectionBundle,
  SimultaneousPhaseSnapshot,
  SystemActionEvent,
  ZoneHandlesSnapshot,
} from "./shared/protocol/frame.js";
export type { RuntimeJson } from "./shared/runtime-json.js";
export type {
  ActionSetVersionInput,
  HostToPluginEnvelope,
  HostToPluginPayload,
  InteractionResult,
  PluginProtocolEnvelope,
  PluginToHostEnvelope,
  PluginToHostPayload,
  SubmitInteractionCommand,
  CancelInteractionCommand,
} from "./shared/protocol/protocol.js";
export {
  DREAMBOARD_PLUGIN_PROTOCOL,
  DREAMBOARD_PLUGIN_PROTOCOL_VERSION,
} from "./shared/protocol/protocol.js";
export {
  canonicalizePluginRuntimeJson,
  computePluginActionSetVersion,
  digestPluginCommandRequest,
  digestPluginGameplayFrame,
  digestPluginRuntimeJson,
  encodeCanonicalPluginRuntimeJson,
} from "./shared/protocol/digest.js";
export {
  type MaterializePluginGameplayFrameInput,
  materializePluginGameplayFrame,
  materializeCompactGameplayFrame,
} from "./shared/protocol/projection.js";
export {
  GameEventDetailSchema,
  GameEventSchema,
  GameOutcomeSchema,
  GameplayBasisSchema,
  HostToPluginEnvelopeSchema,
  HostToPluginPayloadSchema,
  InputDomainSchema,
  InteractionAvailabilitySchema,
  InteractionCommitPolicySchema,
  InteractionDescriptorSchema,
  InteractionInputDescriptorSchema,
  PluginGameplayFrameSchema,
  SeatFrameSchema,
  PluginPlayerSummarySchema,
  PluginSessionDescriptorSchema,
  PluginToHostEnvelopeSchema,
  PluginToHostPayloadSchema,
  SeatProjectionBundleSchema,
  SimultaneousPhaseSnapshotSchema,
  InteractionResultSchema,
  SystemActionEventSchema,
  SubmitInteractionCommandSchema,
  CancelInteractionCommandSchema,
  CompactGameplayFrameSchema,
  ZoneHandlesSnapshotSchema,
  createPluginProtocolEnvelopeSchema,
  parseHostToPluginEnvelope,
  parsePluginGameplayFrame,
  parsePluginSessionDescriptor,
  parsePluginToHostEnvelope,
} from "./shared/protocol/schema.js";

export { RuntimeJsonSchema } from "./shared/runtime-json.js";
export * from "./shared/protocol/gameplay-wire.js";
export {
  hydrateCompactGameplayFrame,
  type CompactGameplayFrame,
} from "./shared/protocol/compact-frame.js";
export { ViewCardSchema } from "./shared/domain/cards.js";
export type { ViewCard } from "./shared/domain/cards.js";

export {
  perPlayerInstanceId,
  parsePerPlayerInstanceId,
  type PerPlayerInstanceId,
  type PerPlayerInstanceFamily,
} from "./shared/domain/per-player-instance.js";

export {
  boardSpaceHostId,
  parseBoardSpaceHostId,
  type BoardSpaceHostId,
} from "./shared/domain/board-space-host.js";

export {
  cardSlotHostId,
  parseCardSlotHostId,
  type CardSlotHostId,
  type CardSlotSpec,
  type CardSlotRect,
  type CardSlotComponentKind,
  type CardSlotFace,
} from "./shared/domain/card-slot.js";

export type {
  SeatTileRef,
  SeatSpaceRef,
} from "./shared/domain/seat-reference.js";
export type {
  ProjectedTile,
  SeatBoardTopology,
} from "./shared/seat-topology-schema.js";
export {
  boardEdgeId,
  boardVertexId,
  parseBoardElementId,
} from "./shared/domain/board-element.js";
export type {
  BoardEdgeId,
  BoardVertexId,
} from "./shared/domain/board-identities.js";

export * from "./headless/features/card-selection.js";

export {
  PLAYER_SEAT_COLORS,
  playerSeatColor,
} from "./shared/protocol/players.js";

export * from "./headless/table-types.js";
export type { ZoneMetadata } from "./shared/interaction-schema.js";

export * from "./shared/tutorial.js";
export * from "./headless/features/presentation.js";
