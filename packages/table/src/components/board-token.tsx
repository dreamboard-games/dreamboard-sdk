import { motion, useReducedMotion } from "motion/react";
import { useState, type CSSProperties, type ReactNode } from "react";

export type TokenMotion = "hop" | "arc" | "slide" | "snap";

interface BoardTokenBaseProps {
  /** Motion curve when the token moves. Defaults to `"hop"`. */
  motion?: TokenMotion;
  /** Peak vertical lift in px (or SVG units) for `"hop"` / `"arc"`. Defaults to `18` for hop, `42` for arc. */
  lift?: number;
  /** Movement duration in seconds. Defaults to `0.24` (hop/slide) or `0.38` (arc). */
  duration?: number;
  /** Optional seat/player color token (sets `--db-token-color`). */
  color?: string;
  /** Highlights the active/current-turn token with a subtle ring. */
  active?: boolean;
  className?: string;
  style?: CSSProperties;
  "aria-label"?: string;
  onClick?: () => void;
  children: ReactNode;
}

/** Coordinate-space mode: for SVG boards (`as="g"`) or absolute-positioned HTML boards (`as="div"`). */
export interface CoordinateBoardTokenProps extends BoardTokenBaseProps {
  as?: "g" | "div";
  x: number;
  y: number;
  layoutId?: never;
}

/** DOM FLIP mode: for SquareGrid, CSS Grid/Flexbox boards, and supply-to-board moves. */
export interface LayoutBoardTokenProps extends BoardTokenBaseProps {
  as?: "div";
  layoutId: string;
  x?: never;
  y?: never;
}

export type BoardTokenProps = CoordinateBoardTokenProps | LayoutBoardTokenProps;

function cleanZero(value: number): number {
  const rounded = Math.round(value * 100) / 100;
  return Object.is(rounded, -0) ? 0 : rounded;
}

/** Computes radial (dx, dy) offsets so multiple tokens sharing a space do not overlap. */
export function spreadTokens(
  index: number,
  count: number,
  radius = 14,
): { readonly dx: number; readonly dy: number } {
  if (count <= 1) return { dx: 0, dy: 0 };
  if (count === 2) {
    const offset = radius * 0.75;
    return { dx: cleanZero(index === 0 ? -offset : offset), dy: 0 };
  }
  const angle = -Math.PI / 2 + (2 * Math.PI * index) / count;
  return {
    dx: cleanZero(Math.cos(angle) * radius),
    dy: cleanZero(Math.sin(angle) * radius),
  };
}

function CoordinateBoardToken({
  as = "div",
  x,
  y,
  motion: mode = "hop",
  lift,
  duration,
  color,
  active,
  className = "",
  style,
  "aria-label": ariaLabel,
  onClick,
  children,
}: CoordinateBoardTokenProps) {
  const reduced = useReducedMotion();
  const [tracked, setTracked] = useState({ x, y, seq: 0 });
  if (tracked.x !== x || tracked.y !== y) {
    setTracked({ x, y, seq: tracked.seq + 1 });
  }

  const instant = Boolean(reduced) || mode === "snap";
  const effectiveDuration = duration ?? (mode === "arc" ? 0.38 : 0.24);
  const effectiveLift = lift ?? (mode === "arc" ? 42 : 18);
  const shouldHop =
    !instant && tracked.seq > 0 && (mode === "hop" || mode === "arc");

  const tokenStyle: CSSProperties = {
    ...(color ? ({ "--db-token-color": color } as CSSProperties) : {}),
    ...style,
  };
  const outerTransition = instant
    ? { duration: 0 }
    : { duration: effectiveDuration, ease: [0.22, 1, 0.36, 1] as const };
  const hopAnimate = shouldHop
    ? {
        y: [0, -effectiveLift, 0],
        scaleX: [1, 0.94, 1.08, 1],
        scaleY: [1, 1.08, 0.92, 1],
      }
    : { y: 0, scaleX: 1, scaleY: 1 };
  const hopTransition = shouldHop
    ? {
        duration: effectiveDuration,
        times: [0, 0.45, 0.85, 1],
        ease: "easeInOut" as const,
      }
    : { duration: 0 };

  if (as === "g") {
    return (
      <motion.g
        className={`db-board-token ${className}`.trim()}
        style={tokenStyle}
        data-token-mode="coordinate"
        data-token-motion={mode}
        data-active={active || undefined}
        aria-label={ariaLabel}
        onClick={onClick}
        initial={false}
        animate={{ x, y }}
        transition={outerTransition}
      >
        <motion.g
          key={tracked.seq}
          initial={false}
          animate={hopAnimate}
          transition={hopTransition}
        >
          {children}
        </motion.g>
      </motion.g>
    );
  }

  return (
    <motion.div
      className={`db-board-token ${className}`.trim()}
      style={{ position: "absolute", left: 0, top: 0, ...tokenStyle }}
      data-token-mode="coordinate"
      data-token-motion={mode}
      data-active={active || undefined}
      aria-label={ariaLabel}
      onClick={onClick}
      initial={false}
      animate={{ x, y }}
      transition={outerTransition}
    >
      <motion.div
        key={tracked.seq}
        className="db-board-token-inner"
        initial={false}
        animate={hopAnimate}
        transition={hopTransition}
      >
        {children}
      </motion.div>
    </motion.div>
  );
}

function LayoutBoardToken({
  layoutId,
  motion: mode = "hop",
  lift,
  duration,
  color,
  active,
  className = "",
  style,
  "aria-label": ariaLabel,
  onClick,
  children,
}: LayoutBoardTokenProps) {
  const reduced = useReducedMotion();
  const [hopSeq, setHopSeq] = useState(0);
  const instant = Boolean(reduced) || mode === "snap";
  const effectiveDuration = duration ?? (mode === "arc" ? 0.38 : 0.24);
  const effectiveLift = lift ?? (mode === "arc" ? 42 : 18);
  const shouldHop =
    !instant && hopSeq > 0 && (mode === "hop" || mode === "arc");

  const tokenStyle: CSSProperties = {
    ...(color ? ({ "--db-token-color": color } as CSSProperties) : {}),
    ...style,
  };

  return (
    <motion.div
      layout="position"
      layoutId={layoutId}
      className={`db-board-token ${className}`.trim()}
      style={tokenStyle}
      data-token-mode="layout"
      data-token-motion={mode}
      data-active={active || undefined}
      aria-label={ariaLabel}
      onClick={onClick}
      transition={
        instant
          ? { duration: 0 }
          : { type: "spring", stiffness: 420, damping: 32 }
      }
      onLayoutAnimationStart={() => {
        if (!instant && (mode === "hop" || mode === "arc")) {
          setHopSeq((prev) => prev + 1);
        }
      }}
    >
      <motion.div
        key={hopSeq}
        className="db-board-token-inner"
        initial={false}
        animate={
          shouldHop
            ? {
                y: [0, -effectiveLift, 0],
                scaleX: [1, 0.94, 1.08, 1],
                scaleY: [1, 1.08, 0.92, 1],
              }
            : { y: 0, scaleX: 1, scaleY: 1 }
        }
        transition={
          shouldHop
            ? {
                duration: effectiveDuration,
                times: [0, 0.45, 0.85, 1],
                ease: "easeInOut",
              }
            : { duration: 0 }
        }
      >
        {children}
      </motion.div>
    </motion.div>
  );
}

/** Lightweight animated token for coordinate boards (SVG/HTML) and DOM layoutId boards (SquareGrid/CSS Grid/supply-to-board). */
export function BoardToken(props: BoardTokenProps) {
  if ("layoutId" in props && props.layoutId !== undefined) {
    return <LayoutBoardToken {...props} />;
  }
  return <CoordinateBoardToken {...props} />;
}
