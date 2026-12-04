import { z } from "@dreamboard-games/sdk/reducer";
import type {
  AnyPhaseBuilder,
  ContractWithPhases,
} from "@dreamboard-games/sdk/reducer";

export const freePlaySlotId = (zoneId: string, hostId: string) =>
  JSON.stringify([zoneId, hostId]);

const marker = z.object({
  exhausted: z.boolean(),
  damage: z.int().nonnegative(),
});
const move = z.object({
  number: z.int().positive(),
  kind: z.enum([
    "draw",
    "deal",
    "playCard",
    "move",
    "reorder",
    "flip",
    "shuffle",
    "exhaust",
    "addDamage",
    "removeDamage",
    "increaseCounter",
    "decreaseCounter",
  ]),
  cardId: z.string().optional(),
  counterId: z.string().optional(),
  targetPlayerId: z.string().optional(),
});
export type FreePlayMove = z.infer<typeof move>;
export type FreePlayMarker = z.infer<typeof marker>;
export type FreePlayState = {
  moves: Record<string, FreePlayMove>;
  markers: Record<string, FreePlayMarker>;
};

export function freePlayStateSchema<C extends ContractWithPhases["manifest"]>(
  contract: C,
) {
  return z.object({
    freePlay: z.object({
      moves: z.record(z.string(), move),
      markers: z.partialRecord(contract.ids.cardId, marker),
    }),
  });
}

export function initialFreePlayState(): { freePlay: FreePlayState } {
  return { freePlay: { moves: {}, markers: {} } };
}

export type PhysicalState = AnyPhaseBuilder["types"]["State"] & {
  hiddenState: object;
};
type Manifest = ContractWithPhases["manifest"];

export function slotList(
  table: PhysicalState["table"],
  zoneIds: readonly string[],
  manifest: Manifest,
) {
  return zoneIds.flatMap((zoneId) => {
    const definition = manifest.zoneDefinitions[zoneId];
    if (!("scope" in definition)) return [];
    return Object.entries(table.zones[zoneId]).map(([hostId, ids]) => ({
      id: freePlaySlotId(zoneId, hostId),
      zoneId,
      hostId,
      count: ids.length,
      label:
        definition.scope === "shared"
          ? (definition.name ?? zoneId)
          : (definition.name ?? zoneId) +
            " · Player " +
            (table.playerOrder.indexOf(hostId) + 1),
    }));
  });
}

/** Tracking is opt-in. A game can use the card tools with an unrelated hidden state. */
export function trackedState(state: PhysicalState): FreePlayState | undefined {
  if ("freePlay" in state.hiddenState)
    // The game schema owns this opt-in state slice, including checkpoint admission.
    return state.hiddenState.freePlay as FreePlayState;
}

export function freePlayView({
  state,
  manifest,
  playerId,
}: {
  state: PhysicalState;
  manifest: Manifest;
  playerId: string;
}) {
  const { table } = state;
  const tracked = trackedState(state);
  const slots = slotList(table, manifest.literals.zoneIds, manifest);
  const ownerResources = manifest.literals.ownerResourceIds ?? [];
  const visibleCounter = (id: string, host: string | undefined) =>
    host === playerId || !ownerResources.includes(id);
  const counters = manifest.literals.resourceIds.map((id) => {
    const presentation = manifest.literals.resourcePresentationById?.[id];
    return {
      id,
      name: presentation?.label ?? id,
      ...(presentation?.icon && { icon: presentation.icon }),
    };
  });
  const balances = Object.fromEntries(
    table.playerOrder.map((id) => [
      id,
      Object.fromEntries(
        counters
          .filter((counter) => visibleCounter(counter.id, id))
          .map((counter) => [
            counter.id,
            Number(table.resources[id][counter.id] ?? 0),
          ]),
      ),
    ]),
  );
  const markers = Object.fromEntries(
    slots
      .filter((slot) => {
        const visibility = manifest.zoneDefinitions[slot.zoneId].visibility;
        return (
          visibility === "public" ||
          (visibility === "ownerOnly" && slot.hostId === playerId)
        );
      })
      .map((slot) => [
        slot.id,
        table.zones[slot.zoneId][slot.hostId].map(
          (id) => tracked?.markers[id] ?? { damage: 0, exhausted: false },
        ),
      ]),
  );
  const moves: Record<string, FreePlayMove> = {};
  for (const [actor, latest] of Object.entries(tracked?.moves ?? {})) {
    if (
      latest.counterId &&
      !visibleCounter(latest.counterId, latest.targetPlayerId)
    )
      continue;
    const { cardId, ...summary } = latest;
    const loc = cardId && table.componentLocations[cardId];
    moves[actor] =
      cardId &&
      loc &&
      loc.type === "InZone" &&
      manifest.zoneDefinitions[loc.zoneId].visibility === "public" &&
      table.visibility[cardId]?.faceUp &&
      !table.visibility[cardId].visibleTo
        ? latest
        : summary;
  }
  return { slots, counters, balances, markers, moves };
}
export type FreePlayView = ReturnType<typeof freePlayView>;
