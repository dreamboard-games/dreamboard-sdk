import { isFreePlayCopy } from "./free-play-copies";
import { freePlayPlayer } from "./free-play-messages";
import {
  parseCardSlotHostId,
  z,
  type AnyPhaseBuilder,
  type ContractWithPhases,
} from "@dreamboard-games/sdk/reducer";

import {
  freePlayCardSlotTargetId,
  freePlaySlotId,
  parseFreePlayCardSlotTargetId,
} from "./free-play-slot";
export { freePlayCardSlotTargetId, parseFreePlayCardSlotTargetId };

const marker = z.object({
  exhausted: z.boolean(),
  damage: z.int().nonnegative(),
  rotation: z.int().optional(),
  counters: z.int().nonnegative().optional(),
});
const componentHome = z.object({
  zoneId: z.string(),
  hostId: z.string(),
});
const move = z.object({
  number: z.int().positive(),
  kind: z.enum([
    "draw",
    "deal",
    "refill",
    "playCard",
    "move",
    "reorder",
    "sendToBack",
    "flip",
    "shuffle",
    "exhaust",
    "rotateLeft",
    "rotateRight",
    "addDamage",
    "removeDamage",
    "addCounter",
    "removeCounter",
    "createCopy",
    "removeCopy",
    "lookAtTop",
    "putOnTop",
    "putOnBottom",
    "discardLooked",
    "finishLooking",
    "searchDeck",
    "takeSearchedCard",
    "finishSearching",
    "increaseCounter",
    "decreaseCounter",
    "rollDie",
    "rollTray",
    "setDieValue",
    "placeComponent",
    "returnComponent",
  ]),
  cardId: z.string().optional(),
  counterId: z.string().optional(),
  targetPlayerId: z.string().optional(),
  /** How many cards a private look covers. Never which ones. */
  count: z.int().positive().optional(),
});
const look = z.object({
  kind: z.enum(["top", "search"]),
  zoneId: z.string(),
  hostId: z.string(),
  count: z.int().positive(),
  cardIds: z.array(z.string()),
});
export type FreePlayMove = z.infer<typeof move>;
export type FreePlayLook = z.infer<typeof look>;
export type FreePlayMarker = z.infer<typeof marker>;
export type FreePlayComponentHome = z.infer<typeof componentHome>;

/** Effective card rotation in degrees (cumulative multiples of 90 for smooth spring turns). */
export function freePlayCardRotation(
  value: Pick<FreePlayMarker, "exhausted" | "rotation"> | undefined,
): number {
  if (!value) return 0;
  if (typeof value.rotation === "number") return value.rotation;
  return value.exhausted ? 90 : 0;
}
export type FreePlayState = {
  moves: Record<string, FreePlayMove>;
  markers: Record<string, FreePlayMarker>;
  rollCounts?: Record<string, number>;
  componentHomes?: Record<string, FreePlayComponentHome>;
  /** Cards each player is privately looking at. The deck itself stays usable. */
  looks?: Record<string, FreePlayLook>;
};

export function freePlayStateSchema<C extends ContractWithPhases["manifest"]>(
  contract: C,
) {
  return z.object({
    freePlay: z.object({
      moves: z.record(z.string(), move),
      markers: z.partialRecord(contract.ids.cardId, marker),
      rollCounts: z.record(z.string(), z.int().nonnegative()).optional(),
      componentHomes: z.record(z.string(), componentHome).optional(),
      looks: z.record(z.string(), look).optional(),
    }),
  });
}

export function initialFreePlayState(): { freePlay: FreePlayState } {
  return {
    freePlay: {
      moves: {},
      markers: {},
      rollCounts: {},
      componentHomes: {},
    },
  };
}

export type PhysicalState = AnyPhaseBuilder["types"]["State"] & {
  hiddenState: object;
};
type Manifest = ContractWithPhases["manifest"];

export type FreePlayComponentLocation =
  | { readonly kind: "tray"; readonly zoneId: string; readonly hostId: string }
  | {
      readonly kind: "cardSlot";
      readonly zoneId: string;
      readonly cardId: string;
      readonly slotId: string;
    }
  | { readonly kind: "detached" };

export interface FreePlayDieView {
  readonly id: string;
  readonly dieTypeId: string;
  readonly name: string;
  readonly sides: number;
  readonly value: number | null;
  readonly rollCount: number;
  readonly color?: string;
  readonly ownerId: string | null;
  readonly homeZoneId?: string;
  readonly homeHostId?: string;
  readonly location: FreePlayComponentLocation;
}

export interface FreePlayTokenView {
  readonly id: string;
  readonly pieceTypeId: string;
  readonly name: string;
  readonly icon?: string;
  readonly color?: string;
  readonly ownerId: string | null;
  readonly homeZoneId?: string;
  readonly homeHostId?: string;
  readonly location: FreePlayComponentLocation;
}

export interface FreePlaySlotOccupant {
  readonly kind: "die" | "piece" | "card";
  readonly id: string;
}

export interface FreePlayCardSlotOccupancy {
  readonly zoneId: string;
  readonly occupants: readonly FreePlaySlotOccupant[];
}

export function slotList(
  table: PhysicalState["table"],
  zoneIds: readonly string[],
  manifest: Manifest,
) {
  return zoneIds.flatMap((zoneId) => {
    const definition = manifest.zoneDefinitions[zoneId];
    if (!definition || !("scope" in definition)) return [];
    return Object.entries(table.zones[zoneId] ?? {}).map(([hostId, ids]) => ({
      id: freePlaySlotId(zoneId, hostId),
      zoneId,
      hostId,
      count: ids.length,
      label:
        definition.scope === "shared"
          ? (definition.name ?? zoneId)
          : `${definition.name ?? zoneId} · ${freePlayPlayer.en(table.playerOrder.indexOf(hostId))}`,
    }));
  });
}

/** Tracking is opt-in. A game can use the card tools with an unrelated hidden state. */
export function trackedState(state: PhysicalState): FreePlayState | undefined {
  if ("freePlay" in state.hiddenState)
    // The game schema owns this opt-in state slice, including checkpoint admission.
    return state.hiddenState.freePlay as FreePlayState;
}

function readStringProperty(
  properties: Readonly<Record<string, unknown>> | undefined,
  key: string,
): string | undefined {
  const value = properties?.[key];
  return typeof value === "string" && value.length > 0 ? value : undefined;
}

function zoneVisibleTo(
  manifest: Manifest,
  zoneId: string,
  owner: string | null,
  playerId: string,
): boolean {
  const visibility = manifest.zoneDefinitions[zoneId]?.visibility;
  return (
    visibility === "public" ||
    (visibility === "ownerOnly" && owner === playerId)
  );
}

export function cardFaceVisibleTo(
  table: PhysicalState["table"],
  manifest: Manifest,
  cardId: string,
  playerId: string,
) {
  const loc = table.componentLocations[cardId];
  if (
    loc?.type !== "InZone" ||
    !zoneVisibleTo(manifest, loc.zoneId, loc.hostId, playerId)
  )
    return false;
  const vis = table.visibility[cardId];
  return !vis || vis.faceUp || Boolean(vis.visibleTo?.includes(playerId));
}

/** Blank cards still available to `createCopy`, in the manifest's order. */
export function spareCopies(
  table: PhysicalState["table"],
  manifest: Manifest,
): string[] {
  // Manifest order survives saving; a stored record's key order may not.
  return manifest.literals.cardIds.filter(
    (id) =>
      Object.hasOwn(table.cards, id) &&
      isFreePlayCopy(table.cards[id]) &&
      table.componentLocations[id]?.type === "Detached",
  );
}

export function visibleCardSlot(
  table: PhysicalState["table"],
  manifest: Manifest,
  zoneId: string,
  hostId: string,
  playerId: string,
) {
  const parsed = parseCardSlotHostId(hostId);
  if (
    !parsed ||
    !zoneVisibleTo(manifest, zoneId, table.ownerOfCard[parsed.cardId], playerId)
  )
    return null;
  return cardFaceVisibleTo(table, manifest, parsed.cardId, playerId)
    ? parsed
    : null;
}

export function resolveComponentLocation(
  table: PhysicalState["table"],
  manifest: Manifest,
  componentId: string,
  playerId: string,
): FreePlayComponentLocation | null {
  const loc = table.componentLocations[componentId];
  if (loc?.type !== "InZone") return { kind: "detached" };
  const { zoneId, hostId } = loc;
  const def = manifest.zoneDefinitions[zoneId];
  if (def && "attachedTo" in def && "cardSet" in def.attachedTo) {
    const slot = visibleCardSlot(table, manifest, zoneId, hostId, playerId);
    return slot ? { kind: "cardSlot", zoneId, ...slot } : null;
  }
  return zoneVisibleTo(manifest, zoneId, hostId, playerId)
    ? { kind: "tray", zoneId, hostId }
    : null;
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
      .filter((slot) =>
        zoneVisibleTo(manifest, slot.zoneId, slot.hostId, playerId),
      )
      .map((slot) => [
        slot.id,
        table.zones[slot.zoneId][slot.hostId].map(
          (id) => tracked?.markers[id] ?? { damage: 0, exhausted: false },
        ),
      ]),
  );
  const dice: FreePlayDieView[] = [];
  for (const die of Object.values(table.dice)) {
    const location = resolveComponentLocation(
      table,
      manifest,
      die.id,
      playerId,
    );
    if (!location) continue;
    const home = tracked?.componentHomes?.[die.id];
    const color = readStringProperty(die.properties, "color");
    dice.push({
      id: die.id,
      dieTypeId: die.dieTypeId,
      name: die.dieName ?? die.dieTypeId,
      sides: die.sides,
      value: die.value ?? null,
      rollCount: tracked?.rollCounts?.[die.id] ?? 0,
      ...(color ? { color } : {}),
      ownerId: die.ownerId ?? null,
      ...(home ? { homeZoneId: home.zoneId, homeHostId: home.hostId } : {}),
      location,
    });
  }
  const tokens: FreePlayTokenView[] = [];
  for (const piece of Object.values(table.pieces)) {
    const location = resolveComponentLocation(
      table,
      manifest,
      piece.id,
      playerId,
    );
    if (!location) continue;
    const home = tracked?.componentHomes?.[piece.id];
    const icon = readStringProperty(piece.properties, "icon");
    const color = readStringProperty(piece.properties, "color");
    tokens.push({
      id: piece.id,
      pieceTypeId: piece.pieceTypeId,
      name: piece.pieceName ?? piece.pieceTypeId,
      ...(icon ? { icon } : {}),
      ...(color ? { color } : {}),
      ownerId: piece.ownerId ?? null,
      ...(home ? { homeZoneId: home.zoneId, homeHostId: home.hostId } : {}),
      location,
    });
  }
  const cardSlotContents: Record<
    string,
    Record<string, FreePlayCardSlotOccupancy>
  > = {};
  for (const [zoneId, definition] of Object.entries(manifest.zoneDefinitions)) {
    if (!("attachedTo" in definition) || !("cardSet" in definition.attachedTo))
      continue;
    for (const [hostId, ids] of Object.entries(table.zones[zoneId] ?? {})) {
      const parsed = visibleCardSlot(table, manifest, zoneId, hostId, playerId);
      if (!parsed) continue;
      const bySlot = (cardSlotContents[parsed.cardId] ??= {});
      const occupants: FreePlaySlotOccupant[] = ids.map((id) => ({
        kind: Object.hasOwn(table.dice, id)
          ? "die"
          : Object.hasOwn(table.pieces, id)
            ? "piece"
            : "card",
        id,
      }));
      bySlot[parsed.slotId] = { zoneId, occupants };
    }
  }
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
  // Only the looking player's own view carries faces. Everyone else learns who
  // is looking, where, and at how many cards.
  const looks = Object.entries(tracked?.looks ?? {}).map(
    ([looker, { kind, zoneId, hostId, count }]) => ({
      playerId: looker,
      kind,
      zoneId,
      hostId,
      count,
    }),
  );
  const own = tracked?.looks?.[playerId];
  const lookedCards = own?.cardIds.map((id) => {
    const { name, text, frontImage } = table.cards[id];
    return {
      ...(name === undefined ? {} : { name }),
      ...(text === undefined ? {} : { text }),
      ...(frontImage === undefined ? {} : { frontImage }),
    };
  });
  return {
    slots,
    counters,
    balances,
    markers,
    moves,
    ...(Object.values(table.cards).some(isFreePlayCopy)
      ? { copiesLeft: spareCopies(table, manifest).length }
      : {}),
    ...(looks.length ? { looks } : {}),
    ...(lookedCards ? { lookedCards } : {}),
    ...(dice.length ? { dice } : {}),
    ...(tokens.length ? { tokens } : {}),
    ...(Object.keys(cardSlotContents).length ? { cardSlotContents } : {}),
  };
}
export type FreePlayView = ReturnType<typeof freePlayView>;
