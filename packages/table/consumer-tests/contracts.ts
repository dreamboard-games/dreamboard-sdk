import { compileManifest, createGame, z } from "@dreamboard-games/sdk/reducer";
import { createTable } from "@dreamboard-games/table";
import type { ComponentProps } from "react";

const game = createGame({
  manifest: compileManifest({
    players: { minPlayers: 2, maxPlayers: 2 },
    cardSets: [],
    zones: [{ id: "market", name: "Market row", scope: "shared" }],
  }),
  phases: { bid: z.object({}), settle: z.object({}) },
  state: { public: z.object({}), private: z.object({}), hidden: z.object({}) },
});
const bid = game.phase("bid");
export const definition = game.assemble({
  initialPhase: "bid",
  phases: {
    bid: bid.define({
      kind: "player",
      interactions: {
        pass: bid.interaction({ inputs: {}, reduce: () => {} }),
      },
    }),
    settle: game.phase("settle").define({ kind: "player" }),
  },
  view: game.view(() => ({ auction: true })),
});
export const table = createTable<typeof definition>();
type Layout = NonNullable<ComponentProps<typeof table.GameTable>["layout"]>;
({ market: { display: "row" } }) satisfies Layout;
// @ts-expect-error Only zones in the game's manifest can be laid out.
({ deck: { display: "row" } }) satisfies Layout;
