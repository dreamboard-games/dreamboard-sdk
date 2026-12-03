import type { RuntimeTableRecord } from "../../model";
import {
  createSeatDisclosure,
  type SeatDisclosure,
} from "./tile-disclosure.js";
import { projectSeatDescriptor } from "./seat-interactions.js";
import type { ProjectedTile } from "../../../shared/seat-topology-schema.js";
import { BoardProjectionSchema } from "../../../shared/seat-topology-schema.js";
import type { GameEvent } from "../../../shared/domain/results.js";
import type { ViewCard } from "../../../shared/domain/cards.js";
import { createTableQueries } from "../../table-queries";
import type { RuntimeJson } from "../../../shared/runtime-json";
import {
  canonicalizePluginRuntimeJson as toCanonicalJson,
  encodeCanonicalPluginRuntimeJson as canonicalJson,
  digestPluginRuntimeJson as hashJson,
} from "../../../shared/protocol/json";
import type * as Wire from "../../../shared/runtime-types";
import type {
  PhaseMapOf,
  ReducerGameContractLike,
  ViewOfContract,
} from "../../model";
import type {
  InteractionDescriptorShape,
  createInteractionResolver,
} from "./interaction-resolver";
import type {
  TrustedDomainState,
  TrustedManifest,
  TrustedPhaseName,
  TrustedPlayerId,
  TrustedRuntimeScope,
  TrustedSessionState,
  TrustedState,
} from "./runtime-scope";
import {
  createProjectionContext,
  type ProjectionContext,
} from "./projection-context";
import { collectCardZoneIds } from "./collector-introspection";
import { concealCards, type CardConcealment } from "./card-concealment";
import {
  isSimultaneousPhase,
  resolveSimultaneousActors,
  SIMULTANEOUS_SUBMIT_INTERACTION_ID,
  simultaneousSubmitInteraction,
} from "./simultaneous-player";

type ProjectionMode = "full" | "actionsOnly";

function projectEvents(
  events: readonly GameEvent[],
  playerId: string,
  disclosure: SeatDisclosure,
): Wire.ProjectedGameEvent[] {
  return events.flatMap(({ audience, details, ...event }) => {
    if (audience.kind === "seats" && !audience.playerIds.includes(playerId))
      return [];
    const projected = (details ?? []).flatMap<Wire.ProjectedGameEventDetail>(
      (detail) => {
        if (typeof detail.value !== "object")
          return [{ ...detail, value: detail.value }];
        const tile = disclosure.tile(detail.value.tileId);
        return tile?.disclosure === "visible"
          ? [
              {
                label: detail.label,
                value: { kind: "tile" as const, ref: tile.ref },
              },
            ]
          : [];
      },
    );
    return [{ ...event, ...(projected.length ? { details: projected } : {}) }];
  });
}
type ProjectionTimingMetadata = {
  resolveAvailableInteractionsMs: number;
  resolveViewMs: number;
  resolveZoneHandlesMs: number;
  descriptorHashMs: number;
};
type DescriptorRegistry = {
  add(descriptor: InteractionDescriptorShape, actorSeat: number): string;
  entries(): Record<string, InteractionDescriptorShape>;
};

type InteractionResolverFor<
  Contract extends ReducerGameContractLike,
  Definitions extends PhaseMapOf<Contract>,
  View extends ViewOfContract<Contract>,
> = ReturnType<typeof createInteractionResolver<Contract, Definitions, View>>;

export function createProjectionBuilder<
  Contract extends ReducerGameContractLike,
  Definitions extends PhaseMapOf<Contract>,
  View extends ViewOfContract<Contract>,
>(
  scope: TrustedRuntimeScope<Contract, Definitions, View>,
  interactions: InteractionResolverFor<Contract, Definitions, View>,
) {
  type SessionState = TrustedSessionState<Contract>;
  type DomainState = TrustedDomainState<Contract>;
  type State = TrustedState<Contract>;
  type PhaseName = TrustedPhaseName<Contract, Definitions, View>;
  type PlayerId = TrustedPlayerId<Contract>;

  function createDescriptorRegistry(
    timing: ProjectionTimingMetadata,
  ): DescriptorRegistry {
    const byRef: Record<string, InteractionDescriptorShape> = {};
    const byHash = new Map<string, string>();
    const byDescriptor = new Map<string, string>();
    return {
      add(descriptor, actorSeat) {
        return measureProjectionTiming(timing, "descriptorHashMs", () => {
          // Cards in the same zone often offer the same descriptor. Reuse its
          // reference before computing replay digests, which are seat-scoped.
          const key = `${actorSeat}:${canonicalJson(descriptor)}`;
          const cached = byDescriptor.get(key);
          if (cached) return cached;

          const enriched = descriptorWithBrowserReplayDigests(
            descriptor,
            actorSeat,
          );
          const fingerprint = canonicalJson(enriched);
          const existing = byHash.get(fingerprint);
          if (existing) {
            byDescriptor.set(key, existing);
            return existing;
          }
          const base =
            typeof enriched.interactionId === "string" &&
            enriched.interactionId.length > 0
              ? enriched.interactionId
              : "interaction";
          const ref = `${base}:${fnv1a64(fingerprint)}`;
          byDescriptor.set(key, ref);
          byHash.set(fingerprint, ref);
          byRef[ref] = enriched;
          return ref;
        });
      },
      entries() {
        return byRef;
      },
    };
  }

  function concealFor(
    combinedState: State,
    playerId: PlayerId,
    concealment: CardConcealment,
    disclosure: SeatDisclosure,
    descriptor: InteractionDescriptorShape,
  ) {
    return projectSeatDescriptor(
      descriptor,
      interactions.inputCollectors(
        combinedState,
        playerId,
        descriptor.interactionId,
      ),
      disclosure,
      concealment,
    );
  }

  function resolveZoneHandlesFor(
    combinedState: State,
    playerId: PlayerId,
    actorSeat: number,
    projection: ProjectionContext<DomainState, TrustedManifest<Contract>>,
    registry: DescriptorRegistry,
    concealment: CardConcealment,
    disclosure: SeatDisclosure,
  ) {
    const phaseName = combinedState.flow.currentPhase as PhaseName;
    const q = createTableQueries<RuntimeTableRecord, typeof scope.manifest>(
      combinedState.table,
      scope.manifest,
    );
    const result: Record<
      string,
      Record<
        string,
        {
          metadata: import("../../../shared/interaction-schema.js").ZoneMetadata;
          tiles: readonly ProjectedTile[];
          cardIds: string[];
          cardViewsById: Record<string, ViewCard>;
          cardBacksById: Record<string, string>;
          playableByCardId: Record<string, string[]>;
          shuffled?: true;
        }
      >
    > = {};
    // A seat learns that a zone it can see was shuffled, never the new order.
    const shuffledZones = combinedState.runtime.shuffledZones ?? [];
    for (const {
      zoneId,
      hostId,
      seatHostId,
      componentIds,
      tiles,
    } of disclosure.zones) {
      const zoneCardIds = componentIds.filter((id) =>
        Object.hasOwn(combinedState.table.cards, id),
      );
      const cardInteractionIds = scope
        .interactionEntriesForPhase(phaseName)
        .filter(([, interaction]) =>
          collectCardZoneIds(interaction).map(String).includes(zoneId),
        )
        .map(([interactionId]) => interactionId);
      const cardIds: string[] = [];
      const cardViewsById: Record<string, ViewCard> = {};
      const cardBacksById: Record<string, string> = {};
      const playableByCardId: Record<string, string[]> = {};
      for (const cardId of zoneCardIds) {
        const seatCardId = concealment.seatCardId(cardId);
        cardIds.push(seatCardId);
        const card = q.card.get(cardId);
        if (!concealment.isHidden(cardId)) {
          cardViewsById[cardId] = card;
        } else if (card.backImage !== undefined) {
          cardBacksById[seatCardId] = card.backImage;
        }
        const perCard: string[] = [];
        for (const interactionId of cardInteractionIds) {
          const interaction = scope.findInteractionInPhase(
            phaseName,
            interactionId,
          );
          if (!interaction) continue;
          const cardKey = interactions.findCardInputKeyForZone(
            interaction,
            zoneId,
          );
          const params = cardKey ? { [cardKey]: cardId } : {};
          const decision = interactions.resolveInteractionDecision({
            state: combinedState,
            playerId,
            interactionId,
            params,
            mode: "card",
            projection,
          });
          if (!decision.found || !decision.visible) continue;
          const cardDomain = cardKey
            ? decision.descriptor.inputs.find((input) => input.key === cardKey)
                ?.domain
            : undefined;
          const cardTargets =
            cardDomain?.type === "cardTarget" &&
            cardDomain.projection === "resolved"
              ? cardDomain.eligibleTargets
              : undefined;
          if (cardKey && !cardTargets?.includes(cardId)) {
            continue;
          }
          const descriptor = concealFor(
            combinedState,
            playerId,
            concealment,
            disclosure,
            {
              ...decision.descriptor,
              zoneId,
            },
          );
          if (descriptor) perCard.push(registry.add(descriptor, actorSeat));
        }
        playableByCardId[seatCardId] = perCard;
      }
      const definition = scope.manifest.zoneDefinitions[zoneId];
      (result[zoneId] ??= {})[seatHostId] = {
        metadata: {
          name: definition.name ?? zoneId,
          scope: "scope" in definition ? definition.scope : "attached",
          visibility: definition.visibility,
        },
        tiles,
        cardIds,
        cardViewsById,
        cardBacksById,
        playableByCardId,
        ...(shuffledZones.some(
          (zone) => zone.zoneId === zoneId && zone.hostId === hostId,
        )
          ? { shuffled: true as const }
          : {}),
      };
    }
    return result;
  }

  function resolveSchedulerFlowFor(
    state: SessionState,
    projection?: ProjectionContext<DomainState, TrustedManifest<Contract>>,
  ): Wire.SchedulerFlowAuthorityProjection {
    const combinedState = scope.toCombinedState(state);
    const phaseName = combinedState.flow.currentPhase as PhaseName;
    const phase = scope.phaseByName(phaseName);
    if (phase.kind === "auto") {
      return emptySchedulerFlow();
    }

    if (isSimultaneousPhase(phase)) {
      const current = state.runtime.simultaneous?.current;
      const actors = orderKnownPlayerIds(
        combinedState,
        current?.phaseName === phaseName
          ? current.actors.map(String)
          : resolveSimultaneousActors(
              scope,
              combinedState,
              phase,
              projection,
            ).map(String),
      );
      const submissions =
        current?.phaseName === phaseName ? current.submissions : {};
      const sealedPlayerIds = actors.filter(
        (playerId) =>
          submissions[playerId as keyof typeof submissions] !== undefined,
      );
      const pendingPlayerIds = actors.filter(
        (playerId) =>
          submissions[playerId as keyof typeof submissions] === undefined,
      );
      const activePlayerIds =
        (phase as { canResubmit?: boolean }).canResubmit === true
          ? actors
          : pendingPlayerIds;
      return {
        version: 1,
        activePlayerIds,
        pendingPlayerIds,
        continuationDependencies: sealedPlayerIds.flatMap((waiterPlayerId) => {
          const blockerPlayerIds = pendingPlayerIds.filter(
            (playerId) => playerId !== waiterPlayerId,
          );
          return blockerPlayerIds.length > 0
            ? [{ waiterPlayerId, blockerPlayerIds }]
            : [];
        }),
      };
    }

    const activePlayerIds = new Set<string>();
    const pendingPlayerIds = new Set<string>();
    let sawScheduledInteraction = false;
    for (const [, interaction] of scope.interactionEntriesForPhase(phaseName)) {
      sawScheduledInteraction = true;
      const actorAuthorization =
        interactions.resolveInteractionActorAuthorization(
          combinedState,
          interaction,
          projection,
        );
      if (actorAuthorization.mode === "actors") {
        for (const playerId of actorAuthorization.actors) {
          activePlayerIds.add(String(playerId));
          if (interaction.actor) {
            pendingPlayerIds.add(String(playerId));
          }
        }
        continue;
      }
      const active = combinedState.flow.activePlayers;
      for (const playerId of active.length > 0
        ? active
        : combinedState.table.playerOrder) {
        activePlayerIds.add(String(playerId));
      }
    }

    if (!sawScheduledInteraction) {
      for (const playerId of combinedState.flow.activePlayers) {
        activePlayerIds.add(String(playerId));
      }
    }

    const orderedActivePlayerIds = orderKnownPlayerIds(
      combinedState,
      activePlayerIds,
    );
    const orderedPendingPlayerIds = orderKnownPlayerIds(
      combinedState,
      pendingPlayerIds,
    );
    const continuationDependencies = orderKnownPlayerIds(
      combinedState,
      combinedState.flow.activePlayers,
    ).flatMap((waiterPlayerId) => {
      const blockerPlayerIds = orderedPendingPlayerIds.filter(
        (playerId) => playerId !== waiterPlayerId,
      );
      return blockerPlayerIds.length > 0
        ? [{ waiterPlayerId, blockerPlayerIds }]
        : [];
    });
    return {
      version: 1,
      activePlayerIds: orderedActivePlayerIds,
      pendingPlayerIds: orderedPendingPlayerIds,
      continuationDependencies,
    };
  }

  function emptySchedulerFlow(): Wire.SchedulerFlowAuthorityProjection {
    return {
      version: 1,
      activePlayerIds: [],
      pendingPlayerIds: [],
      continuationDependencies: [],
    };
  }

  function orderKnownPlayerIds(
    state: State,
    playerIds: Iterable<string>,
  ): string[] {
    const selected = new Set([...playerIds].map(String));
    return state.table.playerOrder
      .map(String)
      .filter((playerId) => selected.has(playerId));
  }

  function resolveSimultaneousPhaseFor(state: SessionState) {
    const combinedState = scope.toCombinedState(state);
    const phaseName = combinedState.flow.currentPhase as PhaseName;
    const phase = scope.phaseByName(phaseName);
    if (!isSimultaneousPhase(phase)) return null;
    const current = state.runtime.simultaneous?.current;
    if (!current || current.phaseName !== phaseName) return null;
    const submit = simultaneousSubmitInteraction(phase);
    if (!submit) return null;
    const actorIds = current.actors.map(String);
    const sealedPlayerIds = actorIds.filter(
      (playerId) => current.submissions[playerId as PlayerId] !== undefined,
    );
    const pendingPlayerIds = actorIds.filter(
      (playerId) => current.submissions[playerId as PlayerId] === undefined,
    );
    return {
      phaseName: String(current.phaseName),
      interactionId: SIMULTANEOUS_SUBMIT_INTERACTION_ID,
      actorIds,
      sealedPlayerIds,
      pendingPlayerIds,
    };
  }

  /** Every player's public balances plus the seat's own owner-only ones. */
  function resolveResourcesFor(
    combinedState: State,
    playerId: PlayerId,
  ): Record<string, Record<string, number>> {
    const ownerOnly = new Set<string>(
      scope.manifest.literals.ownerResourceIds ?? [],
    );
    const balances = combinedState.table.resources as Record<
      string,
      Record<string, number>
    >;
    return Object.fromEntries(
      Object.entries(balances).map(([holder, resources]) => [
        holder,
        holder === playerId
          ? { ...resources }
          : Object.fromEntries(
              Object.entries(resources).filter(([id]) => !ownerOnly.has(id)),
            ),
      ]),
    );
  }

  function resolvePlayerViewFor(
    combinedState: State,
    playerId: PlayerId,
    projection: ProjectionContext<DomainState, TrustedManifest<Contract>>,
    disclosure: SeatDisclosure,
  ): unknown {
    const view = scope.definition.view;
    // eslint-disable-next-line no-restricted-syntax -- Context, projected state, queries, and player all come from the same Contract bound to this view callback.
    const viewArgs = {
      ...scope.buildContext(combinedState),
      q: projection.q,
      state: projection.domainState,
      playerId,
      references: {
        tile: (id: string) => {
          const tile = disclosure.tile(id);
          return tile?.disclosure === "visible" ? tile.ref : null;
        },
        space: (boardId: string, spaceId: string) =>
          disclosure.boardTarget("space", boardId, spaceId),
      },
    } as unknown as Parameters<typeof view>[0];
    return view(viewArgs);
  }

  function project({
    state,
    playerIds,
    projectionMode = "full",
    referenceBasis,
  }: {
    state: SessionState;
    playerIds: PlayerId[];
    projectionMode?: ProjectionMode;
    referenceBasis: Wire.ReferenceBasis;
  }) {
    const combinedState = scope.toCombinedState(state);
    const projection = createProjectionContext<
      DomainState,
      TrustedManifest<Contract>
    >({
      domainState: scope.toDomainState(combinedState),
      definitions: scope.manifest,
    });
    const timing = createProjectionTimingMetadata();
    const registry = createDescriptorRegistry(timing);
    type SeatProjection = {
      events: Wire.ProjectedGameEvent[];
      view?: ReturnType<typeof resolvePlayerViewFor>;
      boards?: Wire.SeatProjection["boards"];
      availableInteractionRefs: string[];
      zones?: ReturnType<typeof resolveZoneHandlesFor>;
      resources?: ReturnType<typeof resolveResourcesFor>;
    };
    const seats: Record<string, SeatProjection> = {};
    for (const [actorSeat, playerId] of playerIds.entries()) {
      const disclosure = createSeatDisclosure(
        combinedState.table,
        scope.manifest,
        playerId,
        referenceBasis,
      );
      const concealment = concealCards(
        combinedState.table,
        playerId,
        disclosure,
      );
      const availableInteractions = measureProjectionTiming(
        timing,
        "resolveAvailableInteractionsMs",
        () =>
          interactions.resolveAvailableInteractionsFor(
            combinedState,
            playerId,
            {
              projection,
            },
          ),
      );
      const availableInteractionRefs = availableInteractions.flatMap(
        (descriptor) => {
          const projected = concealFor(
            combinedState,
            playerId,
            concealment,
            disclosure,
            descriptor,
          );
          return projected ? [registry.add(projected, actorSeat)] : [];
        },
      );
      const fullProjection =
        projectionMode === "full"
          ? {
              boards: BoardProjectionSchema.parse(disclosure.boards),
              view: measureProjectionTiming(timing, "resolveViewMs", () =>
                resolvePlayerViewFor(
                  combinedState,
                  playerId,
                  projection,
                  disclosure,
                ),
              ),
              zones: measureProjectionTiming(
                timing,
                "resolveZoneHandlesMs",
                () =>
                  resolveZoneHandlesFor(
                    combinedState,
                    playerId,
                    actorSeat,
                    projection,
                    registry,
                    concealment,
                    disclosure,
                  ),
              ),
              resources: resolveResourcesFor(combinedState, playerId),
            }
          : {};
      seats[playerId] = {
        events: projectEvents(state.runtime.events, playerId, disclosure),
        ...fullProjection,
        availableInteractionRefs,
      };
    }
    return withProjectionTiming(
      {
        referenceBasis,
        simultaneousPhase: resolveSimultaneousPhaseFor(state),
        schedulerFlow: resolveSchedulerFlowFor(state, projection),
        interactionsByRef: registry.entries(),
        seats,
      },
      timing,
    );
  }

  return {
    project,
    resolveSchedulerFlowFor,
    resolvePlayerViewFor,
    resolveZoneHandlesFor,
  };
}

function createProjectionTimingMetadata(): ProjectionTimingMetadata {
  return {
    resolveAvailableInteractionsMs: 0,
    resolveViewMs: 0,
    resolveZoneHandlesMs: 0,
    descriptorHashMs: 0,
  };
}

function measureProjectionTiming<T>(
  timing: ProjectionTimingMetadata,
  field: keyof ProjectionTimingMetadata,
  block: () => T,
): T {
  const startedAt = performance.now();
  try {
    return block();
  } finally {
    timing[field] += performance.now() - startedAt;
  }
}

function withProjectionTiming<T extends object>(
  projection: T,
  timing: ProjectionTimingMetadata,
): T & { timing: ProjectionTimingMetadata } {
  Object.defineProperty(projection, "timing", {
    value: timing,
    enumerable: false,
    configurable: false,
    writable: false,
  });
  return projection as T & { timing: ProjectionTimingMetadata };
}

function descriptorWithBrowserReplayDigests(
  descriptor: InteractionDescriptorShape,
  actorSeat: number,
): InteractionDescriptorShape {
  const descriptorDigestValue =
    descriptor.descriptorDigest ?? interactionDescriptorDigest(descriptor);
  return {
    ...descriptor,
    descriptorDigest: descriptorDigestValue,
    actorSeat,
    draftDigest:
      descriptor.draftDigest ??
      interactionDraftDigest({
        actorSeat,
        descriptor,
        descriptorDigest: descriptorDigestValue,
      }),
  };
}

function interactionDescriptorDigest(
  descriptor: InteractionDescriptorShape,
): string {
  return hashJson({
    commitMode: descriptor.commit.mode,
    defaults: toDescriptorDigestJson(defaultsForDescriptor(descriptor)),
    inputKeys: descriptor.inputs.map((input) => input.key),
    inputs: descriptor.inputs.map((input) => ({
      key: input.key,
      kind: input.kind,
      domain: toDescriptorDigestJson(input.domain),
      defaultValue:
        input.defaultValue === undefined
          ? null
          : toDescriptorDigestJson(input.defaultValue),
    })),
    interactionId: descriptor.interactionId,
    interactionKey: descriptor.interactionKey,
    stableIdentity: `${descriptor.interactionKey}:${descriptor.interactionId}`,
  });
}

function interactionDraftDigest({
  actorSeat,
  descriptor,
  descriptorDigest,
}: {
  actorSeat: number;
  descriptor: InteractionDescriptorShape;
  descriptorDigest: string;
}): string {
  return hashJson({
    digestVersion: "interaction-draft@2",
    actorSeat,
    descriptorDigest,
    emitted: false,
    interactionId: descriptor.interactionId,
    interactionKey: descriptor.interactionKey,
    values: defaultsForDescriptor(descriptor),
  });
}

function toDescriptorDigestJson(value: unknown): RuntimeJson {
  const canonical = toCanonicalJson(value);
  return normalizeOrderInsensitiveDescriptorFields(canonical);
}

function normalizeOrderInsensitiveDescriptorFields(
  value: RuntimeJson,
): RuntimeJson {
  if (Array.isArray(value)) {
    return value.map(normalizeOrderInsensitiveDescriptorFields);
  }
  if (value === null || typeof value !== "object") {
    return value;
  }
  return Object.fromEntries(
    Object.entries(value).map(([key, item]) => {
      const normalized = normalizeOrderInsensitiveDescriptorFields(item);
      if (key === "eligibleTargets" && Array.isArray(normalized)) {
        return [
          key,
          [...normalized].sort((left, right) =>
            compareCanonicalJson(canonicalJson(left), canonicalJson(right)),
          ),
        ];
      }
      return [key, normalized];
    }),
  );
}

function defaultsForDescriptor(
  descriptor: InteractionDescriptorShape,
): Record<string, RuntimeJson> {
  return Object.fromEntries(
    descriptor.inputs.flatMap((input) =>
      input.defaultValue === undefined
        ? []
        : [[input.key, toCanonicalJson(input.defaultValue)]],
    ),
  );
}

function compareCanonicalJson(left: string, right: string): number {
  return left < right ? -1 : left > right ? 1 : 0;
}

function fnv1a64(value: string): string {
  let hash = 0xcbf29ce484222325n;
  const prime = 0x100000001b3n;
  for (let index = 0; index < value.length; index += 1) {
    hash ^= BigInt(value.charCodeAt(index));
    hash = BigInt.asUintN(64, hash * prime);
  }
  return hash.toString(16).padStart(16, "0");
}
