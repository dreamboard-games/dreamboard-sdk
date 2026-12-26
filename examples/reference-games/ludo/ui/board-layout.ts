/**
 * Pure UI geometry & accessible visual identity for the 15x15 classic Ludo board.
 * Kept strictly independent from `app/` so hosted UI bundles stay reducer-free.
 */

export const BOARD_VIEWBOX_SIZE = 1536;
export const BOARD_MARGIN = 48;
export const CELL_SIZE = 96; // 15 * 96 + 2 * 48 = 1536

export type SeatIndex = 0 | 1 | 2 | 3;

export interface SeatVisual {
  readonly seat: SeatIndex;
  readonly name: string;
  readonly emblemName: string;
  /** Primary rich jewel tone for yard frame, home lane, and token body. */
  readonly color: string;
  /** Lighter glossy highlight shade for lacquered domes and yard sheen. */
  readonly highlight: string;
  /** Deeper border/shadow shade for crisp contrast. */
  readonly deep: string;
  /** Soft tint for home lane / recessed wells. */
  readonly tint: string;
  /** Readable light accent for dark tabletop surfaces. */
  readonly bright: string;
  /** Foreground text on top of `color`. */
  readonly ink: string;
}

export const SEAT_VISUALS: Readonly<Record<SeatIndex, SeatVisual>> = {
  0: {
    seat: 0,
    name: "Red",
    emblemName: "Sun",
    color: "#a8292b",
    highlight: "#cf4547",
    deep: "#6a1618",
    tint: "#f5dcd7",
    bright: "#f0857c",
    ink: "#fdf8f2",
  },
  1: {
    seat: 1,
    name: "Blue",
    emblemName: "Diamond",
    color: "#21538a",
    highlight: "#3573b8",
    deep: "#123257",
    tint: "#dbe6f2",
    bright: "#7bb5f5",
    ink: "#f6faff",
  },
  2: {
    seat: 2,
    name: "Yellow",
    emblemName: "Star",
    color: "#c48b1c",
    highlight: "#dfa733",
    deep: "#7b5308",
    tint: "#f6e9c8",
    bright: "#f1c963",
    ink: "#261804",
  },
  3: {
    seat: 3,
    name: "Green",
    emblemName: "Leaf",
    color: "#1e6b48",
    highlight: "#2f8c61",
    deep: "#10432c",
    tint: "#d8ece1",
    bright: "#6bd49c",
    ink: "#f4fff8",
  },
};

export interface BoardCoord {
  readonly x: number;
  readonly y: number;
}

export interface TrackCellMeta {
  readonly id: string;
  readonly index: number;
  readonly col: number;
  readonly row: number;
  readonly x: number;
  readonly y: number;
  readonly startForSeat: SeatIndex | null;
  readonly isStarSafe: boolean;
  readonly isSafe: boolean;
  readonly arrowDirection: "right" | "down" | "left" | "up" | null;
}

export interface HomeCellMeta {
  readonly id: string;
  readonly seat: SeatIndex;
  readonly step: number;
  readonly col: number;
  readonly row: number;
  readonly x: number;
  readonly y: number;
}

export interface YardSlotMeta {
  readonly id: string;
  readonly seat: SeatIndex;
  readonly slot: number;
  readonly x: number;
  readonly y: number;
}

export function cellOrigin(col: number, row: number): BoardCoord {
  return {
    x: BOARD_MARGIN + col * CELL_SIZE,
    y: BOARD_MARGIN + row * CELL_SIZE,
  };
}

export function cellCenter(col: number, row: number): BoardCoord {
  return {
    x: BOARD_MARGIN + (col + 0.5) * CELL_SIZE,
    y: BOARD_MARGIN + (row + 0.5) * CELL_SIZE,
  };
}

/** 52 clockwise outer-track cells (col, row) starting at Red's start (1, 6). */
const TRACK_GRID_COORDS: readonly (readonly [number, number])[] = [
  // Left arm top row (going right): 0..4
  [1, 6],
  [2, 6],
  [3, 6],
  [4, 6],
  [5, 6],
  // Top arm left col (going up): 5..10
  [6, 5],
  [6, 4],
  [6, 3],
  [6, 2],
  [6, 1],
  [6, 0],
  // Top turn: 11..12
  [7, 0],
  [8, 0],
  // Top arm right col (going down): 13..17
  [8, 1],
  [8, 2],
  [8, 3],
  [8, 4],
  [8, 5],
  // Right arm top row (going right): 18..23
  [9, 6],
  [10, 6],
  [11, 6],
  [12, 6],
  [13, 6],
  [14, 6],
  // Right turn: 24..25
  [14, 7],
  [14, 8],
  // Right arm bottom row (going left): 26..30
  [13, 8],
  [12, 8],
  [11, 8],
  [10, 8],
  [9, 8],
  // Bottom arm right col (going down): 31..36
  [8, 9],
  [8, 10],
  [8, 11],
  [8, 12],
  [8, 13],
  [8, 14],
  // Bottom turn: 37..38
  [7, 14],
  [6, 14],
  // Bottom arm left col (going up): 39..43
  [6, 13],
  [6, 12],
  [6, 11],
  [6, 10],
  [6, 9],
  // Left arm bottom row (going left): 44..49
  [5, 8],
  [4, 8],
  [3, 8],
  [2, 8],
  [1, 8],
  [0, 8],
  // Left turn: 50..51
  [0, 7],
  [0, 6],
];

const START_SEAT_BY_TRACK: Readonly<Record<number, SeatIndex>> = {
  0: 0,
  13: 1,
  26: 2,
  39: 3,
};

const STAR_SAFE_INDICES = new Set([8, 21, 34, 47]);

const ARROW_BY_TRACK: Readonly<
  Record<number, "right" | "down" | "left" | "up">
> = {
  0: "right",
  13: "down",
  26: "left",
  39: "up",
  50: "right",
  11: "down",
  24: "left",
  37: "up",
};

export const TRACK_CELLS: readonly TrackCellMeta[] = TRACK_GRID_COORDS.map(
  ([col, row], index) => {
    const { x, y } = cellCenter(col, row);
    const startForSeat =
      index in START_SEAT_BY_TRACK ? START_SEAT_BY_TRACK[index] : null;
    const isStarSafe = STAR_SAFE_INDICES.has(index);
    return {
      id: `track-${index}`,
      index,
      col,
      row,
      x,
      y,
      startForSeat,
      isStarSafe,
      isSafe: startForSeat !== null || isStarSafe,
      arrowDirection: ARROW_BY_TRACK[index] ?? null,
    };
  },
);

const HOME_GRID_COORDS: Readonly<
  Record<SeatIndex, readonly (readonly [number, number])[]>
> = {
  0: [
    [1, 7],
    [2, 7],
    [3, 7],
    [4, 7],
    [5, 7],
  ],
  1: [
    [7, 1],
    [7, 2],
    [7, 3],
    [7, 4],
    [7, 5],
  ],
  2: [
    [13, 7],
    [12, 7],
    [11, 7],
    [10, 7],
    [9, 7],
  ],
  3: [
    [7, 13],
    [7, 12],
    [7, 11],
    [7, 10],
    [7, 9],
  ],
};

export const HOME_CELLS: readonly HomeCellMeta[] = (
  [0, 1, 2, 3] as const
).flatMap((seat) =>
  HOME_GRID_COORDS[seat].map(([col, row], step) => {
    const { x, y } = cellCenter(col, row);
    return {
      id: `home-${seat}-${step}`,
      seat,
      step,
      col,
      row,
      x,
      y,
    };
  }),
);

/** Yard quadrant origins (col, row) for the four 6x6 corners. */
export const YARD_QUADRANTS: readonly {
  readonly seat: SeatIndex;
  readonly col: number;
  readonly row: number;
}[] = [
  { seat: 0, col: 0, row: 0 },
  { seat: 1, col: 9, row: 0 },
  { seat: 2, col: 9, row: 9 },
  { seat: 3, col: 0, row: 9 },
];

const YARD_SLOT_OFFSETS: readonly (readonly [number, number])[] = [
  [1.85, 1.85],
  [4.15, 1.85],
  [1.85, 4.15],
  [4.15, 4.15],
];

export const YARD_SLOTS: readonly YardSlotMeta[] = YARD_QUADRANTS.flatMap(
  ({ seat, col, row }) =>
    YARD_SLOT_OFFSETS.map(([dx, dy], slot) => ({
      id: `yard-${seat}-${slot}`,
      seat,
      slot,
      x: BOARD_MARGIN + (col + dx) * CELL_SIZE,
      y: BOARD_MARGIN + (row + dy) * CELL_SIZE,
    })),
);

/** Center finish triangle centroids for the 3x3 pinwheel (cols 6..9, rows 6..9). */
export const FINISH_CENTERS: Readonly<Record<SeatIndex, BoardCoord>> = {
  0: {
    x: BOARD_MARGIN + 6.62 * CELL_SIZE,
    y: BOARD_MARGIN + 7.5 * CELL_SIZE,
  },
  1: {
    x: BOARD_MARGIN + 7.5 * CELL_SIZE,
    y: BOARD_MARGIN + 6.62 * CELL_SIZE,
  },
  2: {
    x: BOARD_MARGIN + 8.38 * CELL_SIZE,
    y: BOARD_MARGIN + 7.5 * CELL_SIZE,
  },
  3: {
    x: BOARD_MARGIN + 7.5 * CELL_SIZE,
    y: BOARD_MARGIN + 8.38 * CELL_SIZE,
  },
};

export const SPACE_COORDS: ReadonlyMap<string, BoardCoord> = new Map<
  string,
  BoardCoord
>([
  ...YARD_SLOTS.map((slot) => [slot.id, { x: slot.x, y: slot.y }] as const),
  ...TRACK_CELLS.map((cell) => [cell.id, { x: cell.x, y: cell.y }] as const),
  ...HOME_CELLS.map((cell) => [cell.id, { x: cell.x, y: cell.y }] as const),
  ...([0, 1, 2, 3] as const).map(
    (seat) => [`finish-${seat}`, FINISH_CENTERS[seat]] as const,
  ),
]);

export function spaceCoords(spaceId: string): BoardCoord {
  return (
    SPACE_COORDS.get(spaceId) ?? {
      x: BOARD_VIEWBOX_SIZE / 2,
      y: BOARD_VIEWBOX_SIZE / 2,
    }
  );
}

export function formatSpaceShort(spaceId: string): string {
  if (spaceId.startsWith("yard-")) return "Yard";
  if (spaceId.startsWith("finish-")) return "Home";
  if (spaceId.startsWith("home-")) {
    const step = Number(spaceId.split("-")[2] ?? "0") + 1;
    return `H${step}`;
  }
  if (spaceId.startsWith("track-")) {
    const idx = Number(spaceId.split("-")[1] ?? "0");
    if (idx === 0) return "Red Start";
    if (idx === 13) return "Blue Start";
    if (idx === 26) return "Yellow Start";
    if (idx === 39) return "Green Start";
    if (STAR_SAFE_INDICES.has(idx)) return `★${idx}`;
    return `#${idx}`;
  }
  return spaceId;
}
