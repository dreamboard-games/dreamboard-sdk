import type { SpaceId } from "./manifest";

export type SeatIndex = 0 | 1 | 2 | 3;

export const SEAT_INDICES: readonly SeatIndex[] = [0, 1, 2, 3];

export const SEAT_NAMES: Readonly<Record<SeatIndex, string>> = {
  0: "Red",
  1: "Blue",
  2: "Yellow",
  3: "Green",
};

export const OUTER_TRACK_LENGTH = 52;
export const OUTER_TRACK_LAST_PROGRESS = 50;
export const HOME_COLUMN_LENGTH = 5;
export const FINISH_PROGRESS = 56;
export const TOKENS_PER_PLAYER = 4;

export const START_TRACK_INDEX: Readonly<Record<SeatIndex, number>> = {
  0: 0,
  1: 13,
  2: 26,
  3: 39,
};

export const SAFE_TRACK_INDICES: readonly number[] = [
  0, 8, 13, 21, 26, 34, 39, 47,
];

const YARD_SPACES: Readonly<
  Record<SeatIndex, readonly [SpaceId, SpaceId, SpaceId, SpaceId]>
> = {
  0: ["yard-0-0", "yard-0-1", "yard-0-2", "yard-0-3"],
  1: ["yard-1-0", "yard-1-1", "yard-1-2", "yard-1-3"],
  2: ["yard-2-0", "yard-2-1", "yard-2-2", "yard-2-3"],
  3: ["yard-3-0", "yard-3-1", "yard-3-2", "yard-3-3"],
};

const HOME_SPACES: Readonly<
  Record<SeatIndex, readonly [SpaceId, SpaceId, SpaceId, SpaceId, SpaceId]>
> = {
  0: ["home-0-0", "home-0-1", "home-0-2", "home-0-3", "home-0-4"],
  1: ["home-1-0", "home-1-1", "home-1-2", "home-1-3", "home-1-4"],
  2: ["home-2-0", "home-2-1", "home-2-2", "home-2-3", "home-2-4"],
  3: ["home-3-0", "home-3-1", "home-3-2", "home-3-3", "home-3-4"],
};

const FINISH_SPACES: Readonly<Record<SeatIndex, SpaceId>> = {
  0: "finish-0",
  1: "finish-1",
  2: "finish-2",
  3: "finish-3",
};

export const TRACK_SPACES: readonly SpaceId[] = [
  "track-0",
  "track-1",
  "track-2",
  "track-3",
  "track-4",
  "track-5",
  "track-6",
  "track-7",
  "track-8",
  "track-9",
  "track-10",
  "track-11",
  "track-12",
  "track-13",
  "track-14",
  "track-15",
  "track-16",
  "track-17",
  "track-18",
  "track-19",
  "track-20",
  "track-21",
  "track-22",
  "track-23",
  "track-24",
  "track-25",
  "track-26",
  "track-27",
  "track-28",
  "track-29",
  "track-30",
  "track-31",
  "track-32",
  "track-33",
  "track-34",
  "track-35",
  "track-36",
  "track-37",
  "track-38",
  "track-39",
  "track-40",
  "track-41",
  "track-42",
  "track-43",
  "track-44",
  "track-45",
  "track-46",
  "track-47",
  "track-48",
  "track-49",
  "track-50",
  "track-51",
];

const SAFE_SPACE_SET = new Set<SpaceId>(
  SAFE_TRACK_INDICES.map((index) => TRACK_SPACES[index]),
);

const TRACK_INDEX_BY_SPACE = new Map<SpaceId, number>(
  TRACK_SPACES.map((spaceId, index) => [spaceId, index]),
);

export function asSeatIndex(index: number): SeatIndex {
  if (index === 0 || index === 1 || index === 2 || index === 3) return index;
  throw new Error(`Invalid Ludo seat index: ${index}`);
}

export function yardSpacesForSeat(seat: SeatIndex): readonly SpaceId[] {
  return YARD_SPACES[seat];
}

export function yardSpaceId(seat: SeatIndex, slot: number): SpaceId {
  const space = YARD_SPACES[seat][slot];
  if (!space) throw new Error(`Invalid yard slot ${slot} for seat ${seat}`);
  return space;
}

export function homeSpaceId(seat: SeatIndex, step: number): SpaceId {
  const space = HOME_SPACES[seat][step];
  if (!space) throw new Error(`Invalid home step ${step} for seat ${seat}`);
  return space;
}

export function finishSpaceId(seat: SeatIndex): SpaceId {
  return FINISH_SPACES[seat];
}

export function startSpaceId(seat: SeatIndex): SpaceId {
  return TRACK_SPACES[START_TRACK_INDEX[seat]];
}

export function trackSpaceId(index: number): SpaceId {
  const normalized =
    ((index % OUTER_TRACK_LENGTH) + OUTER_TRACK_LENGTH) % OUTER_TRACK_LENGTH;
  return TRACK_SPACES[normalized];
}

export function trackIndexOfSpace(spaceId: SpaceId): number | null {
  return TRACK_INDEX_BY_SPACE.get(spaceId) ?? null;
}

export function isSafeSpace(spaceId: SpaceId): boolean {
  return SAFE_SPACE_SET.has(spaceId);
}

export function isOuterTrackSpace(spaceId: SpaceId): boolean {
  return TRACK_INDEX_BY_SPACE.has(spaceId);
}

export function isYardSpace(spaceId: SpaceId): boolean {
  return spaceId.startsWith("yard-");
}

export function isFinishSpace(spaceId: SpaceId): boolean {
  return spaceId.startsWith("finish-");
}

/**
 * Returns the board SpaceId for a token owned by `seat` at `progress` (0..56).
 * `progress` 0..50 = outer track, 51..55 = colored home column, 56 = finish.
 */
export function spaceForProgress(seat: SeatIndex, progress: number): SpaceId {
  if (progress < 0 || progress > FINISH_PROGRESS) {
    throw new Error(`Invalid token progress ${progress} for seat ${seat}`);
  }
  if (progress <= OUTER_TRACK_LAST_PROGRESS) {
    return trackSpaceId(START_TRACK_INDEX[seat] + progress);
  }
  if (progress < FINISH_PROGRESS) {
    return homeSpaceId(seat, progress - (OUTER_TRACK_LAST_PROGRESS + 1));
  }
  return finishSpaceId(seat);
}

/**
 * Derives a token's numeric progress (-1 = yard, 0..50 = outer track, 51..55 = home column, 56 = finish)
 * directly from its current SpaceId on the board.
 */
export function progressForSpace(seat: SeatIndex, spaceId: SpaceId): number {
  if (YARD_SPACES[seat].includes(spaceId)) return -1;
  if (FINISH_SPACES[seat] === spaceId) return FINISH_PROGRESS;
  const homeIndex = HOME_SPACES[seat].indexOf(spaceId);
  if (homeIndex >= 0) return OUTER_TRACK_LAST_PROGRESS + 1 + homeIndex;
  const trackIndex = trackIndexOfSpace(spaceId);
  if (trackIndex !== null) {
    return (
      (trackIndex - START_TRACK_INDEX[seat] + OUTER_TRACK_LENGTH) %
      OUTER_TRACK_LENGTH
    );
  }
  throw new Error(`Space '${spaceId}' is not a valid space for seat ${seat}.`);
}
