import { createGame, type GameOutcome } from "@dreamboard-games/sdk/reducer";
import { z } from "zod";
import { ids, manifestContract, type PlayerId } from "./manifest";

export const capturedTokenSchema = z.object({
  tokenId: ids.pieceId,
  ownerId: ids.playerId,
  fromSpace: ids.spaceId,
  toSpace: ids.spaceId,
});

export const lastMoveSchema = z.object({
  seq: z.number().int().positive(),
  kind: z.enum(["move", "noMove", "tripleSix"]),
  actorId: ids.playerId,
  tokenId: ids.pieceId.nullable(),
  roll: z.number().int().min(1).max(6),
  fromSpace: ids.spaceId.nullable(),
  toSpace: ids.spaceId.nullable(),
  path: z.array(ids.spaceId),
  captured: capturedTokenSchema.nullable(),
  capturedCount: z.number().int().nonnegative(),
  reachedHome: z.boolean(),
  bonusTurn: z.boolean(),
});

export const historyEntrySchema = z.object({
  seq: z.number().int().positive(),
  turn: z.number().int().positive(),
  actorId: ids.playerId,
  roll: z.number().int().min(1).max(6),
  kind: z.enum([
    "enter",
    "advance",
    "capture",
    "finish",
    "noMove",
    "tripleSix",
  ]),
  tokenLabel: z.string().nullable(),
  fromSpace: ids.spaceId.nullable(),
  toSpace: ids.spaceId.nullable(),
  capturedOwnerId: ids.playerId.nullable(),
  bonusTurn: z.boolean(),
  summary: z.string(),
});

export const publicStateSchema = z.object({
  playerIds: z.array(ids.playerId),
  activePlayerIndex: z.number().int().min(0).max(3),
  turnNumber: z.number().int().positive(),
  rollSeq: z.number().int().nonnegative(),
  moveSeq: z.number().int().nonnegative(),
  currentRoll: z.number().int().min(1).max(6).nullable(),
  lastRollValue: z.number().int().min(1).max(6).nullable(),
  consecutiveSixes: z.number().int().min(0).max(3),
  lastMove: lastMoveSchema.nullable(),
  history: z.array(historyEntrySchema),
  outcome: z.custom<GameOutcome<PlayerId>>().nullable(),
});

export const emptySchema = z.object({});

export const ludo = createGame({
  manifest: manifestContract,
  state: {
    public: publicStateSchema,
    private: emptySchema,
    hidden: emptySchema,
  },
  phases: {
    setup: emptySchema,
    rolling: emptySchema,
    moving: emptySchema,
    gameOver: emptySchema,
  },
  errors: {
    ILLEGAL_TOKEN_MOVE: "That token cannot move with the current roll.",
    NO_ACTIVE_ROLL: "Roll the die before choosing a token.",
    TOKEN_NOT_OWNED: "You may only move your own tokens.",
  },
});

export type GameState = typeof ludo.types.State;
export type PublicState = z.infer<typeof publicStateSchema>;
export type LastMove = z.infer<typeof lastMoveSchema>;
export type CapturedToken = z.infer<typeof capturedTokenSchema>;
export type HistoryEntry = z.infer<typeof historyEntrySchema>;
