import {
  useCallback,
  useEffect,
  useRef,
  useState,
  useSyncExternalStore,
  type DragEvent,
  type MouseEvent,
  type PointerEvent,
  type ReactNode,
} from "react";
import { createPortal } from "react-dom";
import type { GameSource, SourceSnapshot } from "@dreamboard-games/sdk";
import { useOptionalGame } from "../runtime";

export type CardSwipeDirection = "up" | "down";

export interface CardSwipeGhostState {
  readonly left: number;
  readonly top: number;
  readonly width: number;
  readonly ready: boolean;
  /** Committed and waiting for the authoritative frame before flying to its destination. */
  readonly settling?: boolean;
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
  readonly settling: boolean;
  readonly props: {
    readonly "data-swipe": CardSwipeDirection | undefined;
    readonly "data-dragging": true | undefined;
    readonly "data-settling": true | undefined;
    onDragStart(event: DragEvent<HTMLElement>): void;
    onPointerDown(event: PointerEvent<HTMLElement>): void;
    onPointerMove(event: PointerEvent<HTMLElement>): void;
    onPointerUp(event: PointerEvent<HTMLElement>): void;
    onPointerCancel(): void;
    onLostPointerCapture(): void;
    onClick(event: MouseEvent<HTMLElement>): void;
  };
}

interface PendingSwipe {
  readonly requestId: string;
  readonly snapshot: SourceSnapshot | null;
  readonly source: GameSource;
}

/**
 * Target-free directional swipe gesture for cards. Unlike DropArea-backed drags,
 * direction alone arms commit so cards can stage into local multi-card trays,
 * open review trays, or play directly on portrait screens while clean taps inspect.
 * When `onCommit` submits a game request, the ghost stays at the release spot
 * until that request settles so `CardFlightLayer` can launch from there.
 */
export function useCardSwipe({
  direction,
  threshold = 36,
  dragStartDistance = 9,
  disabled = false,
  onCommit,
  onTap,
}: UseCardSwipeOptions): CardSwipeResult {
  const game = useOptionalGame();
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
  const [pending, setPending] = useState<PendingSwipe | null>(null);

  const subscribe = useCallback(
    (notify: () => void) => {
      if (!game || !pending) return () => {};
      const subscription = game.store.subscribe(notify);
      return () => subscription.unsubscribe();
    },
    [game, pending],
  );
  const liveModel = useSyncExternalStore(
    subscribe,
    () => (game && pending ? game.store.get() : null),
    () => null,
  );

  const stillSettling =
    pending !== null &&
    game !== null &&
    liveModel !== null &&
    liveModel.request?.clientActionId === pending.requestId &&
    liveModel.snapshot === pending.snapshot &&
    game.getOptions().source === pending.source;

  useEffect(() => {
    if (!pending || stillSettling) return;
    setPending(null);
    setGhost((current) => (current?.settling ? null : current));
  }, [pending, stillSettling]);

  const activeGhost =
    ghost && (!ghost.settling || stillSettling) ? ghost : null;

  const cancelActive = () => {
    if (!originRef.current) return;
    originRef.current = null;
    setGhost(null);
  };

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
      if (ready && activeDirection && activeDirection === origin.swipe) {
        const beforeRequest = game?.request ?? null;
        const beforeSnapshot = game?.snapshot ?? null;
        const beforeSource = game?.getOptions().source ?? null;
        onCommit?.();
        const afterRequest = game?.request ?? null;
        const afterSnapshot = game?.snapshot ?? null;
        if (
          game &&
          beforeSource &&
          afterRequest !== null &&
          afterRequest !== beforeRequest &&
          afterSnapshot === beforeSnapshot
        ) {
          const { left, top, width } = origin.box;
          setGhost({
            left: left + dx,
            top: top + dy,
            width,
            ready: false,
            settling: true,
          });
          setPending({
            requestId: afterRequest.clientActionId,
            snapshot: beforeSnapshot,
            source: beforeSource,
          });
          return;
        }
      }
      setGhost(null);
      setPending(null);
    } else if (movedRef.current && activeDirection) {
      const { left, top, width } = origin.box;
      setGhost({ left: left + dx, top: top + dy, width, ready });
    }
  };

  return {
    ghost: activeGhost,
    dragging: activeGhost !== null,
    settling: Boolean(activeGhost?.settling),
    props: {
      "data-swipe": activeDirection,
      "data-dragging": activeGhost ? true : undefined,
      "data-settling": activeGhost?.settling ? true : undefined,
      onDragStart(event) {
        event.preventDefault();
      },
      onPointerDown(event) {
        if (activeGhost?.settling) return;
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
      onPointerCancel: cancelActive,
      onLostPointerCapture: cancelActive,
      onClick(event) {
        if (activeGhost?.settling) return;
        if (event.detail && movedRef.current) return;
        onTap?.();
      },
    },
  };
}

/** Portaled floating card copy shown while a directional card swipe is active. */
export function CardSwipeGhost({
  ghost,
  cardId,
  label,
  className,
  children,
}: {
  readonly ghost: CardSwipeGhostState | null;
  /** Card ID handed off via `[data-drag-card]` so `CardFlightLayer` launches from the release spot. */
  readonly cardId?: string;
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
      data-settling={ghost.settling || undefined}
      style={{ left: ghost.left, top: ghost.top, width: ghost.width }}
    >
      <div className="db-card-swipe-face" data-drag-card={cardId}>
        {children}
      </div>
      {label && !ghost.settling ? (
        <strong className="db-card-swipe-label">{label}</strong>
      ) : null}
    </div>,
    document.body,
  );
}
