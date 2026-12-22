export type { ChoiceInput } from "./reducer/inputs/formInput";
export type { ManyInputCollector } from "./reducer/inputs/many";
export type {
  AnyPhaseBuilder,
  ZoneIdOf,
  ResourceIdOf,
  CardIdOf,
} from "./reducer/authoring/phase-types";
export {
  type BoundInputBuilders,
  type BoundTargetPredicate,
  type ContractTypes,
  type ContractWithPhases,
  type GameAuthoring,
  type PhaseAuthoring,
  type PhaseAction,
  type PhaseCardInput,
  type PhasePositionInput,
  type PhaseTypes,
} from "./reducer/authoring/contract-authoring";
export { createGame } from "./reducer/authoring/game";
export type {
  ReducerGameDefinition,
  ReducerGameDefinitionInput,
} from "./reducer/model";
export { gameEvent } from "./reducer/game-event";
export type {
  GameEvent,
  GameEventDetail,
  InteractionRule,
  ReducerValidationResult,
  SystemActionEvent,
  ValidationIssue,
} from "./reducer/model";
export {
  many,
  type BoardTargetPredicate,
  type CardTargetPredicate,
  type TileTargetPredicate,
  type ChoiceOptionsFactory,
  type ChoiceTargetOption,
  type ChoiceTargetPredicate,
  type ManyOptions,
  type BoardSpaceTarget,
  type PositionTarget,
  type TargetContext,
  type TargetPredicate,
  type TargetPredicateArgs,
} from "./reducer/inputs";
export {
  normalizeCommandParams,
  sparseCounts,
  sparseMap,
  type SparseCounts,
  type SparseMap,
} from "./reducer/schema-helpers";
export { FrameworkErrorCodes } from "./reducer/model";
export { defineBots } from "./reducer/bundle/define-bots";
export {
  defineDevScenarios,
  type DefinedDevScenarios,
  type DevScenarioAction,
  type DevScenarioDefinition,
  type DevScenarioDomainState,
  type DevScenarioStatePatch,
} from "./reducer/bundle/define-dev-scenarios";
export { createReducerBundle } from "./reducer/bundle";
export type { ReducerBundle, ReducerBundleOptions } from "./reducer/bundle";
export { noopDiagnosticsSink } from "./reducer/diagnostics";
export type {
  DispatchTraceSummaryEntry,
  ReducerDiagnosticEvent,
  ReducerDiagnosticsSink,
} from "./reducer/diagnostics";
export type {
  ReducerTransaction,
  ReducerTransactionOutcome,
  RotateZoneArgs,
} from "./reducer/transaction";
export { asPlayerId, isPlayerId, type PlayerId } from "./reducer/per-player";
export { memoize } from "./reducer/memoize";
// Flat `getX` table helpers were removed from the public surface in favour
// of the opinionated `q.*` namespace returned by `createTableQueries` /
// `createStateQueries` (also injected into every reducer callback as `q`).
export {
  createTableQueries,
  createStateQueries,
} from "./reducer/table-queries";
export type {
  TableQueries,
  TableQueriesOfState,
  GameOutcome,
  OutcomeResult,
  OutcomeScoreComponent,
  OutcomeStanding,
  OutcomeTieBreak,
} from "./reducer/model";

export { compileManifest } from "./reducer/manifest/compiler";
export { parseTopologyManifestJson } from "./reducer/manifest/parse-json";
export type {
  AuthoredManifest,
  ValidatedManifest,
  CompiledManifest,
  ManifestIdsOf,
  ManifestTable,
} from "./reducer/manifest/types";

export {
  hexagon,
  rectangle,
  ring,
  spiral,
  fromCoordinates,
} from "./reducer/manifest/hex-tiles";

/** Public worker ABI and wire schemas. */
export {
  assertReducerBundleContract,
  REDUCER_CONTRACT_VERSION,
} from "./shared/worker-contract";
export type {
  MaybePromise,
  ReducerBundleContract,
} from "./shared/worker-contract";
export type * as ReducerWire from "./shared/runtime-types";
export * as ReducerWireZod from "./shared/runtime-schema";
export { materializeManifestTable } from "./reducer/manifest/materialize";

export {
  defineTopologyManifest,
  type TypedTopologyManifest,
} from "./reducer/manifest/authoring.js";

export type { GameTopologyManifest } from "./shared/domain/manifest.js";
export type {
  SquareBoardSpec,
  TileTypeSpec,
  TileSeedSpec,
  PublicTileAppearance,
  TileFaceAudience,
  AuthoredTileFaceAudience,
  TileDisclosure,
  AuthoredTileDisclosure,
} from "./shared/domain/contracts.js";

export type {
  SeatTileRef,
  SeatSpaceRef,
} from "./shared/domain/seat-reference.js";

export * as z from "zod";
export { ref } from "./reducer/manifest/field-schemas";
export type {
  FieldSchema,
  FieldsInput,
  FieldsOutput,
} from "./reducer/manifest/field-schemas";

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
  tileSpaceId,
  parseTileSpaceId,
  type TileSpaceId,
} from "./shared/domain/tile-space.js";
export {
  cardSlotHostId,
  parseCardSlotHostId,
  type CardSlotHostId,
  type CardSlotSpec,
  type CardSlotRect,
  type CardSlotComponentKind,
  type CardSlotFace,
} from "./shared/domain/card-slot.js";
export {
  boardEdgeId,
  boardVertexId,
  parseBoardElementId,
} from "./shared/domain/board-element.js";
export type {
  BoardEdgeId,
  BoardVertexId,
} from "./shared/domain/board-identities.js";

export { materializeTutorialInitialization } from "./reducer/manifest/tutorial-initialization.js";
