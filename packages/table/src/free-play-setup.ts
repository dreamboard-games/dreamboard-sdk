import type {
  CardIdOf,
  ResourceIdOf,
  ZoneIdOf,
  ReducerTransaction,
} from "@dreamboard-games/sdk/reducer";
import type { PhysicalState } from "./free-play-state";

type SetupTx = Pick<
  ReducerTransaction<PhysicalState>,
  "state" | "moveComponentToZone" | "shuffle" | "setResource"
>;
type PhaseOf<Tx extends SetupTx> = { types: { State: Tx["state"] } };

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
  const balances: Partial<Record<string, number>> = setup.counters ?? {};
  for (const [resourceId, amount] of Object.entries(balances)) {
    if (amount === undefined) continue;
    for (const playerId of playerOrder)
      tx.setResource({ playerId, resourceId, amount });
  }
}
