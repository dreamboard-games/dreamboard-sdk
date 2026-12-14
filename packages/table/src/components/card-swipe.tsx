import {
  useRef,
  useState,
  type DragEvent,
  type MouseEvent,
  type PointerEvent,
  type ReactNode,
} from "react";
import { createPortal } from "react-dom";

export type CardSwipeDirection = "up" | "down";

export interface CardSwipeGhostState {
  readonly left: number;
  readonly top: number;
  readonly width: number;
  readonly ready: boolean;
}

export interface UseCardSwipeOptions {
  /** Swipe direction that commits the action; omit when this card only taps. */
  readonly direction?: CardSwipeDirection;
  /** Vertical drag distance in px required to arm release (default 36). */
  readonly threshold?: number;
  /** Pointer travel in px before a press counts as a drag rather than a tap (default 9). */
  readonly dragStartDistance?: number;
  readonly disabled?: boolean;
  onCommit?(): void;
  onTap?(): void;
}

export interface CardSwipeResult {
  readonly ghost: CardSwipeGhostState | null;
  readonly dragging: boolean;
  readonly props: {
    readonly "data-swipe": CardSwipeDirection | undefined;
    readonly "data-dragging": true | undefined;
    onDragStart(event: DragEvent<HTMLElement>): void;
    onPointerDown(event: PointerEvent<HTMLElement>): void;
    onPointerMove(event: PointerEvent<HTMLElement>): void;
    onPointerUp(event: PointerEvent<HTMLElement>): void;
    onPointerCancel(): void;
    onLostPointerCapture(): void;
    onClick(event: MouseEvent<HTMLElement>): void;
  };
}

/**
 * Target-free directional swipe gesture for cards. Unlike DropArea-backed drags,
 * direction alone arms commit so cards can stage into local multi-card trays,
 * open review trays, or play directly on portrait screens while clean taps inspect.
 */
export function useCardSwipe({
  direction,
  threshold = 36,
  dragStartDistance = 9,
  disabled = false,
  onCommit,
  onTap,
}: UseCardSwipeOptions): CardSwipeResult {
  const activeDirection = disabled ? undefined : direction;
  const originRef = useRef<{
    id: number;
    x: number;
    y: number;
    box: DOMRect;
    swipe: CardSwipeDirection | undefined;
  } | null>(null);
  const movedRef = useRef(false);
  const [ghost, setGhost] = useState<CardSwipeGhostState | null>(null);

  const track = (event: PointerEvent<HTMLElement>, release: boolean) => {
    const origin = originRef.current;
    if (!origin || origin.id !== event.pointerId) return;
    const dx = event.clientX - origin.x;
    const dy = event.clientY - origin.y;
    if (Math.hypot(dx, dy) > dragStartDistance) movedRef.current = true;
    const distance = activeDirection === "up" ? -dy : dy;
    const ready =
      Boolean(activeDirection) &&
      distance >= threshold &&
      distance > Math.abs(dx);
    if (release) {
      originRef.current = null;
      setGhost(null);
      if (ready && activeDirection && activeDirection === origin.swipe) {
        onCommit?.();
      }
    } else if (movedRef.current && activeDirection) {
      const { left, top, width } = origin.box;
      setGhost({ left: left + dx, top: top + dy, width, ready });
    }
  };

  return {
    ghost,
    dragging: ghost !== null,
    props: {
      "data-swipe": activeDirection,
      "data-dragging": ghost ? true : undefined,
      onDragStart(event) {
        event.preventDefault();
      },
      onPointerDown(event) {
        if (!event.isPrimary || event.button !== 0) return;
        movedRef.current = false;
        event.currentTarget.setPointerCapture?.(event.pointerId);
        originRef.current = {
          id: event.pointerId,
          x: event.clientX,
          y: event.clientY,
          box: event.currentTarget.getBoundingClientRect(),
          swipe: activeDirection,
        };
      },
      onPointerMove(event) {
        track(event, false);
      },
      onPointerUp(event) {
        track(event, true);
      },
      onPointerCancel() {
        originRef.current = null;
        setGhost(null);
      },
      onLostPointerCapture() {
        originRef.current = null;
        setGhost(null);
      },
      onClick(event) {
        if (event.detail && movedRef.current) return;
        onTap?.();
      },
    },
  };
}

/** Portaled floating card copy shown while a directional card swipe is active. */
export function CardSwipeGhost({
  ghost,
  label,
  className,
  children,
}: {
  readonly ghost: CardSwipeGhostState | null;
  readonly label?: string;
  readonly className?: string;
  readonly children: ReactNode;
}) {
  if (!ghost || typeof document === "undefined") return null;
  return createPortal(
    <div
      className={
        className ? `db-card-swipe-ghost ${className}` : "db-card-swipe-ghost"
      }
      aria-hidden="true"
      data-ready={ghost.ready || undefined}
      style={{ left: ghost.left, top: ghost.top, width: ghost.width }}
    >
      {children}
      {label ? <strong className="db-card-swipe-label">{label}</strong> : null}
    </div>,
    document.body,
  );
}
