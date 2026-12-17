import type { CoreInstance, FeatureContext } from "../model.js";
import type { PointerInput, PointerSurface } from "./pointer-session.js";

export interface ViewportTransform {
  readonly x: number;
  readonly y: number;
  readonly scale: number;
}
export interface ViewportSurface extends PointerSurface {
  getBoundingClientRect(): {
    readonly left: number;
    readonly top: number;
    readonly width?: number;
    readonly height: number;
  };
}
export interface ViewportPointerInput extends PointerInput {
  readonly currentTarget: PointerSurface &
    Partial<Pick<ViewportSurface, "getBoundingClientRect">>;
  readonly timeStamp?: number;
}
export interface WheelInput {
  readonly clientX: number;
  readonly clientY: number;
  readonly deltaY: number;
  readonly deltaMode: number;
  readonly currentTarget: ViewportSurface;
  preventDefault(): void;
}
export interface ViewportBounds {
  readonly x?: number;
  readonly y?: number;
  readonly width: number;
  readonly height: number;
  readonly viewportWidth?: number;
  readonly viewportHeight?: number;
}
export interface PanZoomOptions {
  readonly initial?: ViewportTransform;
  readonly minScale?: number;
  readonly maxScale?: number;
  /** Clamps pan offsets to keep content within the viewport as scale changes. */
  readonly bounds?: ViewportBounds;
  /** Resets a zoomed/panned viewport back to `initial` on quick double-tap. */
  readonly doubleTapReset?: boolean;
}

const DOUBLE_TAP_WINDOW_MS = 320;
const DOUBLE_TAP_MAX_MOVE_PX = 10;
const DOUBLE_TAP_MAX_DISTANCE_PX = 28;

function clampAxis(value: number, min: number, max: number): number {
  const result =
    min > max ? (min + max) / 2 : Math.min(max, Math.max(min, value));
  return result + 0;
}

/** Native pointer panning, two-finger pinch zoom, and wheel zoom around the cursor. No document listeners. */
export function panZoomFeature<G>(
  game: CoreInstance<G>,
  context: FeatureContext<G>,
  options: PanZoomOptions = {},
) {
  const minScale = options.minScale ?? 0.25;
  const maxScale = options.maxScale ?? 4;
  if (
    !Number.isFinite(minScale) ||
    !Number.isFinite(maxScale) ||
    minScale <= 0 ||
    maxScale < minScale
  ) {
    throw new Error(
      "Viewport scale limits must be positive, finite, and ordered.",
    );
  }
  const bounds = options.bounds;
  if (bounds) {
    const bx = bounds.x ?? 0;
    const by = bounds.y ?? 0;
    const vw = bounds.viewportWidth ?? bounds.width;
    const vh = bounds.viewportHeight ?? bounds.height;
    if (
      ![bx, by, bounds.width, bounds.height, vw, vh].every(Number.isFinite) ||
      bounds.width <= 0 ||
      bounds.height <= 0 ||
      vw <= 0 ||
      vh <= 0
    ) {
      throw new Error(
        "Viewport bounds must have finite coordinates and positive dimensions.",
      );
    }
  }
  const doubleTapReset = options.doubleTapReset ?? false;
  const initial = options.initial ?? { x: 0, y: 0, scale: 1 };
  let disposed = false;
  let source = game.getOptions().source;
  let seat = game.snapshot?.me;
  let transform = admit(initial);
  let branch = snapshot();

  const pointers = new Map<
    number,
    { surface: ViewportPointerInput["currentTarget"]; x: number; y: number }
  >();
  let panAnchor:
    | {
        pointerId: number;
        originX: number;
        originY: number;
        transform: ViewportTransform;
        maxMove: number;
      }
    | undefined;
  let pinchAnchor:
    | {
        midX: number;
        midY: number;
        distance: number;
        rectLeft: number;
        rectTop: number;
        transform: ViewportTransform;
      }
    | undefined;
  let lastTap: { x: number; y: number; time: number } | undefined;

  function admit(value: ViewportTransform): ViewportTransform {
    if (
      ![value.x, value.y, value.scale].every(Number.isFinite) ||
      value.scale <= 0
    ) {
      throw new Error(
        "Viewport transform must have finite coordinates and positive scale.",
      );
    }
    const scale = Math.min(maxScale, Math.max(minScale, value.scale));
    if (!bounds) {
      return Object.freeze({ x: value.x + 0, y: value.y + 0, scale });
    }
    const bx = bounds.x ?? 0;
    const by = bounds.y ?? 0;
    const vw = bounds.viewportWidth ?? bounds.width;
    const vh = bounds.viewportHeight ?? bounds.height;
    return Object.freeze({
      x: clampAxis(value.x, vw - (bx + bounds.width) * scale, -bx * scale),
      y: clampAxis(value.y, vh - (by + bounds.height) * scale, -by * scale),
      scale,
    });
  }
  function update(value: ViewportTransform) {
    if (disposed) return;
    const next = admit(value);
    if (
      next.x === transform.x &&
      next.y === transform.y &&
      next.scale === transform.scale
    )
      return;
    transform = next;
    branch = snapshot();
    context.invalidate();
  }
  function releasePointer(pointerId: number) {
    const entry = pointers.get(pointerId);
    if (!entry) return;
    pointers.delete(pointerId);
    if (entry.surface.hasPointerCapture(pointerId)) {
      entry.surface.releasePointerCapture(pointerId);
    }
  }
  function cancelAllPointers() {
    for (const pointerId of [...pointers.keys()]) {
      releasePointer(pointerId);
    }
    panAnchor = undefined;
    pinchAnchor = undefined;
  }
  function startPinch(surface: ViewportPointerInput["currentTarget"]) {
    const entries = [...pointers.values()];
    if (entries.length < 2) return;
    const [first, second] = entries;
    const rect = surface.getBoundingClientRect?.() ?? { left: 0, top: 0 };
    const midX = (first.x + second.x) / 2 - rect.left;
    const midY = (first.y + second.y) / 2 - rect.top;
    const distance = Math.hypot(second.x - first.x, second.y - first.y);
    panAnchor = undefined;
    lastTap = undefined;
    pinchAnchor = {
      midX,
      midY,
      distance,
      rectLeft: rect.left,
      rectTop: rect.top,
      transform,
    };
  }
  function finishPointer(
    event?: Pick<
      ViewportPointerInput,
      "pointerId" | "clientX" | "clientY" | "timeStamp"
    >,
    cancelled = false,
  ) {
    if (!event) {
      cancelAllPointers();
      return;
    }
    const existing = pointers.get(event.pointerId);
    if (!existing) return;
    if (
      !cancelled &&
      pointers.size === 1 &&
      panAnchor?.pointerId === event.pointerId
    ) {
      const dx = event.clientX - panAnchor.originX;
      const dy = event.clientY - panAnchor.originY;
      const moved = Math.max(panAnchor.maxMove, Math.hypot(dx, dy));
      update({
        ...panAnchor.transform,
        x: panAnchor.transform.x + dx,
        y: panAnchor.transform.y + dy,
      });
      if (doubleTapReset && moved <= DOUBLE_TAP_MAX_MOVE_PX) {
        const now =
          typeof event.timeStamp === "number" && event.timeStamp > 0
            ? event.timeStamp
            : Date.now();
        if (
          lastTap &&
          now - lastTap.time <= DOUBLE_TAP_WINDOW_MS &&
          Math.hypot(event.clientX - lastTap.x, event.clientY - lastTap.y) <=
            DOUBLE_TAP_MAX_DISTANCE_PX
        ) {
          lastTap = undefined;
          update(initial);
        } else {
          lastTap = { x: event.clientX, y: event.clientY, time: now };
        }
      } else if (moved > DOUBLE_TAP_MAX_MOVE_PX) {
        lastTap = undefined;
      }
    }
    releasePointer(event.pointerId);
    if (pointers.size === 1) {
      const [[remainingId, remaining]] = [...pointers.entries()];
      pinchAnchor = undefined;
      panAnchor = {
        pointerId: remainingId,
        originX: remaining.x,
        originY: remaining.y,
        transform,
        maxMove: DOUBLE_TAP_MAX_MOVE_PX + 1,
      };
    } else if (pointers.size === 0) {
      panAnchor = undefined;
      pinchAnchor = undefined;
    }
  }

  function props() {
    return {
      style: { touchAction: "none" as const },
      onPointerDown(event: ViewportPointerInput) {
        if (disposed || event.button !== 0) return;
        if (pointers.has(event.pointerId) || pointers.size >= 2) return;
        event.currentTarget.setPointerCapture(event.pointerId);
        pointers.set(event.pointerId, {
          surface: event.currentTarget,
          x: event.clientX,
          y: event.clientY,
        });
        event.preventDefault();
        if (pointers.size === 1) {
          pinchAnchor = undefined;
          panAnchor = {
            pointerId: event.pointerId,
            originX: event.clientX,
            originY: event.clientY,
            transform,
            maxMove: 0,
          };
        } else if (pointers.size === 2) {
          startPinch(event.currentTarget);
        }
      },
      onPointerMove(event: ViewportPointerInput) {
        const entry = pointers.get(event.pointerId);
        if (!entry) return;
        entry.x = event.clientX;
        entry.y = event.clientY;
        event.preventDefault();
        if (pointers.size === 2 && pinchAnchor) {
          const [first, second] = [...pointers.values()];
          const curMidX = (first.x + second.x) / 2 - pinchAnchor.rectLeft;
          const curMidY = (first.y + second.y) / 2 - pinchAnchor.rectTop;
          const curDist = Math.hypot(second.x - first.x, second.y - first.y);
          if (pinchAnchor.distance <= 0) {
            if (curDist > 0) startPinch(entry.surface);
            return;
          }
          if (curDist <= 0) return;
          const nextScale = Math.min(
            maxScale,
            Math.max(
              minScale,
              pinchAnchor.transform.scale * (curDist / pinchAnchor.distance),
            ),
          );
          const ratio = nextScale / pinchAnchor.transform.scale;
          update({
            x: curMidX - (pinchAnchor.midX - pinchAnchor.transform.x) * ratio,
            y: curMidY - (pinchAnchor.midY - pinchAnchor.transform.y) * ratio,
            scale: nextScale,
          });
          return;
        }
        if (pointers.size === 1 && panAnchor?.pointerId === event.pointerId) {
          const dx = event.clientX - panAnchor.originX;
          const dy = event.clientY - panAnchor.originY;
          panAnchor.maxMove = Math.max(panAnchor.maxMove, Math.hypot(dx, dy));
          update({
            ...panAnchor.transform,
            x: panAnchor.transform.x + dx,
            y: panAnchor.transform.y + dy,
          });
        }
      },
      onPointerUp(event: ViewportPointerInput) {
        finishPointer(event, false);
      },
      onPointerCancel(event?: Pick<ViewportPointerInput, "pointerId">) {
        finishPointer(
          event
            ? { pointerId: event.pointerId, clientX: 0, clientY: 0 }
            : undefined,
          true,
        );
      },
      onLostPointerCapture(event?: Pick<ViewportPointerInput, "pointerId">) {
        finishPointer(
          event
            ? { pointerId: event.pointerId, clientX: 0, clientY: 0 }
            : undefined,
          true,
        );
      },
      onWheel(event: WheelInput) {
        if (disposed) return;
        event.preventDefault();
        const rect = event.currentTarget.getBoundingClientRect();
        const unit =
          event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? rect.height : 1;
        const scale = Math.min(
          maxScale,
          Math.max(
            minScale,
            transform.scale * Math.exp(-event.deltaY * unit * 0.002),
          ),
        );
        const x = event.clientX - rect.left;
        const y = event.clientY - rect.top;
        const ratio = scale / transform.scale;
        update({
          x: x - (x - transform.x) * ratio,
          y: y - (y - transform.y) * ratio,
          scale,
        });
      },
    };
  }
  function snapshot() {
    const captured = transform;
    return Object.freeze({
      transform: captured,
      getTransform: () => captured,
      getProps: props,
      setTransform: update,
      reset: () => {
        cancelAllPointers();
        lastTap = undefined;
        update(initial);
      },
    });
  }
  const unsubscribe = game.subscribe(() => {
    const nextSource = game.getOptions().source;
    const nextSeat = game.snapshot?.me;
    if (nextSource !== source || nextSeat !== seat) {
      source = nextSource;
      seat = nextSeat;
      cancelAllPointers();
      lastTap = undefined;
      update(initial);
    }
  });
  return {
    root: {
      get viewport() {
        return branch;
      },
    },
    dispose() {
      disposed = true;
      unsubscribe();
      cancelAllPointers();
    },
  };
}
