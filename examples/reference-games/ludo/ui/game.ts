import type { InteractionKey, ViewOf } from "@dreamboard-games/sdk";
import { createTable } from "@dreamboard-games/table";
import type game from "../app/game";
import type { LudoIntent } from "./use-ludo-preview";
import { LudoBoard } from "./LudoBoard";
import { App } from "./App";

export const { Die, GameProvider, Inspector, useGame, useActionPreview } =
  createTable<typeof game, LudoIntent>({
    feedback: {
      soundPack: "wood",
    },
  });

export type GameView = ViewOf<typeof game>;

export const coverage = {
  "rolling.roll": App,
  "moving.moveToken": [LudoBoard, App],
} satisfies Record<
  InteractionKey<typeof game>,
  typeof App | readonly (typeof LudoBoard | typeof App)[]
>;
