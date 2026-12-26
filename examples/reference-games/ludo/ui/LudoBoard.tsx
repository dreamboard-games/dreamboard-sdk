import { useMemo, useState } from "react";
import {
  BoardCallout,
  BoardToken,
  BoardViewport,
  spreadTokens,
  type BoardCalloutTone,
} from "@dreamboard-games/table";
import {
  BOARD_MARGIN,
  BOARD_VIEWBOX_SIZE,
  CELL_SIZE,
  FINISH_CENTERS,
  HOME_CELLS,
  SEAT_VISUALS,
  TRACK_CELLS,
  YARD_QUADRANTS,
  YARD_SLOTS,
  cellOrigin,
  spaceCoords,
} from "./board-layout";
import { SeatEmblemSvg } from "./Emblems";
import type { GameView } from "./game";

export interface LudoCallout {
  readonly key: string;
  readonly text: string;
  readonly x: number;
  readonly y: number;
  readonly tone: BoardCalloutTone;
}

function DirectionArrow({
  x,
  y,
  direction,
  color,
}: {
  readonly x: number;
  readonly y: number;
  readonly direction: "right" | "down" | "left" | "up";
  readonly color: string;
}) {
  const rotation =
    direction === "right"
      ? 0
      : direction === "down"
        ? 90
        : direction === "left"
          ? 180
          : 270;
  return (
    <g
      transform={`translate(${x} ${y}) rotate(${rotation})`}
      aria-hidden="true"
    >
      <path d="M-16,-11 L7,0 L-16,11 L-9.5,0 Z" fill={color} opacity={0.82} />
    </g>
  );
}

function SafeStarMark({ x, y }: { readonly x: number; readonly y: number }) {
  return (
    <g transform={`translate(${x} ${y})`} aria-hidden="true">
      {/* Subtle embossed inlay shadow */}
      <circle
        cx={0}
        cy={1.2}
        r={28}
        fill="none"
        stroke="#fff9eb"
        strokeWidth={2.2}
        opacity={0.7}
      />
      <circle
        cx={0}
        cy={0}
        r={27}
        fill="#ead7ae"
        fillOpacity={0.42}
        stroke="#b88e3d"
        strokeWidth={2.2}
      />
      <circle
        cx={0}
        cy={0}
        r={22}
        fill="none"
        stroke="#c9a24f"
        strokeWidth={1}
        opacity={0.58}
      />
      <polygon
        points="0,-19 5.2,-6.1 19,-5.5 8,3.2 11.8,16.8 0,8.8 -11.8,16.8 -8,3.2 -19,-5.5 -5.2,-6.1"
        fill="url(#ludo-brass-star)"
        stroke="#8d6822"
        strokeWidth={1.1}
        strokeLinejoin="round"
      />
    </g>
  );
}

export function LudoBoard({
  view,
  canMove,
  pendingTokenId,
  previewSpace,
  highlightedTokenId,
  onSelectToken,
  callouts,
  stepCountdown,
}: {
  readonly view: GameView;
  readonly canMove: boolean;
  readonly pendingTokenId?: string;
  readonly previewSpace?: string;
  readonly highlightedTokenId: string | null;
  readonly onSelectToken: (tokenId: GameView["tokens"][number]["id"]) => void;
  readonly callouts: readonly LudoCallout[];
  readonly stepCountdown: {
    readonly tokenId: string;
    readonly remaining: number;
  } | null;
}) {
  const [hoveredTokenId, setHoveredTokenId] = useState<string | null>(null);

  const legalByTokenId = useMemo(() => {
    const map = new Map<string, GameView["legalMoves"][number]>();
    if (!canMove) return map;
    for (const move of view.legalMoves) {
      map.set(move.tokenId, move);
    }
    return map;
  }, [canMove, view.legalMoves]);

  // Group all tokens by spaceId so stacked tokens fan smoothly via spreadTokens.
  const tokensBySpace = useMemo(() => {
    const groups = new Map<string, GameView["tokens"][number][]>();
    for (const token of view.tokens) {
      const list = groups.get(token.spaceId) ?? [];
      list.push(token);
      groups.set(token.spaceId, list);
    }
    return groups;
  }, [view.tokens]);

  const focusedTokenId = hoveredTokenId ?? highlightedTokenId;

  // Center 3x3 bounds for the pinwheel finish zone (cols 6..9, rows 6..9)
  const centerX = BOARD_MARGIN + 6 * CELL_SIZE;
  const centerY = BOARD_MARGIN + 6 * CELL_SIZE;
  const centerSize = 3 * CELL_SIZE;
  const centerMidX = centerX + centerSize / 2;
  const centerMidY = centerY + centerSize / 2;

  const boardInnerSize = CELL_SIZE * 15;
  const cornerRivets = [
    [24, 24],
    [BOARD_VIEWBOX_SIZE - 24, 24],
    [24, BOARD_VIEWBOX_SIZE - 24],
    [BOARD_VIEWBOX_SIZE - 24, BOARD_VIEWBOX_SIZE - 24],
  ] as const;

  return (
    <div className="ludo-board-frame" data-ludo-board="main">
      <BoardViewport
        width={BOARD_VIEWBOX_SIZE}
        height={BOARD_VIEWBOX_SIZE}
        showControls={false}
        ariaLabel="Classic 15 by 15 Ludo board"
        className="ludo-board-viewport"
        svgClassName="ludo-board-svg"
      >
        {({ guardClick }) => (
          <>
            <defs>
              {/* Multi-layer beveled walnut wood frame gradients */}
              <linearGradient
                id="ludo-wood-outer"
                x1="0%"
                y1="0%"
                x2="100%"
                y2="100%"
              >
                <stop offset="0%" stopColor="#633b22" />
                <stop offset="32%" stopColor="#4c2c18" />
                <stop offset="68%" stopColor="#3e2414" />
                <stop offset="100%" stopColor="#29160c" />
              </linearGradient>
              <linearGradient
                id="ludo-wood-bevel"
                x1="100%"
                y1="100%"
                x2="0%"
                y2="0%"
              >
                <stop offset="0%" stopColor="#5a351e" />
                <stop offset="48%" stopColor="#382012" />
                <stop offset="100%" stopColor="#25130a" />
              </linearGradient>
              <linearGradient
                id="ludo-brass-inlay"
                x1="0%"
                y1="0%"
                x2="100%"
                y2="100%"
              >
                <stop offset="0%" stopColor="#f0d48f" />
                <stop offset="45%" stopColor="#c9a45c" />
                <stop offset="75%" stopColor="#e5c378" />
                <stop offset="100%" stopColor="#9c7735" />
              </linearGradient>
              <linearGradient
                id="ludo-brass-star"
                x1="20%"
                y1="0%"
                x2="80%"
                y2="100%"
              >
                <stop offset="0%" stopColor="#e8c876" />
                <stop offset="55%" stopColor="#c99c42" />
                <stop offset="100%" stopColor="#9d7427" />
              </linearGradient>

              {/* Warm parchment & recessed court gradients */}
              <linearGradient
                id="ludo-parchment"
                x1="0%"
                y1="0%"
                x2="100%"
                y2="100%"
              >
                <stop offset="0%" stopColor="#f6eedb" />
                <stop offset="100%" stopColor="#ece0c5" />
              </linearGradient>
              <linearGradient
                id="ludo-court-parchment"
                x1="0%"
                y1="0%"
                x2="100%"
                y2="100%"
              >
                <stop offset="0%" stopColor="#f8f2e2" />
                <stop offset="100%" stopColor="#eee3ca" />
              </linearGradient>

              {/* Sculpted sunken circular well shadow */}
              <radialGradient id="ludo-well-recess" cx="56%" cy="58%" r="64%">
                <stop offset="0%" stopColor="#fdf9ee" />
                <stop offset="68%" stopColor="#f0e5cd" />
                <stop offset="92%" stopColor="#d8c7a4" />
                <stop offset="100%" stopColor="#b9a37b" />
              </radialGradient>

              {/* Per-seat lacquered yard & enamel pawn gradients */}
              {([0, 1, 2, 3] as const).map((seat) => {
                const v = SEAT_VISUALS[seat];
                return (
                  <g key={`seat-defs-${seat}`}>
                    <linearGradient
                      id={`ludo-yard-grad-${seat}`}
                      x1="0%"
                      y1="0%"
                      x2="100%"
                      y2="100%"
                    >
                      <stop offset="0%" stopColor={v.highlight} />
                      <stop offset="45%" stopColor={v.color} />
                      <stop offset="100%" stopColor={v.deep} />
                    </linearGradient>
                    <radialGradient
                      id={`ludo-pawn-grad-${seat}`}
                      cx="34%"
                      cy="28%"
                      r="70%"
                    >
                      <stop offset="0%" stopColor={v.highlight} />
                      <stop offset="52%" stopColor={v.color} />
                      <stop offset="100%" stopColor={v.deep} />
                    </radialGradient>
                    <linearGradient
                      id={`ludo-pinwheel-grad-${seat}`}
                      x1="0%"
                      y1="0%"
                      x2="100%"
                      y2="100%"
                    >
                      <stop offset="0%" stopColor={v.highlight} />
                      <stop offset="55%" stopColor={v.color} />
                      <stop offset="100%" stopColor={v.deep} />
                    </linearGradient>
                  </g>
                );
              })}

              {/* Center walnut rosette gradient */}
              <radialGradient id="ludo-rosette-wood" cx="38%" cy="32%" r="68%">
                <stop offset="0%" stopColor="#4f2f1c" />
                <stop offset="65%" stopColor="#2c170c" />
                <stop offset="100%" stopColor="#1b0e07" />
              </radialGradient>

              {/* Glossy pawn dome highlight */}
              <radialGradient id="ludo-pawn-spec" cx="50%" cy="45%" r="55%">
                <stop offset="0%" stopColor="#ffffff" stopOpacity="0.52" />
                <stop offset="65%" stopColor="#ffffff" stopOpacity="0.14" />
                <stop offset="100%" stopColor="#ffffff" stopOpacity="0" />
              </radialGradient>

              {/* Grounded pawn drop shadow */}
              <filter
                id="ludo-token-shadow"
                x="-35%"
                y="-30%"
                width="175%"
                height="185%"
              >
                <feDropShadow
                  dx="1.5"
                  dy="6.5"
                  stdDeviation="4.5"
                  floodColor="#140a04"
                  floodOpacity="0.48"
                />
              </filter>

              {/* Crisp floating badge shadow */}
              <filter
                id="ludo-badge-shadow"
                x="-25%"
                y="-35%"
                width="150%"
                height="190%"
              >
                <feDropShadow
                  dx="0"
                  dy="3"
                  stdDeviation="3.2"
                  floodColor="#0b0907"
                  floodOpacity="0.55"
                />
              </filter>
            </defs>

            {/* Outer carved beveled walnut wood frame */}
            <rect
              x={0}
              y={0}
              width={BOARD_VIEWBOX_SIZE}
              height={BOARD_VIEWBOX_SIZE}
              rx={44}
              fill="url(#ludo-wood-outer)"
            />
            {/* Soft top-left catchlight on walnut rim */}
            <rect
              x={2.5}
              y={2.5}
              width={BOARD_VIEWBOX_SIZE - 5}
              height={BOARD_VIEWBOX_SIZE - 5}
              rx={42}
              fill="none"
              stroke="#d9b677"
              strokeWidth={1.6}
              opacity={0.28}
            />
            {/* Inner stepped walnut molding */}
            <rect
              x={12}
              y={12}
              width={BOARD_VIEWBOX_SIZE - 24}
              height={BOARD_VIEWBOX_SIZE - 24}
              rx={34}
              fill="url(#ludo-wood-bevel)"
              stroke="#1d0f07"
              strokeWidth={2}
            />
            {/* Thin brass inlay hairline */}
            <rect
              x={24}
              y={24}
              width={BOARD_VIEWBOX_SIZE - 48}
              height={BOARD_VIEWBOX_SIZE - 48}
              rx={25}
              fill="none"
              stroke="url(#ludo-brass-inlay)"
              strokeWidth={3.2}
              opacity={0.82}
            />
            {/* Brass corner inlay pins */}
            {cornerRivets.map(([rx, ry], idx) => (
              <g key={idx} aria-hidden="true">
                <circle
                  cx={rx}
                  cy={ry}
                  r={5.5}
                  fill="#29160c"
                  stroke="#e5c378"
                  strokeWidth={2}
                />
                <circle cx={rx - 1} cy={ry - 1} r={2} fill="#f4dc9c" />
              </g>
            ))}

            {/* Recessed walnut seat groove around parchment canvas */}
            <rect
              x={BOARD_MARGIN - 8}
              y={BOARD_MARGIN - 8}
              width={boardInnerSize + 16}
              height={boardInnerSize + 16}
              rx={19}
              fill="#211209"
              stroke="#5c3820"
              strokeWidth={1.5}
            />

            {/* Inner warm parchment board canvas */}
            <rect
              x={BOARD_MARGIN}
              y={BOARD_MARGIN}
              width={boardInnerSize}
              height={boardInnerSize}
              rx={14}
              fill="url(#ludo-parchment)"
              stroke="#8c6c42"
              strokeWidth={2.6}
            />

            {/* 52-space circular outer track */}
            <g className="ludo-track-layer">
              {TRACK_CELLS.map((cell) => {
                const origin = cellOrigin(cell.col, cell.row);
                const startVisual =
                  cell.startForSeat !== null
                    ? SEAT_VISUALS[cell.startForSeat]
                    : null;
                const fill = startVisual
                  ? `url(#ludo-yard-grad-${cell.startForSeat})`
                  : cell.isStarSafe
                    ? "#f1e2be"
                    : cell.index % 2 === 0
                      ? "#f6eedb"
                      : "#ede2c9";
                return (
                  <g key={cell.id} data-space-id={cell.id}>
                    <rect
                      x={origin.x}
                      y={origin.y}
                      width={CELL_SIZE}
                      height={CELL_SIZE}
                      fill={fill}
                      stroke="#c7b38e"
                      strokeWidth={1.9}
                    />
                    {!startVisual && (
                      <rect
                        x={origin.x + 2.5}
                        y={origin.y + 2.5}
                        width={CELL_SIZE - 5}
                        height={CELL_SIZE - 5}
                        fill="none"
                        stroke="#fffcf4"
                        strokeWidth={1.1}
                        opacity={0.55}
                      />
                    )}
                    {startVisual && (
                      <>
                        <rect
                          x={origin.x + 6}
                          y={origin.y + 6}
                          width={CELL_SIZE - 12}
                          height={CELL_SIZE - 12}
                          rx={9}
                          fill="none"
                          stroke="#f0d48f"
                          strokeWidth={2.2}
                          opacity={0.62}
                        />
                        {cell.arrowDirection && (
                          <DirectionArrow
                            x={cell.x}
                            y={cell.y}
                            direction={cell.arrowDirection}
                            color={startVisual.ink}
                          />
                        )}
                      </>
                    )}
                    {!startVisual && cell.isStarSafe && (
                      <SafeStarMark x={cell.x} y={cell.y} />
                    )}
                    {!startVisual &&
                      !cell.isStarSafe &&
                      cell.arrowDirection && (
                        <DirectionArrow
                          x={cell.x}
                          y={cell.y}
                          direction={cell.arrowDirection}
                          color={
                            SEAT_VISUALS[
                              cell.index === 50
                                ? 0
                                : cell.index === 11
                                  ? 1
                                  : cell.index === 24
                                    ? 2
                                    : 3
                            ].color
                          }
                        />
                      )}
                  </g>
                );
              })}
            </g>

            {/* 4 colored 5-space home columns */}
            <g className="ludo-home-columns">
              {HOME_CELLS.map((cell) => {
                const origin = cellOrigin(cell.col, cell.row);
                const visual = SEAT_VISUALS[cell.seat];
                return (
                  <g key={cell.id} data-space-id={cell.id}>
                    <rect
                      x={origin.x}
                      y={origin.y}
                      width={CELL_SIZE}
                      height={CELL_SIZE}
                      fill="#f1e6ce"
                      stroke="#c7b38e"
                      strokeWidth={1.9}
                    />
                    <rect
                      x={origin.x + 7}
                      y={origin.y + 7}
                      width={CELL_SIZE - 14}
                      height={CELL_SIZE - 14}
                      rx={10}
                      fill={`url(#ludo-yard-grad-${cell.seat})`}
                      stroke={visual.deep}
                      strokeWidth={1.4}
                    />
                    <rect
                      x={origin.x + 10.5}
                      y={origin.y + 10.5}
                      width={CELL_SIZE - 21}
                      height={CELL_SIZE - 21}
                      rx={7}
                      fill="none"
                      stroke="#f0d48f"
                      strokeWidth={1.2}
                      opacity={0.42}
                    />
                    <g
                      transform={`translate(${cell.x} ${cell.y})`}
                      opacity={0.34}
                    >
                      <SeatEmblemSvg
                        seat={cell.seat}
                        size={26}
                        fill={visual.ink}
                      />
                    </g>
                  </g>
                );
              })}
            </g>

            {/* 4 lacquered home yards (6x6 corners) */}
            <g className="ludo-yards">
              {YARD_QUADRANTS.map(({ seat, col, row }) => {
                const visual = SEAT_VISUALS[seat];
                const origin = cellOrigin(col, row);
                const yardSize = 6 * CELL_SIZE;
                const isActiveSeat = view.activePlayerIndex === seat;
                const finishedCount =
                  view.finishedByPlayer[view.playerIds[seat]] ?? 0;
                return (
                  <g
                    key={seat}
                    data-yard-seat={seat}
                    data-active-yard={isActiveSeat || undefined}
                  >
                    <rect
                      x={origin.x}
                      y={origin.y}
                      width={yardSize}
                      height={yardSize}
                      rx={13}
                      fill={`url(#ludo-yard-grad-${seat})`}
                      stroke={isActiveSeat ? "#f2cf72" : visual.deep}
                      strokeWidth={isActiveSeat ? 6.5 : 3}
                    />
                    {/* Thin warm-gold inner framing inside each yard */}
                    <rect
                      x={origin.x + 12}
                      y={origin.y + 12}
                      width={yardSize - 24}
                      height={yardSize - 24}
                      rx={9}
                      fill="none"
                      stroke="#e8c980"
                      strokeWidth={2.2}
                      opacity={isActiveSeat ? 0.82 : 0.48}
                    />
                    {/* Recessed cream court with brass accent rim */}
                    <rect
                      x={origin.x + 50}
                      y={origin.y + 50}
                      width={yardSize - 100}
                      height={yardSize - 100}
                      rx={26}
                      fill="url(#ludo-court-parchment)"
                      stroke={visual.deep}
                      strokeWidth={3.8}
                    />
                    <rect
                      x={origin.x + 56}
                      y={origin.y + 56}
                      width={yardSize - 112}
                      height={yardSize - 112}
                      rx={21}
                      fill="none"
                      stroke="#c9a45c"
                      strokeWidth={1.6}
                      opacity={0.55}
                    />
                    {/* Embossed court watermark emblem */}
                    <g
                      transform={`translate(${origin.x + yardSize / 2} ${origin.y + yardSize / 2})`}
                      opacity={0.14}
                    >
                      <SeatEmblemSvg
                        seat={seat}
                        size={112}
                        fill={visual.color}
                      />
                    </g>
                    {/* Seat label on outer rim */}
                    <g
                      transform={`translate(${origin.x + yardSize / 2} ${origin.y + (row === 0 ? 31 : yardSize - 30)})`}
                    >
                      <text
                        textAnchor="middle"
                        dominantBaseline="central"
                        fontSize={21}
                        fontWeight={800}
                        letterSpacing="0.1em"
                        fill={visual.ink}
                      >
                        {`${visual.name.toUpperCase()} · ${finishedCount}/4`}
                      </text>
                    </g>
                  </g>
                );
              })}

              {/* 16 sculpted sunken circular yard wells */}
              {YARD_SLOTS.map((slot) => {
                const visual = SEAT_VISUALS[slot.seat];
                return (
                  <g
                    key={slot.id}
                    data-space-id={slot.id}
                    transform={`translate(${slot.x} ${slot.y})`}
                  >
                    {/* Outer subtle lip catchlight */}
                    <circle
                      cx={1.5}
                      cy={2}
                      r={46}
                      fill="none"
                      stroke="#fffcf4"
                      strokeWidth={2}
                      opacity={0.75}
                    />
                    {/* Colored inlaid collar */}
                    <circle
                      cx={0}
                      cy={0}
                      r={45}
                      fill={visual.tint}
                      stroke={visual.color}
                      strokeWidth={3.5}
                    />
                    {/* Sculpted sunken circular socket */}
                    <circle
                      cx={0}
                      cy={0}
                      r={37}
                      fill="url(#ludo-well-recess)"
                      stroke={visual.deep}
                      strokeWidth={1.6}
                      opacity={0.95}
                    />
                    {/* Subtle inner top shadow arc to sell depth */}
                    <path
                      d="M -27,-22 A 34,34 0 0 1 26,-23"
                      fill="none"
                      stroke="#5b4628"
                      strokeWidth={3.2}
                      strokeLinecap="round"
                      opacity={0.28}
                    />
                    {/* Inner colored inlay hairline */}
                    <circle
                      cx={0}
                      cy={0}
                      r={31}
                      fill="none"
                      stroke={visual.color}
                      strokeWidth={2}
                      opacity={0.62}
                    />
                  </g>
                );
              })}
            </g>

            {/* Center 3x3 faceted home pinwheel */}
            <g className="ludo-center-pinwheel">
              {/* Left triangle: Seat 0 (Red) */}
              <polygon
                points={`${centerX},${centerY} ${centerMidX},${centerMidY} ${centerX},${centerY + centerSize}`}
                fill="url(#ludo-pinwheel-grad-0)"
                data-space-id="finish-0"
              />
              {/* Top triangle: Seat 1 (Blue) */}
              <polygon
                points={`${centerX},${centerY} ${centerX + centerSize},${centerY} ${centerMidX},${centerMidY}`}
                fill="url(#ludo-pinwheel-grad-1)"
                data-space-id="finish-1"
              />
              {/* Right triangle: Seat 2 (Yellow) */}
              <polygon
                points={`${centerX + centerSize},${centerY} ${centerX + centerSize},${centerY + centerSize} ${centerMidX},${centerMidY}`}
                fill="url(#ludo-pinwheel-grad-2)"
                data-space-id="finish-2"
              />
              {/* Bottom triangle: Seat 3 (Green) */}
              <polygon
                points={`${centerX},${centerY + centerSize} ${centerMidX},${centerMidY} ${centerX + centerSize},${centerY + centerSize}`}
                fill="url(#ludo-pinwheel-grad-3)"
                data-space-id="finish-3"
              />
              {/* Crisp gold diagonal divider lines */}
              <line
                x1={centerX}
                y1={centerY}
                x2={centerX + centerSize}
                y2={centerY + centerSize}
                stroke="url(#ludo-brass-inlay)"
                strokeWidth={4}
              />
              <line
                x1={centerX + centerSize}
                y1={centerY}
                x2={centerX}
                y2={centerY + centerSize}
                stroke="url(#ludo-brass-inlay)"
                strokeWidth={4}
              />
              {/* Subtle emblems inside each finish triangle */}
              {([0, 1, 2, 3] as const).map((seat) => {
                const pos = FINISH_CENTERS[seat];
                return (
                  <g
                    key={seat}
                    transform={`translate(${pos.x} ${pos.y})`}
                    opacity={0.36}
                  >
                    <SeatEmblemSvg
                      seat={seat}
                      size={28}
                      fill={SEAT_VISUALS[seat].ink}
                    />
                  </g>
                );
              })}
              {/* Outer walnut & brass collar around center home */}
              <rect
                x={centerX}
                y={centerY}
                width={centerSize}
                height={centerSize}
                fill="none"
                stroke="#3d2313"
                strokeWidth={5.5}
              />
              <rect
                x={centerX + 3.5}
                y={centerY + 3.5}
                width={centerSize - 7}
                height={centerSize - 7}
                fill="none"
                stroke="#e8c980"
                strokeWidth={1.8}
                opacity={0.78}
              />
              {/* Center walnut & gold crown rosette */}
              <circle
                cx={centerMidX}
                cy={centerMidY}
                r={40}
                fill="url(#ludo-rosette-wood)"
                stroke="url(#ludo-brass-inlay)"
                strokeWidth={4.5}
              />
              <circle
                cx={centerMidX}
                cy={centerMidY}
                r={32}
                fill="none"
                stroke="#e8c980"
                strokeWidth={1.3}
                opacity={0.55}
              />
              {/* Clean gold crown + star emblem */}
              <g transform={`translate(${centerMidX} ${centerMidY})`}>
                <path
                  d="M-17,11 L-20,-7 L-9,1 L0,-14 L9,1 L20,-7 L17,11 Z"
                  fill="url(#ludo-brass-star)"
                  stroke="#fff3cf"
                  strokeWidth={1.2}
                  strokeLinejoin="round"
                />
                <rect
                  x={-16}
                  y={12.5}
                  width={32}
                  height={4.2}
                  rx={2}
                  fill="#e8c980"
                />
                <circle cx={0} cy={-16.5} r={2.6} fill="#fff3cf" />
              </g>
            </g>

            {/* Destination preview rings when choosing a token */}
            {canMove && view.legalMoves.length > 0 && (
              <g className="ludo-destination-previews">
                {view.legalMoves.map((move) => {
                  const dest = spaceCoords(move.toSpace);
                  const isFocused = focusedTokenId === move.tokenId;
                  const ringColor =
                    move.captureCount > 0
                      ? "#e0483a"
                      : move.reachesHome
                        ? "#e8c980"
                        : "#deb452";
                  return (
                    <g
                      key={`dest-${move.tokenId}`}
                      transform={`translate(${dest.x} ${dest.y})`}
                      data-destination-preview={move.toSpace}
                      data-focused={isFocused || undefined}
                      className="ludo-dest-ring"
                      onClick={guardClick(() => onSelectToken(move.tokenId))}
                    >
                      <circle
                        cx={0}
                        cy={0}
                        r={isFocused ? 42 : 36}
                        fill={ringColor}
                        fillOpacity={isFocused ? 0.28 : 0.16}
                        stroke={ringColor}
                        strokeWidth={isFocused ? 5.5 : 3.8}
                        strokeDasharray="10 6"
                      />
                    </g>
                  );
                })}
              </g>
            )}

            {/* Sculpted glossy enamel tokens with spreadTokens stacking */}
            <g className="ludo-tokens-layer">
              {view.tokens.map((token) => {
                const visual = SEAT_VISUALS[token.seat];
                const pending = token.id === pendingTokenId;
                const target = pending ? previewSpace : undefined;
                const base = spaceCoords(target ?? token.spaceId);
                // Keep an occupant visible until the confirmed landing. Offset
                // only the artwork so the BoardToken retains its hop target.
                const sharedTarget = target && tokensBySpace.has(target);
                const group = tokensBySpace.get(token.spaceId) ?? [token];
                const indexInSpace = group.findIndex((t) => t.id === token.id);
                const count = group.length;
                const isFinish = token.spaceId.startsWith("finish-");
                const { dx, dy } = spreadTokens(
                  Math.max(0, indexInSpace),
                  count,
                  isFinish ? 24 : 21,
                );
                const legalMove = legalByTokenId.get(token.id) ?? null;
                const isLegal = legalMove !== null;
                const isFocused = isLegal && focusedTokenId === token.id;
                const tokenScale = count > 1 ? 0.8 : 1;
                const countdown =
                  stepCountdown?.tokenId === token.id
                    ? stepCountdown.remaining
                    : null;

                return (
                  <BoardToken
                    key={token.id}
                    as="g"
                    x={target ? base.x : base.x + dx}
                    y={target ? base.y : base.y + dy}
                    motion="hop"
                    lift={28}
                    duration={0.2}
                    color={visual.color}
                    active={isLegal}
                    className={`ludo-token${isLegal ? " ludo-token--legal" : ""}${isFocused ? " ludo-token--focused" : ""}`}
                    onClick={
                      isLegal
                        ? guardClick(() => onSelectToken(token.id))
                        : undefined
                    }
                  >
                    <g
                      data-token-id={token.id}
                      data-token-seat={token.seat}
                      data-token-space={token.spaceId}
                      data-preview-space={target}
                      className={
                        sharedTarget ? "ludo-token--approaching" : undefined
                      }
                      aria-busy={pending || undefined}
                      data-legal-token={isLegal ? "true" : undefined}
                      data-capture-token={
                        legalMove && legalMove.captureCount > 0
                          ? "true"
                          : undefined
                      }
                      transform={`scale(${isFocused ? tokenScale * 1.09 : tokenScale})`}
                      onPointerEnter={
                        isLegal ? () => setHoveredTokenId(token.id) : undefined
                      }
                      onPointerLeave={
                        isLegal ? () => setHoveredTokenId(null) : undefined
                      }
                    >
                      {pending && (
                        <circle
                          r={44}
                          fill="none"
                          stroke={visual.deep}
                          strokeWidth={7}
                          strokeDasharray="12 6"
                          pointerEvents="none"
                        />
                      )}
                      {/* Warm-gold breathing ring for legal moves */}
                      {isLegal && (
                        <circle
                          cx={0}
                          cy={0}
                          r={44}
                          className="ludo-token-halo"
                          fill="none"
                          stroke={
                            legalMove.captureCount > 0 ? "#ef5a4d" : "#f0ca68"
                          }
                          strokeWidth={5.5}
                        />
                      )}

                      {/* Generous invisible hit circle for easy tapping */}
                      {isLegal && (
                        <circle cx={0} cy={0} r={48} fill="transparent" />
                      )}

                      {/* Sculpted glossy enamel pawn */}
                      <g filter="url(#ludo-token-shadow)">
                        {/* Turned lower pedestal rim */}
                        <circle cx={0} cy={4.5} r={33.5} fill={visual.deep} />
                        {/* Hairline outer contour for contrast on any square */}
                        <circle
                          cx={0}
                          cy={0}
                          r={33.4}
                          fill="none"
                          stroke="#1a0e07"
                          strokeOpacity={0.42}
                          strokeWidth={1.6}
                        />
                        {/* Glossy enamel dome with crisp ivory collar */}
                        <circle
                          cx={0}
                          cy={0}
                          r={31.5}
                          fill={`url(#ludo-pawn-grad-${token.seat})`}
                          stroke="#fbf3e2"
                          strokeWidth={3.8}
                        />
                        {/* Top-left enamel dome specular sheen */}
                        <ellipse
                          cx={-9}
                          cy={-11}
                          rx={13}
                          ry={8}
                          transform="rotate(-28 -9 -11)"
                          fill="url(#ludo-pawn-spec)"
                        />
                        {/* Recessed metallic/ivory inner bezel */}
                        <circle
                          cx={0}
                          cy={0}
                          r={21.5}
                          fill={visual.deep}
                          fillOpacity={0.18}
                          stroke={visual.ink}
                          strokeWidth={1.5}
                          strokeOpacity={0.48}
                        />
                        {/* Sharp high-contrast geometric emblem */}
                        <SeatEmblemSvg
                          seat={token.seat}
                          size={26}
                          fill={visual.ink}
                          stroke={visual.deep}
                          strokeWidth={0.75}
                        />
                      </g>

                      {/* Remaining steps badge during hop animation */}
                      {countdown !== null && countdown > 0 && (
                        <g transform="translate(24 -28)" aria-hidden="true">
                          <circle
                            cx={0}
                            cy={0}
                            r={16}
                            fill="#142b23"
                            stroke="#e8c980"
                            strokeWidth={2.5}
                          />
                          <text
                            textAnchor="middle"
                            dominantBaseline="central"
                            fontSize={18}
                            fontWeight={800}
                            fill="#f6efe0"
                          >
                            {countdown}
                          </text>
                        </g>
                      )}
                    </g>
                  </BoardToken>
                );
              })}
            </g>

            {/* Crisp floating CAPTURE / HOME destination pill badges above tokens */}
            {canMove && view.legalMoves.length > 0 && (
              <g
                className="ludo-destination-badges"
                pointerEvents="none"
                aria-hidden="true"
              >
                {view.legalMoves.map((move) => {
                  if (move.captureCount <= 0 && !move.reachesHome) return null;
                  const dest = spaceCoords(move.toSpace);
                  const isCapture = move.captureCount > 0;
                  const label = isCapture ? "CAPTURE" : "HOME";
                  const pillW = isCapture ? 114 : 88;
                  const pillH = 30;
                  const minX = BOARD_MARGIN + pillW / 2 + 8;
                  const maxX =
                    BOARD_VIEWBOX_SIZE - BOARD_MARGIN - pillW / 2 - 8;
                  const clampedX = Math.max(minX, Math.min(maxX, dest.x));
                  const placeBelow = dest.y < BOARD_MARGIN + 2.2 * CELL_SIZE;
                  const badgeY = dest.y + (placeBelow ? 54 : -54);

                  return (
                    <g
                      key={`badge-${move.tokenId}`}
                      transform={`translate(${clampedX} ${badgeY})`}
                      filter="url(#ludo-badge-shadow)"
                    >
                      <rect
                        x={-pillW / 2}
                        y={-pillH / 2}
                        width={pillW}
                        height={pillH}
                        rx={pillH / 2}
                        fill={isCapture ? "#7d1b1d" : "#164632"}
                        stroke={isCapture ? "#fca5a5" : "#e8c980"}
                        strokeWidth={2.4}
                      />
                      <text
                        y={0.5}
                        textAnchor="middle"
                        dominantBaseline="central"
                        fontSize={16.5}
                        fontWeight={800}
                        letterSpacing="0.08em"
                        fill="#fff8eb"
                      >
                        {label}
                      </text>
                    </g>
                  );
                })}
              </g>
            )}

            {/* Non-blocking on-board event callouts */}
            <g className="ludo-callouts-layer">
              {callouts.map((callout) => (
                <BoardCallout
                  key={callout.key}
                  x={callout.x}
                  y={callout.y}
                  tone={callout.tone}
                  lift={68}
                  delayMs={120}
                  durationMs={1900}
                >
                  {callout.text}
                </BoardCallout>
              ))}
            </g>
          </>
        )}
      </BoardViewport>
    </div>
  );
}
