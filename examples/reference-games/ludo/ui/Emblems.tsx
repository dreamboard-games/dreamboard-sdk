import type { SeatIndex } from "./board-layout";

/**
 * Distinct geometric emblems paired with each seat color for color-blind clarity:
 * - Seat 0 (Red): Sun (circle + rays)
 * - Seat 1 (Blue): Diamond / Wave crest
 * - Seat 2 (Yellow): Five-point Star
 * - Seat 3 (Green): Botanical Leaf
 */
export function SeatEmblemSvg({
  seat,
  size = 24,
  fill = "currentColor",
  stroke = "none",
  strokeWidth = 0,
}: {
  readonly seat: SeatIndex;
  readonly size?: number;
  readonly fill?: string;
  readonly stroke?: string;
  readonly strokeWidth?: number;
}) {
  const s = size / 24;
  return (
    <g transform={`scale(${s})`} aria-hidden="true">
      {seat === 0 && (
        <g>
          <circle
            cx={0}
            cy={0}
            r={5.2}
            fill={fill}
            stroke={stroke}
            strokeWidth={strokeWidth}
          />
          {[0, 45, 90, 135, 180, 225, 270, 315].map((angle) => (
            <line
              key={angle}
              x1={0}
              y1={-7.4}
              x2={0}
              y2={-10.4}
              stroke={fill}
              strokeWidth={2.3}
              strokeLinecap="round"
              transform={`rotate(${angle})`}
            />
          ))}
        </g>
      )}
      {seat === 1 && (
        <polygon
          points="0,-10.5 9.2,0 0,10.5 -9.2,0"
          fill={fill}
          stroke={stroke}
          strokeWidth={strokeWidth}
          strokeLinejoin="round"
        />
      )}
      {seat === 2 && (
        <polygon
          points="0,-10.8 2.9,-3.4 10.6,-3.1 4.5,1.8 6.6,9.5 0,5 -6.6,9.5 -4.5,1.8 -10.6,-3.1 -2.9,-3.4"
          fill={fill}
          stroke={stroke}
          strokeWidth={strokeWidth}
          strokeLinejoin="round"
        />
      )}
      {seat === 3 && (
        <g>
          <path
            d="M0,-10.4 C6.8,-7.2 9.2,-1.2 6.8,5.2 C4.9,8.4 2.1,9.8 0,10.4 C-2.1,9.8 -4.9,8.4 -6.8,5.2 C-9.2,-1.2 -6.8,-7.2 0,-10.4 Z"
            fill={fill}
            stroke={stroke}
            strokeWidth={strokeWidth}
          />
          <line
            x1={0}
            y1={-5.8}
            x2={0}
            y2={7.5}
            stroke={stroke === "none" ? "#15492e" : stroke}
            strokeWidth={1.6}
            strokeLinecap="round"
          />
        </g>
      )}
    </g>
  );
}

export function SeatEmblemIcon({
  seat,
  size = 16,
  color = "currentColor",
  className = "",
}: {
  readonly seat: SeatIndex;
  readonly size?: number;
  readonly color?: string;
  readonly className?: string;
}) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="-13 -13 26 26"
      className={className}
      aria-hidden="true"
    >
      <SeatEmblemSvg seat={seat} size={22} fill={color} />
    </svg>
  );
}
