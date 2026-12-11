import { useReducedMotion } from "motion/react";
import {
  useLayoutEffect,
  useRef,
  useState,
  type CSSProperties,
  type ReactNode,
} from "react";

export interface BoardPoint {
  readonly x: number;
  readonly y: number;
}

export interface BoardRect extends BoardPoint {
  readonly width: number;
  readonly height: number;
}

export interface BoardCameraProps {
  /** The board's viewBox width in SVG units. */
  width: number;
  /** The board's viewBox height in SVG units. */
  height: number;
  /** The point to ease toward, such as the acting piece. `null` frames the whole board. */
  focus?: BoardPoint | null;
  /** Scale while focused. Defaults to `1.25`. */
  zoom?: number;
  /** The drawn area that must fill the view while zoomed. Defaults to the whole board. */
  bounds?: BoardRect;
  /** Moves the focus point on screen, such as `{ y: 30 }` to leave room above a piece. */
  offset?: Partial<BoardPoint>;
  /** Ease duration in ms. Defaults to `900`. */
  durationMs?: number;
  children: ReactNode;
}

function clamp(value: number, min: number, max: number) {
  return min > max ? (min + max) / 2 : Math.min(max, Math.max(min, value));
}

/** The translate and scale that centre `focus` without showing past `bounds`. */
export function boardCameraTransform({
  width,
  height,
  focus = null,
  zoom = 1.25,
  bounds = { x: 0, y: 0, width, height },
  offset = {},
}: Omit<BoardCameraProps, "children" | "durationMs">): {
  readonly x: number;
  readonly y: number;
  readonly scale: number;
} {
  if (!focus) return { x: 0, y: 0, scale: 1 };
  const x = clamp(
    width / 2 + (offset.x ?? 0) - focus.x * zoom,
    width - (bounds.x + bounds.width) * zoom,
    -bounds.x * zoom,
  );
  const y = clamp(
    height / 2 + (offset.y ?? 0) - focus.y * zoom,
    height - (bounds.y + bounds.height) * zoom,
    -bounds.y * zoom,
  );
  // Adding 0 turns -0 into 0 for stable styles.
  return { x: x + 0, y: y + 0, scale: zoom };
}

/**
 * An SVG group that eases the board toward a point, so the view follows the
 * action. Put it inside the board's `<svg>` and draw the board inside it.
 */
export function BoardCamera({
  durationMs = 900,
  children,
  ...framing
}: BoardCameraProps) {
  const reduced = useReducedMotion();
  const { x, y, scale } = boardCameraTransform(framing);
  const style: CSSProperties = {
    transform: `translate(${x}px, ${y}px) scale(${scale})`,
    transition: reduced
      ? undefined
      : `transform ${durationMs}ms cubic-bezier(0.33, 1, 0.68, 1)`,
  };
  return (
    <g
      className="db-board-camera"
      data-focused={scale !== 1 || undefined}
      style={style}
    >
      {children}
    </g>
  );
}

export type BoardCalloutTone = "neutral" | "good" | "bad" | "accent";

export interface BoardCalloutProps extends BoardPoint {
  /** Short text, such as "Spring Ramp!". */
  children: string;
  tone?: BoardCalloutTone;
  /** Height above the point, in SVG units. Defaults to `72`. */
  lift?: number;
  /** Waits this long so the move reads before the words. Defaults to `260`. */
  delayMs?: number;
  /** Time on screen after the delay. Defaults to `940`. */
  durationMs?: number;
}

/**
 * A label that pops up above a point on an SVG board, then rises and fades.
 * Give it a new `key` for each event so it plays again, and render it after
 * the pieces so it draws on top.
 */
export function BoardCallout({
  x,
  y,
  children,
  tone = "neutral",
  lift = 72,
  delayMs = 260,
  durationMs = 940,
}: BoardCalloutProps) {
  const text = useRef<SVGTextElement>(null);
  const [textWidth, setTextWidth] = useState(children.length * 9);
  useLayoutEffect(() => {
    const measured = text.current?.getComputedTextLength?.();
    if (measured) setTextWidth(measured);
  }, [children]);
  const width = textWidth + 32;
  return (
    <g
      className="db-board-callout-anchor"
      transform={`translate(${x} ${y - lift})`}
      pointerEvents="none"
    >
      <g
        className="db-board-callout"
        data-tone={tone}
        role="status"
        style={{
          animationDelay: `${delayMs}ms`,
          animationDuration: `${durationMs}ms`,
        }}
      >
        <rect x={-width / 2} y={-17} width={width} height={34} rx={17} />
        <text ref={text} y={6} textAnchor="middle">
          {children}
        </text>
      </g>
    </g>
  );
}
