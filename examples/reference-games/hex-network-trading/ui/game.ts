import type { InteractionKey, ViewOf } from "@dreamboard-games/sdk";
import { createTable } from "@dreamboard-games/table";
import type game from "../app/game";
import { StormtrailBoard } from "./App";
import { Form } from "./interaction-routes";

export const {
  BoardTargets,
  GameProvider,
  Inspector,
  InteractionForm,
  useGame,
} = createTable<typeof game>({
  viewport: {
    initial: { x: 0, y: 0, scale: 0.9 },
    minScale: 0.65,
    maxScale: 1.35,
  },
});
export type GameView = ViewOf<typeof game>;

export const coverage = {
  "setupCamp.placeStartingCamp": StormtrailBoard,
  "setupTrail.placeStartingTrail": StormtrailBoard,
  "roll.rollDice": Form,
  "discardBarrier.discardSupplies": Form,
  "moveBandits.moveBandits": [StormtrailBoard, Form],
  "main.buildTrail": StormtrailBoard,
  "main.buildCamp": StormtrailBoard,
  "main.tradeWithSupplyDepot": Form,
  "main.offerTrade": Form,
  "main.endTurn": Form,
  "pendingTrade.acceptTrade": Form,
  "pendingTrade.rejectTrade": Form,
} satisfies Record<
  InteractionKey<typeof game>,
  | typeof StormtrailBoard
  | typeof Form
  | readonly (typeof StormtrailBoard | typeof Form)[]
>;
