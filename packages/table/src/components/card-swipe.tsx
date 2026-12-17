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
  type RefCallback,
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
  /** Released below commit threshold and springing smoothly back to its slot. */
  readonly returning?: boolean;
  /** Internal ref hook for 120fps GPU transform updates without per-move React re-renders. */
  readonly ghostRef?: RefCallback<HTMLDivElement>;
}

export interface UseCardSwipeOptions {
  /** Swipe direction that commits the action; omit when this card only taps. */
  readonly direction?: CardSwipeDirection;
  /** Vertical drag distance in px required to arm release (default 36). */
  readonly threshold?: number;
  /** Pointer travel in px before a press counts as a drag rather than a tap (default 9). */
  readonly dragStartDistance?: number;
  /** Minimum release velocity in px/ms to commit a short directional flick (default 0.45). */
  readonly flickVelocity?: number;
  /** Minimum directional travel in px before a flick can commit (default 18). */
  readonly flickMinDistance?: number;
  /**
   * Native scroll axis to preserve while pressing a swipeable card.
   * Defaults to `"none"` so fixed hands and trays lock out iOS Safari pull-to-refresh
   * and diagonal pan cancellation; pass `"x"` inside horizontally scrolling strips.
   */
  readonly scrollAxis?: "none" | "x";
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
    readonly "data-swipe-scroll": "x" | undefined;
    readonly "data-dragging": true | undefined;
    readonly "data-settling": true | undefined;
    readonly "data-returning": true | undefined;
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

interface SwipeOrigin {
  id: number;
  x: number;
  y: number;
  lastX: number;
  lastY: number;
  lastTime: number;
  lastMoveTime: number;
  vx: number;
  vy: number;
  pointerType: string;
  box: DOMRect;
  swipe: CardSwipeDirection | undefined;
  wasReady: boolean;
  mountedGhost: boolean;
}

const MAX_TILT_DEG = 6.5;
const RETURN_MS = 220;
const FLICK_RECENCY_MS = 120;
const CONE_RATIO = 0.55;

function clamp(value: number, min: number, max: number) {
  return Math.max(min, Math.min(max, value));
}

function prefersReducedMotion(): boolean {
  return (
    typeof window !== "undefined" &&
    typeof window.matchMedia === "function" &&
    window.matchMedia("(prefers-reduced-motion: reduce)").matches
  );
}

function touchLiftOffset(
  pointerType: string,
  direction: CardSwipeDirection | undefined,
  travel: number,
): number {
  if (pointerType !== "touch" || !direction) return 0;
  const progress = Math.min(1, travel / 28);
  return (direction === "up" ? -20 : -8) * progress;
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
  flickVelocity = 0.45,
  flickMinDistance = 18,
  scrollAxis = "none",
  disabled = false,
  onCommit,
  onTap,
}: UseCardSwipeOptions): CardSwipeResult {
  const game = useOptionalGame();
  const activeDirection = disabled ? undefined : direction;
  const originRef = useRef<SwipeOrigin | null>(null);
  const movedRef = useRef(false);
  const ghostElRef = useRef<HTMLDivElement | null>(null);
  const ghostTransformRef = useRef<string>(
    "translate3d(0px, 0px, 0px) scale(1.04)",
  );
  const returnTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const returnFrameRef = useRef<number | null>(null);
  const touchLockCleanupRef = useRef<(() => void) | null>(null);
  const [ghost, setGhost] = useState<CardSwipeGhostState | null>(null);
  const [pending, setPending] = useState<PendingSwipe | null>(null);

  const clearTouchLock = useCallback(() => {
    touchLockCleanupRef.current?.();
    touchLockCleanupRef.current = null;
  }, []);

  const clearReturnTimers = useCallback(() => {
    if (returnTimerRef.current !== null) {
      clearTimeout(returnTimerRef.current);
      returnTimerRef.current = null;
    }
    if (returnFrameRef.current !== null) {
      cancelAnimationFrame(returnFrameRef.current);
      returnFrameRef.current = null;
    }
  }, []);

  useEffect(
    () => () => {
      clearTouchLock();
      clearReturnTimers();
    },
    [clearTouchLock, clearReturnTimers],
  );

  const ghostRef = useCallback<RefCallback<HTMLDivElement>>((node) => {
    ghostElRef.current = node;
    if (node && originRef.current?.mountedGhost) {
      node.style.transform = ghostTransformRef.current;
    }
  }, []);

  const installTouchLock = useCallback(() => {
    clearTouchLock();
    if (typeof window === "undefined" || scrollAxis === "x") return;
    const preventScroll = (event: TouchEvent) => {
      if (originRef.current && event.cancelable) {
        event.preventDefault();
      }
    };
    window.addEventListener("touchmove", preventScroll, { passive: false });
    touchLockCleanupRef.current = () => {
      window.removeEventListener("touchmove", preventScroll);
    };
  }, [clearTouchLock, scrollAxis]);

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
    clearTouchLock();
    if (!originRef.current) return;
    clearReturnTimers();
    originRef.current = null;
    setGhost(null);
  };

  const track = (event: PointerEvent<HTMLElement>, release: boolean) => {
    const origin = originRef.current;
    if (!origin || origin.id !== event.pointerId) return;
    const now = event.timeStamp || performance.now();
    const dt = now - origin.lastTime;
    const stepX = event.clientX - origin.lastX;
    const stepY = event.clientY - origin.lastY;
    const stepDist = Math.hypot(stepX, stepY);
    // Require a meaningful time delta so coalesced or sub-millisecond events
    // cannot produce artificial flick velocities.
    if (dt >= 8) {
      if (dt > FLICK_RECENCY_MS && stepDist <= 0.5) {
        origin.vx = 0;
        origin.vy = 0;
      } else {
        const instVx = stepX / dt;
        const instVy = stepY / dt;
        origin.vx = origin.vx * 0.45 + instVx * 0.55;
        origin.vy = origin.vy * 0.45 + instVy * 0.55;
      }
      origin.lastX = event.clientX;
      origin.lastY = event.clientY;
      origin.lastTime = now;
    }
    if (stepDist > 0.5) {
      origin.lastMoveTime = now;
    }
    const dx = event.clientX - origin.x;
    const dy = event.clientY - origin.y;
    const travel = Math.hypot(dx, dy);
    if (travel > dragStartDistance) movedRef.current = true;
    const distance = activeDirection === "up" ? -dy : dy;
    const inCone = distance > Math.abs(dx) * CONE_RATIO;
    const ready = Boolean(activeDirection) && distance >= threshold && inCone;
    const liftY = touchLiftOffset(origin.pointerType, activeDirection, travel);

    if (release) {
      clearTouchLock();
      originRef.current = null;
      const recentMove = now - origin.lastMoveTime <= FLICK_RECENCY_MS;
      const dirVelocity = activeDirection === "up" ? -origin.vy : origin.vy;
      const flicked =
        recentMove &&
        Boolean(activeDirection) &&
        distance >= flickMinDistance &&
        dirVelocity >= flickVelocity &&
        inCone;
      if (
        (ready || flicked) &&
        activeDirection &&
        activeDirection === origin.swipe
      ) {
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
          if (ghostElRef.current) {
            ghostElRef.current.style.transform = "";
          }
          setGhost({
            left: left + dx,
            top: top + dy + liftY,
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
        setGhost(null);
        setPending(null);
        return;
      }

      // Smoothly spring the card back to its slot when released short of commit.
      if (origin.mountedGhost && !prefersReducedMotion()) {
        const { left, top, width } = origin.box;
        setGhost({
          left,
          top,
          width,
          ready: false,
          returning: true,
          ghostRef,
        });
        setPending(null);
        clearReturnTimers();
        returnFrameRef.current = requestAnimationFrame(() => {
          returnFrameRef.current = null;
          if (ghostElRef.current) {
            ghostElRef.current.style.transform =
              "translate3d(0px, 0px, 0px) rotate(0deg) scale(1)";
          }
        });
        returnTimerRef.current = setTimeout(() => {
          returnTimerRef.current = null;
          setGhost((current) => (current?.returning ? null : current));
        }, RETURN_MS);
        return;
      }

      setGhost(null);
      setPending(null);
    } else if (movedRef.current && activeDirection) {
      const tilt = prefersReducedMotion()
        ? 0
        : clamp(origin.vx * 7, -MAX_TILT_DEG, MAX_TILT_DEG);
      const scale = ready ? 1.07 : 1.04;
      const nextTransform = `translate3d(${dx}px, ${dy + liftY}px, 0px) rotate(${tilt.toFixed(2)}deg) scale(${scale})`;
      ghostTransformRef.current = nextTransform;
      if (ghostElRef.current) {
        ghostElRef.current.style.transform = nextTransform;
      }
      const readyChanged = ready !== origin.wasReady;
      if (readyChanged) {
        origin.wasReady = ready;
        game?.feedback.play(undefined, "tick");
      }
      if (!origin.mountedGhost || readyChanged) {
        origin.mountedGhost = true;
        const { left, top, width } = origin.box;
        setGhost({ left, top, width, ready, ghostRef });
      }
    }
  };

  return {
    ghost: activeGhost,
    dragging: activeGhost !== null && !activeGhost.returning,
    settling: Boolean(activeGhost?.settling),
    props: {
      "data-swipe": activeDirection,
      "data-swipe-scroll":
        activeDirection && scrollAxis === "x" ? "x" : undefined,
      "data-dragging": activeGhost && !activeGhost.returning ? true : undefined,
      "data-settling": activeGhost?.settling ? true : undefined,
      "data-returning": activeGhost?.returning ? true : undefined,
      onDragStart(event) {
        event.preventDefault();
      },
      onPointerDown(event) {
        if (activeGhost?.settling) return;
        if (!event.isPrimary || event.button !== 0) return;
        clearReturnTimers();
        if (ghost?.returning) setGhost(null);
        movedRef.current = false;
        event.currentTarget.setPointerCapture?.(event.pointerId);
        const now = event.timeStamp || performance.now();
        originRef.current = {
          id: event.pointerId,
          x: event.clientX,
          y: event.clientY,
          lastX: event.clientX,
          lastY: event.clientY,
          lastTime: now,
          lastMoveTime: now,
          vx: 0,
          vy: 0,
          pointerType: event.pointerType,
          box: event.currentTarget.getBoundingClientRect(),
          swipe: activeDirection,
          wasReady: false,
          mountedGhost: false,
        };
        if (activeDirection) installTouchLock();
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
      ref={ghost.ghostRef}
      className={
        className ? `db-card-swipe-ghost ${className}` : "db-card-swipe-ghost"
      }
      aria-hidden="true"
      data-ready={ghost.ready || undefined}
      data-settling={ghost.settling || undefined}
      data-returning={ghost.returning || undefined}
      style={{ left: ghost.left, top: ghost.top, width: ghost.width }}
    >
      <div className="db-card-swipe-face" data-drag-card={cardId}>
        {children}
      </div>
      {label && !ghost.settling && !ghost.returning ? (
        <strong className="db-card-swipe-label">{label}</strong>
      ) : null}
    </div>,
    document.body,
  );
}
