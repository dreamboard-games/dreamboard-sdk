import type { InteractionKey, Player } from "@dreamboard-games/sdk";
import { createTable } from "@dreamboard-games/table";
import type { ComponentProps } from "react";
import type game from "../app/game";
import { HandRow } from "./components/hand-row";
import {
  comparePlayingCards,
  comparePlayingCardRanks,
} from "./components/cards";

export const {
  Actions,
  GameProvider,
  HandDrawer,
  Inspector,
  useGame,
  useDragOverlay,
  useGameShortcuts,
  useShortcutTarget,
} = createTable<typeof game>({
  hand: {
    zones: {
      hand: {
        defaultSort: "suit",
        sorts: {
          suit: {
            compare: (left, right) =>
              comparePlayingCards(left.view, right.view),
          },
          rank: {
            compare: (left, right) =>
              comparePlayingCardRanks(left.view, right.view),
          },
        },
      },
    },
  },
});
export type GamePlayer = Player<typeof game>;
export type GameCard = Parameters<
  ComponentProps<typeof HandDrawer>["renderCard"]
>[0];

export const coverage = {
  "passing.submit": HandRow,
  "playing.playCard": HandRow,
} satisfies Record<InteractionKey<typeof game>, typeof HandRow>;
