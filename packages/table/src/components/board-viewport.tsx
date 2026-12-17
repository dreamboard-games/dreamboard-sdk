import {
  useCallback,
  useRef,
  useState,
  type PointerEvent,
  type ReactNode,
} from "react";

export interface BoardViewportState {
  readonly x: number;
  readonly y: number;
  readonly scale: number;
}

export interface BoardViewportRenderHelpers {
  readonly viewport: BoardViewportState;
  readonly isClickSuppressed: () => boolean;
  readonly guardClick: <A extends unknown[]>(
    fn: (...args: A) => void,
  ) => (...args: A) => void;
}

export interface BoardViewportProps {
  /** The SVG board's viewBox width. */
  readonly width: number;
  /** The SVG board's viewBox height. */
  readonly height: number;
  /** Minimum zoom scale. Defaults to `1`. */
  readonly minZoom?: number;
  /** Maximum zoom scale. Defaults to `2.6`. */
  readonly maxZoom?: number;
  /** Enable mouse pan/zoom on desktop pointers. Defaults to `false` (touch-only). */
  readonly desktopZoom?: boolean;
  /** Render floating zoom controls (`-`, `%`, `+`) on touch/narrow viewports. Defaults to `true`. */
  readonly showControls?: boolean;
  /** Accessible label for the board SVG. */
  readonly ariaLabel?: string;
  /** Optional click handler for empty board background (guarded against post-pinch/pan taps). */
  readonly onBackgroundClick?: () => void;
  readonly className?: string;
  readonly svgClassName?: string;
  readonly children:
    ReactNode | ((helpers: BoardViewportRenderHelpers) => ReactNode);
}

const DRAG_THRESHOLD_PX = 6;
const POST_GESTURE_CLICK_GUARD_MS = 380;

/** Clamps a pan/zoom state so the viewport never reveals past the board bounds. */
export function clampBoardViewport(
  x: number,
  y: number,
  scale: number,
  width: number,
  height: number,
  minZoom = 1,
  maxZoom = 2.6,
): BoardViewportState {
  const clampedScale = Math.min(maxZoom, Math.max(minZoom, scale));
  if (clampedScale <= 1.001) return { x: 0, y: 0, scale: 1 };
  const minX = width - width * clampedScale;
  const minY = height - height * clampedScale;
  return {
    x: Math.min(0, Math.max(minX, x)),
    y: Math.min(0, Math.max(minY, y)),
    scale: clampedScale,
  };
}

/**
 * Interactive SVG board wrapper with mobile 2-finger pinch-to-zoom, 1-finger pan
 * when zoomed, zero accidental desktop zoom by default, and post-gesture click suppression.
 */
export function BoardViewport({
  width,
  height,
  minZoom = 1,
  maxZoom = 2.6,
  desktopZoom = false,
  showControls = true,
  ariaLabel = "Game board",
  onBackgroundClick,
  className = "",
  svgClassName = "",
  children,
}: BoardViewportProps) {
  const svgRef = useRef<SVGSVGElement>(null);
  const [viewport, setViewport] = useState<BoardViewportState>({
    x: 0,
    y: 0,
    scale: 1,
  });
  const [panning, setPanning] = useState(false);

  const pointersRef = useRef<Map<number, { x: number; y: number }>>(new Map());
  const gestureRef = useRef({
    active: false,
    moved: false,
    wasPinching: false,
    startClientX: 0,
    startClientY: 0,
    startX: 0,
    startY: 0,
    pinchDist: null as number | null,
    pinchScale: 1,
    pinchMidSvgX: 0,
    pinchMidSvgY: 0,
    pinchStartX: 0,
    pinchStartY: 0,
  });
  const suppressClickUntilRef = useRef(0);

  const clientToSvg = useCallback(
    (clientX: number, clientY: number) => {
      const svg = svgRef.current;
      if (!svg) return { x: width / 2, y: height / 2 };
      const rect = svg.getBoundingClientRect();
      return {
        x: ((clientX - rect.left) / Math.max(1, rect.width)) * width,
        y: ((clientY - rect.top) / Math.max(1, rect.height)) * height,
      };
    },
    [width, height],
  );

  const zoomAt = useCallback(
    (nextScale: number, anchorX: number, anchorY: number) => {
      setViewport((prev) => {
        const clampedScale = Math.min(maxZoom, Math.max(minZoom, nextScale));
        const ratio = clampedScale / prev.scale;
        const nx = anchorX - (anchorX - prev.x) * ratio;
        const ny = anchorY - (anchorY - prev.y) * ratio;
        return clampBoardViewport(
          nx,
          ny,
          clampedScale,
          width,
          height,
          minZoom,
          maxZoom,
        );
      });
    },
    [width, height, minZoom, maxZoom],
  );

  const shouldIgnorePointer = (event: PointerEvent<SVGSVGElement>) => {
    if (event.pointerType === "mouse") {
      return !desktopZoom || event.button !== 0;
    }
    return false;
  };

  const handlePointerDown = (event: PointerEvent<SVGSVGElement>) => {
    if (shouldIgnorePointer(event)) return;
    pointersRef.current.set(event.pointerId, {
      x: event.clientX,
      y: event.clientY,
    });

    if (pointersRef.current.size >= 2) {
      const [a, b] = Array.from(pointersRef.current.values()) as [
        { x: number; y: number },
        { x: number; y: number },
      ];
      const dist = Math.hypot(b.x - a.x, b.y - a.y);
      const mid = clientToSvg((a.x + b.x) / 2, (a.y + b.y) / 2);
      gestureRef.current = {
        ...gestureRef.current,
        active: true,
        moved: true,
        wasPinching: true,
        pinchDist: Math.max(10, dist),
        pinchScale: viewport.scale,
        pinchMidSvgX: mid.x,
        pinchMidSvgY: mid.y,
        pinchStartX: viewport.x,
        pinchStartY: viewport.y,
      };
      setPanning(true);
      return;
    }

    if (pointersRef.current.size === 1) {
      gestureRef.current = {
        ...gestureRef.current,
        active: true,
        moved: false,
        wasPinching: false,
        startClientX: event.clientX,
        startClientY: event.clientY,
        startX: viewport.x,
        startY: viewport.y,
        pinchDist: null,
      };
    }
  };

  const handlePointerMove = (event: PointerEvent<SVGSVGElement>) => {
    if (event.pointerType === "mouse" && !desktopZoom) return;
    if (!pointersRef.current.has(event.pointerId)) return;
    pointersRef.current.set(event.pointerId, {
      x: event.clientX,
      y: event.clientY,
    });
    const state = gestureRef.current;
    if (!state.active) return;

    if (
      pointersRef.current.size >= 2 &&
      state.pinchDist &&
      state.pinchDist > 0
    ) {
      const [a, b] = Array.from(pointersRef.current.values()) as [
        { x: number; y: number },
        { x: number; y: number },
      ];
      const dist = Math.hypot(b.x - a.x, b.y - a.y);
      const mid = clientToSvg((a.x + b.x) / 2, (a.y + b.y) / 2);
      const nextScale = Math.min(
        maxZoom,
        Math.max(minZoom, state.pinchScale * (dist / state.pinchDist)),
      );
      const ratio = nextScale / state.pinchScale;
      const nx = mid.x - (state.pinchMidSvgX - state.pinchStartX) * ratio;
      const ny = mid.y - (state.pinchMidSvgY - state.pinchStartY) * ratio;
      setViewport(
        clampBoardViewport(nx, ny, nextScale, width, height, minZoom, maxZoom),
      );
      return;
    }

    // Never jump into 1-finger pan when dropping from a 2-finger pinch until all fingers lift.
    if (state.wasPinching) return;

    if (pointersRef.current.size === 1) {
      const dxPx = event.clientX - state.startClientX;
      const dyPx = event.clientY - state.startClientY;
      if (!state.moved && Math.hypot(dxPx, dyPx) < DRAG_THRESHOLD_PX) return;
      if (viewport.scale <= 1.001) return;

      state.moved = true;
      setPanning(true);
      const svg = svgRef.current;
      const rect = svg?.getBoundingClientRect();
      const scaleX = rect ? width / Math.max(1, rect.width) : 1;
      const scaleY = rect ? height / Math.max(1, rect.height) : 1;
      setViewport(
        clampBoardViewport(
          state.startX + dxPx * scaleX,
          state.startY + dyPx * scaleY,
          viewport.scale,
          width,
          height,
          minZoom,
          maxZoom,
        ),
      );
    }
  };

  const endPointer = (event: PointerEvent<SVGSVGElement>) => {
    if (event.pointerType === "mouse" && !desktopZoom) return;
    pointersRef.current.delete(event.pointerId);
    if (gestureRef.current.moved || gestureRef.current.wasPinching) {
      suppressClickUntilRef.current =
        performance.now() + POST_GESTURE_CLICK_GUARD_MS;
    }
    if (pointersRef.current.size === 0) {
      gestureRef.current.active = false;
      gestureRef.current.moved = false;
      gestureRef.current.wasPinching = false;
      gestureRef.current.pinchDist = null;
      setPanning(false);
    }
  };

  const isClickSuppressed = useCallback(
    () => performance.now() < suppressClickUntilRef.current,
    [],
  );

  const guardClick = useCallback(
    <A extends unknown[]>(fn: (...args: A) => void) =>
      (...args: A) => {
        if (performance.now() < suppressClickUntilRef.current) return;
        fn(...args);
      },
    [],
  );

  const content =
    typeof children === "function"
      ? children({ viewport, isClickSuppressed, guardClick })
      : children;

  return (
    <div
      className={`db-board-viewport ${className}`.trim()}
      data-zoomed={viewport.scale > 1.01 || undefined}
      data-panning={panning || undefined}
      data-desktop-zoom={desktopZoom || undefined}
    >
      <svg
        ref={svgRef}
        viewBox={`0 0 ${width} ${height}`}
        className={`db-board-viewport-svg ${svgClassName}`.trim()}
        role="img"
        aria-label={ariaLabel}
        onClick={(event) => {
          if (isClickSuppressed()) return;
          if (event.target === event.currentTarget) {
            onBackgroundClick?.();
          }
        }}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={endPointer}
        onPointerCancel={endPointer}
        onPointerLeave={endPointer}
      >
        <g
          className="db-board-viewport-stage"
          transform={`translate(${viewport.x}, ${viewport.y}) scale(${viewport.scale})`}
          style={{
            transition: panning
              ? "none"
              : "transform 160ms cubic-bezier(0.22, 1, 0.36, 1)",
          }}
        >
          {content}
        </g>
      </svg>

      {showControls && (
        <div
          className="db-board-viewport-controls"
          aria-label="Board zoom controls"
        >
          <button
            type="button"
            onClick={() => zoomAt(viewport.scale / 1.3, width / 2, height / 2)}
            disabled={viewport.scale <= minZoom + 0.01}
            aria-label="Zoom out"
          >
            −
          </button>
          {viewport.scale > 1.02 && (
            <button
              type="button"
              className="db-board-viewport-reset"
              onClick={() => setViewport({ x: 0, y: 0, scale: 1 })}
              aria-label="Reset zoom"
            >
              {Math.round(viewport.scale * 100)}%
            </button>
          )}
          <button
            type="button"
            onClick={() => zoomAt(viewport.scale * 1.3, width / 2, height / 2)}
            disabled={viewport.scale >= maxZoom - 0.01}
            aria-label="Zoom in"
          >
            +
          </button>
        </div>
      )}
    </div>
  );
}
