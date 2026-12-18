import type {
  CardIdOf,
  ResourceIdOf,
  ZoneIdOf,
  ReducerTransaction,
} from "@dreamboard-games/sdk/reducer";
import { trackedState, type PhysicalState } from "./free-play-state";

type SetupTx = Pick<
  ReducerTransaction<PhysicalState>,
  | "state"
  | "moveComponentToZone"
  | "shuffle"
  | "roll"
  | "setResource"
  | "patchHiddenState"
>;
type PhaseOf<Tx extends SetupTx> = { types: { State: Tx["state"] } };

export interface FreePlayDeal<Zone extends string> {
  readonly from: Zone;
  readonly to: Zone;
  readonly count: number;
  /** Defaults to "every-player" when the destination is per-player, otherwise "shared". */
  readonly target?: "shared" | "every-player";
}

export interface FreePlaySetup<
  Zone extends string,
  Card extends string,
  Resource extends string,
> {
  /** Card instances already materialized by the manifest. Seats use zero-based roster positions. */
  placements?: readonly {
    cardId: Card;
    zone: Zone;
    host: "table" | { playerSlot: number };
  }[];
  shuffle?: readonly Zone[];
  /** Opening deals run after placements and shuffles (e.g. market flops or opening hands). */
  deals?: readonly FreePlayDeal<Zone>[];
  counters?: Partial<Record<Resource, number>>;
}

/** Apply once in the initial enter hook, after the runtime has materialized the manifest homes. */
export function applyFreePlaySetup<Tx extends SetupTx>(
  tx: Tx,
  setup: FreePlaySetup<
    ZoneIdOf<PhaseOf<NoInfer<Tx>>>,
    CardIdOf<PhaseOf<NoInfer<Tx>>>,
    ResourceIdOf<PhaseOf<NoInfer<Tx>>>
  >,
) {
  const { playerOrder, zones } = tx.state.table;
  for (const placement of setup.placements ?? []) {
    const hostId =
      placement.host === "table"
        ? "table"
        : playerOrder[placement.host.playerSlot];
    const zoneId: string = placement.zone;
    if (hostId !== undefined)
      tx.moveComponentToZone({
        componentId: placement.cardId,
        to: { zoneId, hostId },
      });
  }
  for (const zoneId of setup.shuffle ?? []) {
    for (const hostId of Object.keys(zones[zoneId]))
      tx.shuffle({ zone: { zoneId, hostId } });
  }
  const moveTop = (
    fromZone: string,
    fromHost: string,
    toZone: string,
    toHost: string,
    count: number,
  ) => {
    const sourceCards = tx.state.table.zones[fromZone]?.[fromHost];
    if (!sourceCards?.length) return;
    const picked = sourceCards.slice(0, count);
    for (const componentId of picked) {
      tx.moveComponentToZone({
        componentId,
        to: { zoneId: toZone, hostId: toHost },
      });
    }
  };
  for (const deal of setup.deals ?? []) {
    const count = Math.floor(deal.count);
    if (count <= 0) continue;
    const fromZone: string = deal.from;
    const toZone: string = deal.to;
    const sourceHosts = tx.state.table.zones[fromZone];
    const destHosts = tx.state.table.zones[toZone];
    if (!sourceHosts || !destHosts) continue;
    const destIsShared = Object.hasOwn(destHosts, "table");
    const target = deal.target ?? (destIsShared ? "shared" : "every-player");
    if (target === "shared") {
      if (Object.hasOwn(sourceHosts, "table") && destIsShared)
        moveTop(fromZone, "table", toZone, "table", count);
      continue;
    }
    const sourceIsShared = Object.hasOwn(sourceHosts, "table");
    if (sourceIsShared) {
      // Deal round-robin from a shared deck to each player.
      for (let round = 0; round < count; round++) {
        for (const playerId of playerOrder) {
          if (Object.hasOwn(destHosts, playerId))
            moveTop(fromZone, "table", toZone, playerId, 1);
        }
      }
    } else {
      for (const playerId of playerOrder) {
        if (
          Object.hasOwn(sourceHosts, playerId) &&
          Object.hasOwn(destHosts, playerId)
        )
          moveTop(fromZone, playerId, toZone, playerId, count);
      }
    }
  }
  const balances: Partial<Record<string, number>> = setup.counters ?? {};
  for (const [resourceId, amount] of Object.entries(balances)) {
    if (amount === undefined) continue;
    for (const playerId of playerOrder)
      tx.setResource({ playerId, resourceId, amount });
  }
  // Draw opening faces once from the game RNG, after shuffles and deals.
  // A preset may already have assigned a face during initialization.
  for (const die of Object.values(tx.state.table.dice)) {
    if (die.value == null) tx.roll(die.id);
  }
  const tracked = trackedState(tx.state);
  if (tracked) {
    const componentHomes: Record<string, { zoneId: string; hostId: string }> = {
      ...tracked.componentHomes,
    };
    for (const id of [
      ...Object.keys(tx.state.table.dice),
      ...Object.keys(tx.state.table.pieces),
    ]) {
      const loc = tx.state.table.componentLocations[id];
      if (loc?.type === "InZone") {
        componentHomes[id] = { zoneId: loc.zoneId, hostId: loc.hostId };
      }
    }
    if (Object.keys(componentHomes).length > 0) {
      tx.patchHiddenState({
        freePlay: {
          ...tracked,
          componentHomes,
        },
      });
    }
  }
}
