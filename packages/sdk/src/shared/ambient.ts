import * as z from "zod";

export const BUILT_IN_AMBIENT_TRACK_IDS = [
  "velvet-parlor",
  "lofi-tabletop",
  "lofi-rainy-study",
  "cozy-hearth",
  "tabletop-jazz",
  "playful-plucks",
  "tavern-lute",
  "fantasy-glade",
  "classical-salon",
  "mystery-noir",
  "tense-clockwork",
  "space-drift",
  "bed-fireplace",
  "bed-rain-window",
  "bed-cafe-murmur",
] as const;

export type BuiltInAmbientTrackId = (typeof BUILT_IN_AMBIENT_TRACK_IDS)[number];

export const BuiltInAmbientTrackIdSchema = z.enum(BUILT_IN_AMBIENT_TRACK_IDS);

export type AmbientSource =
  | BuiltInAmbientTrackId
  | { readonly track: BuiltInAmbientTrackId }
  | { readonly src: string };

export interface AmbientSpec {
  readonly source: AmbientSource;
  /** Relative mix level (0..1) multiplied by the player's Music volume. Default 1. */
  readonly volume?: number;
  /** Crossfade duration in milliseconds when switching tracks or stopping. Default 1200. */
  readonly fadeMs?: number;
  /** Loop playback continuously. Default true. */
  readonly loop?: boolean;
}

export type AmbientInput = BuiltInAmbientTrackId | AmbientSpec | null;

export type AmbientCommandSource =
  { readonly track: BuiltInAmbientTrackId } | { readonly assetPath: string };

export interface AmbientCommand {
  readonly source: AmbientCommandSource;
  readonly volume?: number;
  readonly fadeMs?: number;
  readonly loop?: boolean;
}

const AmbientAssetPathSchema = z
  .string()
  .min(1)
  .refine(
    (value) =>
      value.startsWith("assets/") &&
      !value.includes("\\") &&
      !value.includes("\0") &&
      !value
        .split("/")
        .some((segment) => !segment || segment === "." || segment === ".."),
    "Ambient asset path must be a normalized path under assets/.",
  );

export const AmbientCommandSourceSchema = z.union([
  z.strictObject({ track: BuiltInAmbientTrackIdSchema }),
  z.strictObject({ assetPath: AmbientAssetPathSchema }),
]) satisfies z.ZodType<AmbientCommandSource>;

export const AmbientCommandSchema = z.strictObject({
  source: AmbientCommandSourceSchema,
  volume: z.number().finite().min(0).max(1).optional(),
  fadeMs: z.number().finite().min(0).max(10_000).optional(),
  loop: z.boolean().optional(),
}) satisfies z.ZodType<AmbientCommand>;

export function isBuiltInAmbientTrackId(
  value: string,
): value is BuiltInAmbientTrackId {
  return (BUILT_IN_AMBIENT_TRACK_IDS as readonly string[]).includes(value);
}

export function ambientCommandsEqual(
  left: AmbientCommand | null,
  right: AmbientCommand | null,
): boolean {
  if (left === right) return true;
  if (left === null || right === null) return false;
  if (
    left.volume !== right.volume ||
    left.fadeMs !== right.fadeMs ||
    left.loop !== right.loop
  )
    return false;
  if ("track" in left.source && "track" in right.source)
    return left.source.track === right.source.track;
  if ("assetPath" in left.source && "assetPath" in right.source)
    return left.source.assetPath === right.source.assetPath;
  return false;
}
