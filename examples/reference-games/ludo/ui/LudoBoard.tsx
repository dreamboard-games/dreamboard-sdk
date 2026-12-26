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
      <path d="M-16,-12 L6,0 L-16,12 L-10,0 Z" fill={color} opacity={0.78} />
    </g>
  );
}

function SafeStarMark({ x, y }: { readonly x: number; readonly y: number }) {
  return (
    <g transform={`translate(${x} ${y})`} aria-hidden="true">
      <circle
        cx={0}
        cy={0}
        r={26}
        fill="none"
        stroke="#b89246"
        strokeWidth={2.4}
        opacity={0.55}
      />
      <polygon
        points="0,-20 5.5,-6.4 20,-5.8 8.4,3.4 12.4,17.8 0,9.4 -12.4,17.8 -8.4,3.4 -20,-5.8 -5.5,-6.4"
        fill="#c89a3c"
        opacity={0.72}
      />
    </g>
  );
}

export function LudoBoard({
  view,
  canMove,
  highlightedTokenId,
  onSelectToken,
  callouts,
  stepCountdown,
}: {
  readonly view: GameView;
  readonly canMove: boolean;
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
              <linearGradient
                id="ludo-wood-frame"
                x1="0%"
                y1="0%"
                x2="100%"
                y2="100%"
              >
                <stop offset="0%" stopColor="#5a3924" />
                <stop offset="50%" stopColor="#3e2415" />
                <stop offset="100%" stopColor="#2a170c" />
              </linearGradient>
              <linearGradient
                id="ludo-parchment"
                x1="0%"
                y1="0%"
                x2="100%"
                y2="100%"
              >
                <stop offset="0%" stopColor="#faf4e6" />
                <stop offset="100%" stopColor="#efe4cc" />
              </linearGradient>
              <radialGradient id="ludo-token-sheen" cx="35%" cy="28%" r="65%">
                <stop offset="0%" stopColor="#ffffff" stopOpacity="0.46" />
                <stop offset="55%" stopColor="#ffffff" stopOpacity="0.06" />
                <stop offset="100%" stopColor="#000000" stopOpacity="0.22" />
              </radialGradient>
              <filter
                id="ludo-token-shadow"
                x="-30%"
                y="-30%"
                width="160%"
                height="170%"
              >
                <feDropShadow
                  dx="0"
                  dy="6"
                  stdDeviation="5"
                  floodColor="#140c06"
                  floodOpacity="0.42"
                />
              </filter>
            </defs>

            {/* Outer beveled walnut board frame */}
            <rect
              x={0}
              y={0}
              width={BOARD_VIEWBOX_SIZE}
              height={BOARD_VIEWBOX_SIZE}
              rx={38}
              fill="url(#ludo-wood-frame)"
            />
            <rect
              x={14}
              y={14}
              width={BOARD_VIEWBOX_SIZE - 28}
              height={BOARD_VIEWBOX_SIZE - 28}
              rx={28}
              fill="none"
              stroke="#d4ae64"
              strokeWidth={3}
              opacity={0.62}
            />

            {/* Inner parchment board canvas */}
            <rect
              x={BOARD_MARGIN}
              y={BOARD_MARGIN}
              width={CELL_SIZE * 15}
              height={CELL_SIZE * 15}
              rx={16}
              fill="url(#ludo-parchment)"
              stroke="#8b6b43"
              strokeWidth={3}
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
                  ? startVisual.color
                  : cell.isStarSafe
                    ? "#f5e8c8"
                    : cell.index % 2 === 0
                      ? "#f9f3e4"
                      : "#f2e8d4";
                return (
                  <g key={cell.id} data-space-id={cell.id}>
                    <rect
                      x={origin.x}
                      y={origin.y}
                      width={CELL_SIZE}
                      height={CELL_SIZE}
                      fill={fill}
                      stroke="#cbb896"
                      strokeWidth={2.2}
                    />
                    {startVisual && (
                      <>
                        <rect
                          x={origin.x + 6}
                          y={origin.y + 6}
                          width={CELL_SIZE - 12}
                          height={CELL_SIZE - 12}
                          rx={10}
                          fill="none"
                          stroke={startVisual.ink}
                          strokeWidth={2.2}
                          opacity={0.42}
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
                      fill={visual.tint}
                      stroke="#cbb896"
                      strokeWidth={2.2}
                    />
                    <rect
                      x={origin.x + 8}
                      y={origin.y + 8}
                      width={CELL_SIZE - 16}
                      height={CELL_SIZE - 16}
                      rx={10}
                      fill={visual.color}
                      opacity={0.88}
                    />
                    <g
                      transform={`translate(${cell.x} ${cell.y})`}
                      opacity={0.28}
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

            {/* 4 home yards (6x6 corners) */}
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
                      rx={12}
                      fill={visual.color}
                      stroke={isActiveSeat ? "#f4cc64" : visual.deep}
                      strokeWidth={isActiveSeat ? 7 : 3}
                    />
                    {/* Recessed cream court */}
                    <rect
                      x={origin.x + 48}
                      y={origin.y + 48}
                      width={yardSize - 96}
                      height={yardSize - 96}
                      rx={26}
                      fill="#fbf6ea"
                      stroke={visual.deep}
                      strokeWidth={4}
                      opacity={0.98}
                    />
                    {/* Subtle watermark emblem in court center */}
                    <g
                      transform={`translate(${origin.x + yardSize / 2} ${origin.y + yardSize / 2})`}
                      opacity={0.14}
                    >
                      <SeatEmblemSvg
                        seat={seat}
                        size={110}
                        fill={visual.color}
                      />
                    </g>
                    {/* Seat label pill on outer rim */}
                    <g
                      transform={`translate(${origin.x + yardSize / 2} ${origin.y + (row === 0 ? 25 : yardSize - 24)})`}
                    >
                      <text
                        textAnchor="middle"
                        dominantBaseline="central"
                        fontSize={22}
                        fontWeight={800}
                        letterSpacing="0.08em"
                        fill={visual.ink}
                      >
                        {`${visual.name.toUpperCase()} · ${finishedCount}/4`}
                      </text>
                    </g>
                  </g>
                );
              })}

              {/* 16 yard slot medallions */}
              {YARD_SLOTS.map((slot) => {
                const visual = SEAT_VISUALS[slot.seat];
                return (
                  <g
                    key={slot.id}
                    data-space-id={slot.id}
                    transform={`translate(${slot.x} ${slot.y})`}
                  >
                    <circle
                      cx={0}
                      cy={0}
                      r={44}
                      fill={visual.tint}
                      stroke={visual.color}
                      strokeWidth={4.5}
                    />
                    <circle
                      cx={0}
                      cy={0}
                      r={32}
                      fill="#fffdf7"
                      stroke={visual.color}
                      strokeWidth={2}
                      opacity={0.75}
                    />
                  </g>
                );
              })}
            </g>

            {/* Center 3x3 finish pinwheel */}
            <g className="ludo-center-pinwheel">
              {/* Left triangle: Seat 0 (Red) */}
              <polygon
                points={`${centerX},${centerY} ${centerMidX},${centerMidY} ${centerX},${centerY + centerSize}`}
                fill={SEAT_VISUALS[0].color}
                stroke="#f5e6c4"
                strokeWidth={3}
                data-space-id="finish-0"
              />
              {/* Top triangle: Seat 1 (Blue) */}
              <polygon
                points={`${centerX},${centerY} ${centerX + centerSize},${centerY} ${centerMidX},${centerMidY}`}
                fill={SEAT_VISUALS[1].color}
                stroke="#f5e6c4"
                strokeWidth={3}
                data-space-id="finish-1"
              />
              {/* Right triangle: Seat 2 (Yellow) */}
              <polygon
                points={`${centerX + centerSize},${centerY} ${centerX + centerSize},${centerY + centerSize} ${centerMidX},${centerMidY}`}
                fill={SEAT_VISUALS[2].color}
                stroke="#f5e6c4"
                strokeWidth={3}
                data-space-id="finish-2"
              />
              {/* Bottom triangle: Seat 3 (Green) */}
              <polygon
                points={`${centerX},${centerY + centerSize} ${centerMidX},${centerMidY} ${centerX + centerSize},${centerY + centerSize}`}
                fill={SEAT_VISUALS[3].color}
                stroke="#f5e6c4"
                strokeWidth={3}
                data-space-id="finish-3"
              />
              {/* Subtle emblems inside each finish triangle */}
              {([0, 1, 2, 3] as const).map((seat) => {
                const pos = FINISH_CENTERS[seat];
                return (
                  <g
                    key={seat}
                    transform={`translate(${pos.x} ${pos.y})`}
                    opacity={0.34}
                  >
                    <SeatEmblemSvg
                      seat={seat}
                      size={28}
                      fill={SEAT_VISUALS[seat].ink}
                    />
                  </g>
                );
              })}
              {/* Center brass rosette */}
              <circle
                cx={centerMidX}
                cy={centerMidY}
                r={36}
                fill="#2e1b0f"
                stroke="#e8c468"
                strokeWidth={4.5}
              />
              <polygon
                points={`${centerMidX},${centerMidY - 19} ${centerMidX + 5.5},${centerMidY - 5.5} ${centerMidX + 19},${centerMidY - 5} ${centerMidX + 8},${centerMidY + 3.5} ${centerMidX + 12},${centerMidY + 17} ${centerMidX},${centerMidY + 9} ${centerMidX - 12},${centerMidY + 17} ${centerMidX - 8},${centerMidY + 3.5} ${centerMidX - 19},${centerMidY - 5} ${centerMidX - 5.5},${centerMidY - 5.5}`}
                fill="#f4cc64"
              />
              <rect
                x={centerX}
                y={centerY}
                width={centerSize}
                height={centerSize}
                fill="none"
                stroke="#4a2f1d"
                strokeWidth={4.5}
              />
            </g>

            {/* Destination preview rings when choosing a token */}
            {canMove && view.legalMoves.length > 0 && (
              <g className="ludo-destination-previews">
                {view.legalMoves.map((move) => {
                  const dest = spaceCoords(move.toSpace);
                  const isFocused = focusedTokenId === move.tokenId;
                  const ringColor =
                    move.captureCount > 0
                      ? "#e03e2d"
                      : move.reachesHome
                        ? "#f4c94b"
                        : "#e5b84b";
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
                        r={isFocused ? 40 : 34}
                        fill={ringColor}
                        fillOpacity={isFocused ? 0.28 : 0.14}
                        stroke={ringColor}
                        strokeWidth={isFocused ? 5.5 : 3.5}
                        strokeDasharray="10 6"
                      />
                      {move.captureCount > 0 && (
                        <text
                          y={-46}
                          textAnchor="middle"
                          fontSize={20}
                          fontWeight={900}
                          fill="#991b1b"
                          stroke="#fff8eb"
                          strokeWidth={4}
                          paintOrder="stroke"
                        >
                          CAPTURE
                        </text>
                      )}
                      {move.reachesHome && (
                        <text
                          y={-46}
                          textAnchor="middle"
                          fontSize={20}
                          fontWeight={900}
                          fill="#854d0e"
                          stroke="#fff8eb"
                          strokeWidth={4}
                          paintOrder="stroke"
                        >
                          HOME
                        </text>
                      )}
                    </g>
                  );
                })}
              </g>
            )}

            {/* Animated board tokens with spreadTokens stacking */}
            <g className="ludo-tokens-layer">
              {view.tokens.map((token) => {
                const visual = SEAT_VISUALS[token.seat];
                const base = spaceCoords(token.spaceId);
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
                const isFocused = focusedTokenId === token.id;
                const tokenScale = count > 1 ? 0.8 : 1;
                const countdown =
                  stepCountdown?.tokenId === token.id
                    ? stepCountdown.remaining
                    : null;

                return (
                  <BoardToken
                    key={token.id}
                    as="g"
                    x={base.x + dx}
                    y={base.y + dy}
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
                      {/* Pulsing halo for legal moves */}
                      {isLegal && (
                        <circle
                          cx={0}
                          cy={0}
                          r={44}
                          className="ludo-token-halo"
                          fill="none"
                          stroke={
                            legalMove.captureCount > 0 ? "#ef4444" : "#f6cc5e"
                          }
                          strokeWidth={6}
                        />
                      )}

                      {/* Generous invisible hit circle for easy tapping */}
                      {isLegal && (
                        <circle cx={0} cy={0} r={48} fill="transparent" />
                      )}

                      {/* Sculpted wooden/lacquer pawn disc */}
                      <g filter="url(#ludo-token-shadow)">
                        {/* Base rim */}
                        <circle cx={0} cy={4} r={33} fill={visual.deep} />
                        {/* Main pawn body */}
                        <circle
                          cx={0}
                          cy={0}
                          r={32}
                          fill={visual.color}
                          stroke="#fdf7eb"
                          strokeWidth={4}
                        />
                        {/* Specular sheen */}
                        <circle
                          cx={0}
                          cy={0}
                          r={30}
                          fill="url(#ludo-token-sheen)"
                        />
                        {/* Inner bezel ring */}
                        <circle
                          cx={0}
                          cy={0}
                          r={22}
                          fill="none"
                          stroke={visual.ink}
                          strokeWidth={1.8}
                          opacity={0.45}
                        />
                        {/* Geometric seat emblem for color-blind clarity */}
                        <SeatEmblemSvg
                          seat={token.seat}
                          size={26}
                          fill={visual.ink}
                          stroke={visual.deep}
                          strokeWidth={0.8}
                        />
                      </g>

                      {/* Remaining steps badge during hop animation */}
                      {countdown !== null && countdown > 0 && (
                        <g transform="translate(24 -28)" aria-hidden="true">
                          <circle
                            cx={0}
                            cy={0}
                            r={16}
                            fill="#182b24"
                            stroke="#f4cc64"
                            strokeWidth={2.5}
                          />
                          <text
                            textAnchor="middle"
                            dominantBaseline="central"
                            fontSize={18}
                            fontWeight={800}
                            fill="#fbf6ea"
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
