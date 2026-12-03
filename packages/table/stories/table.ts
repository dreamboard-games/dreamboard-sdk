import type { ComponentProps } from "react";
import { createTable } from "@dreamboard-games/table";

// Scenario stories share the same renderer across unrelated authored games.
export const {
  BoardTargets,
  CardControl,
  CardPile,
  CardRow,
  DrawPile,
  DropArea,
  GameProvider,
  Hand,
  Inspector,
  InteractionForm,
  TurnBanner,
  useDropArea,
  useGame,
  useGameShortcuts,
  useZonePresentation,
  useDragOverlay,
} = createTable<unknown>({
  hand: {
    zones: {
      hand: {
        defaultSort: "dealt",
        sorts: {
          dealt: { compare: (left, right) => left.index - right.index },
          reverse: { compare: (left, right) => right.index - left.index },
        },
      },
    },
  },
});
export type GameCard = Parameters<ComponentProps<typeof Hand>["renderCard"]>[0];
