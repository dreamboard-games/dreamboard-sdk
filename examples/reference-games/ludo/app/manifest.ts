import { compileManifest } from "@dreamboard-games/sdk/reducer";
import type { z } from "zod";
import manifest from "../manifest";

export const manifestContract = compileManifest(manifest);
export const { ids, literals } = manifestContract;

export type { PlayerId } from "@dreamboard-games/sdk/reducer";
export type PieceId = z.infer<typeof ids.pieceId>;
export type SpaceId = z.infer<typeof ids.spaceId>;
export type DieId = z.infer<typeof ids.dieId>;
