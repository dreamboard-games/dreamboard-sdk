import { useTableMessages } from "./table-locale";
import {
  TableActionsContext,
  ToolbarContents,
} from "./components/action-surface";
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  type MouseEvent as ReactMouseEvent,
  type PointerEvent as ReactPointerEvent,
  type ReactNode,
} from "react";
import { createPortal } from "react-dom";
import { motion } from "motion/react";
import { Dice5, Dices, Inbox, Minus, Plus } from "lucide-react";
import type { AnyCard, CardSlotComponentKind } from "@dreamboard-games/sdk";
import { cardPickup, cardSettle, useSnapTick } from "./components/card";
import { Die } from "./components/dice";
import { freePlayCardSlotTargetId, freePlaySlotId } from "./free-play-slot";
import type {
  FreePlayDieView,
  FreePlayTokenView,
  FreePlayView,
} from "./free-play-state";
import { useGame } from "./runtime";

type DraggedComponent = {
  readonly kind: "die" | "piece";
  readonly id: string;
  readonly name: string;
  readonly sides?: number;
  readonly value?: number | null;
  readonly color?: string;
  readonly icon?: string;
  readonly fromCardSlot: boolean;
  readonly x: number;
  readonly y: number;
  readonly tilt: number;
};

type SlotRect = {
  readonly left: number;
  readonly top: number;
  readonly width: number;
  readonly height: number;
};

type HoveredSlot = {
  readonly zoneId: string;
  readonly cardId: string;
  readonly slotId: string;
  readonly rect: SlotRect;
  readonly fitWidth: number;
  readonly fitHeight: number;
  readonly rotation: number;
};

type ComponentRef = {
  readonly kind: "die" | "piece";
  readonly id: string;
  readonly fromCardSlot: boolean;
};

interface FreePlayComponentContextValue {
  readonly dragging: DraggedComponent | null;
  readonly hoveredSlot: HoveredSlot | null;
  readonly overTray: boolean;
  readonly selected: ComponentRef | null;
  select(next: ComponentRef | null): void;
  setHovered(next: ComponentRef | null): void;
  startPointerTrack(
    event: ReactPointerEvent<HTMLElement>,
    item: Omit<DraggedComponent, "x" | "y" | "tilt">,
    onClick: () => void,
  ): void;
  placeSelectedInSlot(zoneId: string, cardId: string, slotId: string): void;
  returnComponent(componentId: string): void;
}

const FreePlayComponentsContext =
  createContext<FreePlayComponentContextValue | null>(null);

function isLightHexColor(color: string): boolean {
  const match = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(color.trim());
  if (!match) return true;
  const raw = match[1];
  const hex =
    raw.length === 3
      ? `${raw[0]}${raw[0]}${raw[1]}${raw[1]}${raw[2]}${raw[2]}`
      : raw;
  const r = Number.parseInt(hex.slice(0, 2), 16) / 255;
  const g = Number.parseInt(hex.slice(2, 4), 16) / 255;
  const b = Number.parseInt(hex.slice(4, 6), 16) / 255;
  return 0.2126 * r + 0.7152 * g + 0.0722 * b > 0.62;
}

function dieColorStyle(color?: string): CSSProperties | undefined {
  if (!color) return undefined;
  const light = isLightHexColor(color);
  return {
    "--db-die-bg": color,
    "--db-die-stroke": light
      ? `color-mix(in srgb, ${color} 68%, #475569)`
      : `color-mix(in srgb, ${color} 72%, #000000)`,
    "--db-die-ink": light ? "#192b35" : "#ffffff",
    "--db-die-accent": color,
  } as CSSProperties;
}

function findNearestCompatibleSlot(
  clientX: number,
  clientY: number,
  kind: "die" | "piece",
  draggingId: string,
  currentSnapped: HoveredSlot | null,
): HoveredSlot | null {
  if (typeof document.querySelectorAll !== "function") return null;
  const slots = document.querySelectorAll<HTMLElement>(
    "[data-free-play-card-slot]",
  );
  let best: { slot: HoveredSlot; edgeDist: number; centerDist: number } | null =
    null;

  for (const slotEl of slots) {
    const accepts = slotEl.dataset.slotAccepts;
    if (accepts && !accepts.split(",").includes(kind)) continue;
    const occupantIds = slotEl.dataset.slotOccupantIds?.split(",") ?? [];
    if (
      slotEl.dataset.slotFull === "true" &&
      !occupantIds.includes(draggingId)
    ) {
      continue;
    }
    const zoneId = slotEl.dataset.slotZoneId;
    const cardId = slotEl.dataset.slotCardId;
    const slotId = slotEl.dataset.slotId;
    if (!zoneId || !cardId || !slotId) continue;

    const rect = slotEl.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) continue;
    const fitWidth = slotEl.offsetWidth || rect.width;
    const fitHeight = slotEl.offsetHeight || rect.height;
    const cardRotation =
      Number(
        slotEl.closest<HTMLElement>("[data-card-rotation]")?.dataset
          .cardRotation ?? 0,
      ) || 0;
    const rotation =
      (Number(slotEl.dataset.slotRotation ?? 0) || 0) + cardRotation;

    const dx = Math.max(rect.left - clientX, 0, clientX - rect.right);
    const dy = Math.max(rect.top - clientY, 0, clientY - rect.bottom);
    const edgeDist = Math.hypot(dx, dy);

    const isCurrent =
      currentSnapped !== null &&
      currentSnapped.cardId === cardId &&
      currentSnapped.slotId === slotId;
    const captureRadius =
      Math.max(24, Math.min(fitWidth, fitHeight) * 0.65) + (isCurrent ? 10 : 0);

    if (edgeDist > captureRadius) continue;

    const centerDist = Math.hypot(
      clientX - (rect.left + rect.width / 2),
      clientY - (rect.top + rect.height / 2),
    );
    if (
      !best ||
      edgeDist < best.edgeDist - 0.5 ||
      (Math.abs(edgeDist - best.edgeDist) <= 0.5 &&
        centerDist < best.centerDist)
    ) {
      best = {
        slot: {
          zoneId,
          cardId,
          slotId,
          rect: {
            left: rect.left,
            top: rect.top,
            width: rect.width,
            height: rect.height,
          },
          fitWidth,
          fitHeight,
          rotation,
        },
        edgeDist,
        centerDist,
      };
    }
  }
  return best?.slot ?? null;
}

function isOverTray(clientX: number, clientY: number): boolean {
  if (typeof document.elementsFromPoint !== "function") return false;
  return document
    .elementsFromPoint(clientX, clientY)
    .some((el) => Boolean(el.closest?.("[data-free-play-tray]")));
}

function isEditableTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  const tag = target.tagName;
  return (
    tag === "INPUT" ||
    tag === "TEXTAREA" ||
    tag === "SELECT" ||
    target.isContentEditable
  );
}

const TABLE_SHORTCUT_ZONE_SELECTOR =
  ".db-card-pile, .db-card-row, .db-hand, .db-card, [data-zone-actions-root]";
const FREE_PLAY_COMPONENT_SELECTOR =
  "[data-free-play-tray], [data-free-play-popover], [data-free-play-card-slot]";

function isTableZoneShortcutActive(target: EventTarget | null): boolean {
  if (
    target instanceof Element &&
    target.closest(TABLE_SHORTCUT_ZONE_SELECTOR) &&
    !target.closest(FREE_PLAY_COMPONENT_SELECTOR)
  ) {
    return true;
  }
  if (typeof document.querySelector === "function") {
    try {
      const hovered = document.querySelector(
        ".db-card-pile:hover, [data-zone-actions-root]:hover",
      );
      if (hovered && !hovered.closest(FREE_PLAY_COMPONENT_SELECTOR)) {
        return true;
      }
    } catch {
      // Non-browser DOM implementations may reject :hover in querySelector.
    }
  }
  return false;
}

function submitInteraction(
  game: {
    readonly phase: { readonly current: string | null };
    readonly interactions: {
      find(key: string):
        | {
            getSubmitProps(params?: Record<string, unknown>): {
              disabled?: boolean;
              onClick: () => void;
            };
          }
        | undefined;
    };
  },
  actionName: string,
  params: Record<string, unknown>,
): boolean {
  const phase = game.phase.current;
  const key = phase ? `${phase}.${actionName}` : actionName;
  const interaction = game.interactions.find(key);
  if (!interaction) return false;
  const props = interaction.getSubmitProps(params);
  if (props.disabled) return false;
  props.onClick();
  return true;
}

export function FreePlayTokenChip({
  name,
  icon,
  color,
  size = "md",
  selected = false,
  className = "",
}: {
  readonly name: string;
  readonly icon?: string;
  readonly color?: string;
  readonly size?: "sm" | "md" | "slot";
  readonly selected?: boolean;
  readonly className?: string;
}) {
  const label = icon || name.slice(0, 2).toUpperCase();
  const style: CSSProperties | undefined = color
    ? ({ "--db-token-color": color } as CSSProperties)
    : undefined;
  return (
    <span
      className={`db-free-play-token ${className}`}
      data-size={size}
      data-selected={selected || undefined}
      style={style}
      aria-hidden="true"
    >
      <span className="db-free-play-token-glyph">{label}</span>
    </span>
  );
}

function ComponentDragGhost({
  dragging,
  liveDie,
  snappedSlot,
}: {
  readonly dragging: DraggedComponent;
  readonly liveDie?: FreePlayDieView;
  readonly snappedSlot: HoveredSlot | null;
}) {
  const snapped = snappedSlot !== null;
  useSnapTick(snapped);

  const baseSize = dragging.kind === "die" ? 36 : 30;
  const fitSize = snappedSlot
    ? dragging.kind === "die"
      ? Math.max(20, Math.min(snappedSlot.fitWidth, snappedSlot.fitHeight))
      : Math.max(
          18,
          Math.min(snappedSlot.fitWidth, snappedSlot.fitHeight, 35.2),
        )
    : baseSize;

  const targetX = snappedSlot
    ? snappedSlot.rect.left + snappedSlot.rect.width / 2
    : dragging.x;
  const targetY = snappedSlot
    ? snappedSlot.rect.top + snappedSlot.rect.height / 2
    : dragging.y;

  const dieValue = liveDie ? liveDie.value : (dragging.value ?? null);
  const dieSides = liveDie ? liveDie.sides : (dragging.sides ?? 6);
  const dieRollKey = liveDie?.rollCount;
  const dieColor = liveDie?.color ?? dragging.color;

  return createPortal(
    <motion.div
      className="db-free-play-drag-ghost"
      data-drag-snapped={snapped || undefined}
      aria-hidden="true"
      initial={{ x: dragging.x, y: dragging.y }}
      animate={{ x: targetX, y: targetY }}
      transition={
        snapped ? { duration: 0.12, ease: [0.2, 0.8, 0.2, 1] } : { duration: 0 }
      }
      style={{
        left: 0,
        top: 0,
        ...dieColorStyle(dieColor),
      }}
    >
      <div className="db-free-play-drag-ghost-center">
        <motion.div
          className="db-free-play-drag-ghost-body"
          initial={{ scale: 1, rotate: 0, width: baseSize, height: baseSize }}
          animate={{
            scale: snapped ? 1 : 1.34,
            rotate: snapped ? snappedSlot.rotation : dragging.tilt,
            width: fitSize,
            height: fitSize,
          }}
          transition={snapped ? cardSettle : cardPickup}
        >
          {dragging.kind === "die" ? (
            <span className="db-free-play-drag-die">
              <Die
                value={dieValue}
                sides={dieSides}
                rollKey={dieRollKey}
                label={dragging.name}
                style={dieColorStyle(dieColor)}
              />
            </span>
          ) : (
            <FreePlayTokenChip
              name={dragging.name}
              icon={dragging.icon}
              color={dragging.color}
              size="slot"
            />
          )}
        </motion.div>
      </div>
    </motion.div>,
    document.body,
  );
}

function FloatingComponentMenu({
  selected,
  die,
  token,
  onStepDie,
  onRollDie,
  onReturn,
  onClose,
}: {
  readonly selected: ComponentRef;
  readonly die?: FreePlayDieView;
  readonly token?: FreePlayTokenView;
  readonly onStepDie: (die: FreePlayDieView, delta: number) => void;
  readonly onRollDie: (dieId: string) => void;
  readonly onReturn: (componentId: string) => void;
  readonly onClose: () => void;
}) {
  const text = useTableMessages();
  const { style: surfaceStyle } = useContext(TableActionsContext);
  const menuRef = useRef<HTMLDivElement>(null);
  const [coords, setCoords] = useState<{
    left: number;
    top: number;
    placement: "above" | "below";
  } | null>(null);

  const shouldShow =
    (selected.kind === "die" && Boolean(die)) ||
    (selected.kind === "piece" && selected.fromCardSlot && Boolean(token));

  useLayoutEffect(() => {
    if (!shouldShow) {
      setCoords(null);
      return;
    }

    const updatePosition = () => {
      const escaped =
        typeof CSS !== "undefined" && typeof CSS.escape === "function"
          ? CSS.escape(selected.id)
          : selected.id.replace(/"/g, '\\"');
      const anchor = document.querySelector<HTMLElement>(
        `[data-free-play-component-id="${escaped}"]`,
      );
      if (!anchor) {
        setCoords(null);
        return;
      }
      const rect = anchor.getBoundingClientRect();
      const rectLeft = Number.isFinite(rect.left) ? rect.left : 0;
      const rectTop = Number.isFinite(rect.top) ? rect.top : 0;
      const rectWidth = Number.isFinite(rect.width) ? rect.width : 0;
      const rectHeight = Number.isFinite(rect.height) ? rect.height : 0;
      const menuWidth = menuRef.current?.offsetWidth || 180;
      const padding = 10;
      const vw = window.innerWidth || 1024;
      const rawLeft = rectLeft + rectWidth / 2;
      const minLeft = Math.min(vw / 2, menuWidth / 2 + padding);
      const maxLeft = Math.max(vw / 2, vw - menuWidth / 2 - padding);
      const left = Math.max(minLeft, Math.min(maxLeft, rawLeft));
      const placement =
        rectTop < (menuRef.current?.offsetHeight || 62) + padding
          ? "below"
          : "above";
      const top =
        placement === "above" ? rectTop - 10 : rectTop + rectHeight + 10;
      setCoords({ left, top, placement });
    };

    updatePosition();
    const raf =
      typeof requestAnimationFrame === "function"
        ? requestAnimationFrame(updatePosition)
        : 0;
    window.addEventListener("resize", updatePosition);
    window.addEventListener("scroll", updatePosition, true);
    return () => {
      if (raf) cancelAnimationFrame(raf);
      window.removeEventListener("resize", updatePosition);
      window.removeEventListener("scroll", updatePosition, true);
    };
  }, [shouldShow, selected.id, die?.value, die?.location.kind]);

  useEffect(() => {
    if (!shouldShow) return;
    function onOutsidePointerDown(event: PointerEvent) {
      const target = event.target as HTMLElement | null;
      if (!target) return;
      if (target.closest?.("[data-free-play-popover]")) return;
      if (target.closest?.("[data-free-play-component-id]")) return;
      if (target.closest?.("[data-free-play-card-slot]")) return;
      if (target.closest?.('[data-return-ready="true"]')) return;
      onClose();
    }
    window.addEventListener("pointerdown", onOutsidePointerDown, true);
    return () =>
      window.removeEventListener("pointerdown", onOutsidePointerDown, true);
  }, [shouldShow, onClose]);

  if (!shouldShow || typeof document === "undefined") return null;

  const style: CSSProperties = coords
    ? {
        left: coords.left,
        top: coords.top,
      }
    : {
        left: -9999,
        top: -9999,
        opacity: 0,
      };

  return createPortal(
    <div
      ref={menuRef}
      className="db-action-surface db-card-toolbar db-card-toolbar-row db-free-play-popover"
      data-free-play-popover="true"
      data-placement={coords?.placement ?? "above"}
      role="group"
      aria-label={
        die
          ? text.adjustDie(die.name)
          : token
            ? text.zoneActions(token.name)
            : undefined
      }
      style={{ ...surfaceStyle, ...style }}
      onPointerDown={(event) => event.stopPropagation()}
    >
      {die ? (
        <>
          <span className="db-toolbar-group">
            <span className="db-toolbar-pair">
              <button
                type="button"
                className="db-toolbar-mini"
                aria-label={text.decrease(text.dieValue)}
                aria-keyshortcuts="- ArrowDown"
                title={`${text.decrease(text.dieValue)} (− / ↓)`}
                disabled={(die.value ?? 1) <= 1}
                onClick={() => onStepDie(die, -1)}
              >
                <Minus aria-hidden="true" size={14} />
              </button>
              <span
                className="db-toolbar-count"
                aria-label={text.currentDieValue(
                  die.value ?? text.unrolled,
                  die.sides,
                )}
              >
                {die.value ?? "—"}
              </span>
              <button
                type="button"
                className="db-toolbar-mini"
                aria-label={text.increase(text.dieValue)}
                aria-keyshortcuts="+ ArrowUp"
                title={`${text.increase(text.dieValue)} (+ / ↑)`}
                disabled={(die.value ?? 0) >= die.sides}
                onClick={() => onStepDie(die, 1)}
              >
                <Plus aria-hidden="true" size={14} />
              </button>
            </span>
            <span className="db-toolbar-caption">{die.name}</span>
          </span>
          <span className="db-toolbar-divider" aria-hidden="true" />
          <button
            type="button"
            className="db-toolbar-item"
            aria-label={text.rollDie(die.name)}
            aria-keyshortcuts="R"
            title={`${text.rollDie(die.name)} (R)`}
            onClick={() => onRollDie(die.id)}
          >
            <ToolbarContents icon={Dice5} label={text.roll} />
          </button>
        </>
      ) : null}
      {selected.fromCardSlot && (
        <button
          type="button"
          className="db-toolbar-item"
          aria-label={text.returnToTray(die?.name ?? token!.name)}
          title={`${text.returnToTray(die?.name ?? token!.name)} (Backspace)`}
          aria-keyshortcuts="Backspace"
          onClick={() => onReturn(selected.id)}
        >
          <ToolbarContents icon={Inbox} label={text.return} />
        </button>
      )}
    </div>,
    document.body,
  );
}

/** Shared drag, snap, popover, and keyboard coordinator for Free Play dice, tokens, and card slots. */
export function FreePlayComponentsProvider({
  children,
}: {
  readonly children: ReactNode;
}) {
  const game = useGame();
  const freePlayView = (game.view as Partial<FreePlayView> | null) ?? null;
  const dice = freePlayView?.dice ?? [];
  const tokens = freePlayView?.tokens ?? [];
  const meId = game.me?.id ?? null;

  const [dragging, setDragging] = useState<DraggedComponent | null>(null);
  const [hoveredSlot, setHoveredSlot] = useState<HoveredSlot | null>(null);
  const [overTray, setOverTray] = useState(false);
  const [selected, setSelected] = useState<ComponentRef | null>(null);
  const hoveredRef = useRef<ComponentRef | null>(null);
  const hoveredSlotRef = useRef<HoveredSlot | null>(null);
  hoveredSlotRef.current = hoveredSlot;

  const dragRef = useRef<{
    item: Omit<DraggedComponent, "x" | "y" | "tilt">;
    startX: number;
    startY: number;
    lastX: number;
    active: boolean;
    onClick: () => void;
    pointerId: number;
  } | null>(null);

  const playCue = useCallback(
    (
      cue: "dice.pickup" | "dice.place" | "button.tap" | "piece.hop",
      step = 0,
    ) => {
      try {
        game.feedback.playFrame(cue, undefined, step);
      } catch {
        // Audio feedback is optional in headless tests.
      }
    },
    [game.feedback],
  );

  const stepDieValue = useCallback(
    (die: FreePlayDieView, delta: number) => {
      const next = Math.max(1, Math.min(die.sides, (die.value ?? 1) + delta));
      if (next === die.value) return;
      const ok = submitInteraction(game, "setDieValue", {
        dieId: die.id,
        value: next,
      });
      if (ok) playCue("button.tap");
    },
    [game, playCue],
  );

  const rollDie = useCallback(
    (dieId: string) => {
      submitInteraction(game, "rollDie", { dieId });
    },
    [game],
  );

  const placeInSlot = useCallback(
    (componentId: string, zoneId: string, cardId: string, slotId: string) => {
      const ok = submitInteraction(game, "placeComponent", {
        componentId,
        target: freePlayCardSlotTargetId(zoneId, cardId, slotId),
      });
      if (ok) {
        playCue("dice.place");
        setSelected(null);
      }
    },
    [game, playCue],
  );

  const returnComponent = useCallback(
    (componentId: string) => {
      const ok = submitInteraction(game, "returnComponent", { componentId });
      if (ok) {
        playCue("dice.place", 1);
        setSelected(null);
      }
    },
    [game, playCue],
  );

  const placeSelectedInSlot = useCallback(
    (zoneId: string, cardId: string, slotId: string) => {
      if (!selected) return;
      placeInSlot(selected.id, zoneId, cardId, slotId);
    },
    [selected, placeInSlot],
  );

  const setHovered = useCallback((next: ComponentRef | null) => {
    hoveredRef.current = next;
  }, []);

  // Keep selected state synced if the component moves between tray and card slot (e.g. card discarded).
  useEffect(() => {
    if (!selected) return;
    if (selected.kind === "die") {
      const die = dice.find((d) => d.id === selected.id);
      if (!die) {
        setSelected(null);
        return;
      }
      const inSlot = die.location.kind === "cardSlot";
      if (inSlot !== selected.fromCardSlot) {
        setSelected({ ...selected, fromCardSlot: inSlot });
      }
    } else {
      const token = tokens.find((t) => t.id === selected.id);
      if (!token) {
        setSelected(null);
        return;
      }
      const inSlot = token.location.kind === "cardSlot";
      if (inSlot !== selected.fromCardSlot) {
        setSelected({ ...selected, fromCardSlot: inSlot });
      }
    }
  }, [dice, tokens, selected]);

  // Global keyboard shortcuts for hovered or selected dice & placed components.
  useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      if (
        event.defaultPrevented ||
        event.metaKey ||
        event.ctrlKey ||
        event.altKey ||
        isEditableTarget(event.target)
      ) {
        return;
      }
      if (event.key === "Escape") {
        if (dragRef.current) {
          dragRef.current = null;
          hoveredSlotRef.current = null;
          setDragging(null);
          setHoveredSlot(null);
          setOverTray(false);
        }
        setSelected(null);
        return;
      }

      const hoveredTarget: ComponentRef | null = dragging
        ? {
            kind: dragging.kind,
            id: dragging.id,
            fromCardSlot: dragging.fromCardSlot,
          }
        : hoveredRef.current;
      const target: ComponentRef | null = hoveredTarget ?? selected;
      if (!target) return;

      if (
        !hoveredTarget &&
        (event.key === "r" || event.key === "R") &&
        isTableZoneShortcutActive(event.target)
      ) {
        return;
      }

      if (target.kind === "die") {
        const die = dice.find((d) => d.id === target.id);
        if (!die || (die.ownerId !== null && die.ownerId !== meId)) return;

        if (event.key === "r" || event.key === "R") {
          event.preventDefault();
          rollDie(die.id);
          return;
        }
        if (event.key === "+" || event.key === "=" || event.key === "ArrowUp") {
          event.preventDefault();
          stepDieValue(die, 1);
          return;
        }
        if (
          event.key === "-" ||
          event.key === "_" ||
          event.key === "ArrowDown"
        ) {
          event.preventDefault();
          stepDieValue(die, -1);
          return;
        }
      }

      if (
        (event.key === "Backspace" || event.key === "Delete") &&
        target.fromCardSlot
      ) {
        event.preventDefault();
        returnComponent(target.id);
      }
    }

    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [dice, dragging, meId, returnComponent, rollDie, selected, stepDieValue]);

  useEffect(() => {
    function onPointerMove(event: PointerEvent) {
      const current = dragRef.current;
      if (!current || event.pointerId !== current.pointerId) return;
      const dx = event.clientX - current.startX;
      const dy = event.clientY - current.startY;
      if (!current.active && Math.hypot(dx, dy) >= 6) {
        current.active = true;
        setSelected(null);
        playCue("dice.pickup");
      }
      if (!current.active) return;
      const vx = event.clientX - current.lastX;
      current.lastX = event.clientX;
      const tilt = Math.max(-14, Math.min(14, vx * 1.1));
      setDragging({
        ...current.item,
        x: event.clientX,
        y: event.clientY,
        tilt,
      });
      const nextSlot = findNearestCompatibleSlot(
        event.clientX,
        event.clientY,
        current.item.kind,
        current.item.id,
        hoveredSlotRef.current,
      );
      hoveredSlotRef.current = nextSlot;
      setHoveredSlot(nextSlot);
      setOverTray(isOverTray(event.clientX, event.clientY));
    }

    function finish(event: PointerEvent, cancelled: boolean) {
      const current = dragRef.current;
      if (!current || event.pointerId !== current.pointerId) return;
      dragRef.current = null;
      if (!current.active) {
        if (!cancelled) current.onClick();
      } else if (!cancelled) {
        const slot =
          findNearestCompatibleSlot(
            event.clientX,
            event.clientY,
            current.item.kind,
            current.item.id,
            hoveredSlotRef.current,
          ) ?? hoveredSlotRef.current;
        if (slot) {
          placeInSlot(current.item.id, slot.zoneId, slot.cardId, slot.slotId);
        } else if (current.item.fromCardSlot) {
          returnComponent(current.item.id);
        }
      }
      hoveredSlotRef.current = null;
      setDragging(null);
      setHoveredSlot(null);
      setOverTray(false);
    }

    function onPointerUp(event: PointerEvent) {
      finish(event, false);
    }
    function onPointerCancel(event: PointerEvent) {
      finish(event, true);
    }

    window.addEventListener("pointermove", onPointerMove);
    window.addEventListener("pointerup", onPointerUp);
    window.addEventListener("pointercancel", onPointerCancel);
    return () => {
      window.removeEventListener("pointermove", onPointerMove);
      window.removeEventListener("pointerup", onPointerUp);
      window.removeEventListener("pointercancel", onPointerCancel);
    };
  }, [placeInSlot, playCue, returnComponent]);

  const startPointerTrack = useCallback(
    (
      event: ReactPointerEvent<HTMLElement>,
      item: Omit<DraggedComponent, "x" | "y" | "tilt">,
      onClick: () => void,
    ) => {
      if (event.button !== 0) return;
      event.stopPropagation();
      dragRef.current = {
        item,
        startX: event.clientX,
        startY: event.clientY,
        lastX: event.clientX,
        active: false,
        onClick,
        pointerId: event.pointerId,
      };
    },
    [],
  );

  const clearSelection = useCallback(() => setSelected(null), []);

  const value = useMemo<FreePlayComponentContextValue>(
    () => ({
      dragging,
      hoveredSlot,
      overTray,
      selected,
      select: setSelected,
      setHovered,
      startPointerTrack,
      placeSelectedInSlot,
      returnComponent,
    }),
    [
      dragging,
      hoveredSlot,
      overTray,
      selected,
      setHovered,
      startPointerTrack,
      placeSelectedInSlot,
      returnComponent,
    ],
  );

  const selectedDie =
    selected?.kind === "die"
      ? dice.find((d) => d.id === selected.id)
      : undefined;
  const selectedToken =
    selected?.kind === "piece"
      ? tokens.find((t) => t.id === selected.id)
      : undefined;

  const draggedDie =
    dragging?.kind === "die"
      ? dice.find((d) => d.id === dragging.id)
      : undefined;

  return (
    <FreePlayComponentsContext.Provider value={value}>
      {children}
      {dragging && typeof document !== "undefined" ? (
        <ComponentDragGhost
          dragging={dragging}
          liveDie={draggedDie}
          snappedSlot={hoveredSlot}
        />
      ) : null}
      {selected && !dragging ? (
        <FloatingComponentMenu
          selected={selected}
          die={selectedDie}
          token={selectedToken}
          onStepDie={stepDieValue}
          onRollDie={rollDie}
          onReturn={returnComponent}
          onClose={clearSelection}
        />
      ) : null}
    </FreePlayComponentsContext.Provider>
  );
}

// Pointer-up already handled the tap or drop. Keep native keyboard and assistive clicks.
function ignorePointerClick(event: ReactMouseEvent) {
  if (event.detail > 0) event.stopPropagation();
}

function TrayStrip({
  dice,
  tokens,
  interactive,
  trayLabel,
  compact = false,
}: {
  readonly dice: readonly FreePlayDieView[];
  readonly tokens: readonly FreePlayTokenView[];
  readonly interactive: boolean;
  readonly trayLabel: string;
  readonly compact?: boolean;
}) {
  const game = useGame();
  const ctx = useContext(FreePlayComponentsContext);
  const text = useTableMessages();
  const trayDice = dice.filter((die) => die.location.kind === "tray");
  if (dice.length === 0 && tokens.length === 0) return null;

  function traySelection(kind: "die" | "piece", id: string) {
    const isSelected =
      interactive && ctx?.selected?.kind === kind && ctx.selected.id === id;
    const toggle =
      interactive && ctx
        ? () =>
            ctx.select(isSelected ? null : { kind, id, fromCardSlot: false })
        : undefined;
    return { isSelected, toggle };
  }

  const firstTrayLoc = trayDice[0]?.location;
  const rollTrayId =
    firstTrayLoc?.kind === "tray"
      ? freePlaySlotId(firstTrayLoc.zoneId, firstTrayLoc.hostId)
      : null;

  const strip = (
    <div
      className="db-free-play-tray"
      data-compact={compact || undefined}
      data-free-play-tray={interactive ? "true" : undefined}
      data-drop-target={
        interactive && ctx?.dragging?.fromCardSlot && ctx.overTray
          ? "true"
          : undefined
      }
      aria-label={trayLabel}
    >
      {dice.length > 0 ? (
        <div className="db-free-play-tray-group" data-kind="dice">
          {interactive ? (
            <button
              type="button"
              className="db-free-play-tray-roll"
              disabled={!rollTrayId}
              onClick={() => {
                if (rollTrayId) {
                  submitInteraction(game, "rollTray", { tray: rollTrayId });
                }
              }}
              aria-label={text.rollAllDice}
            >
              <Dices aria-hidden="true" size={14} />
              <span>{text.rollAll}</span>
            </button>
          ) : null}
          <ul className="db-free-play-tray-items" aria-label={text.dice}>
            {dice.map((die, index) => {
              if (die.location.kind !== "tray") {
                const canReturnSelected =
                  interactive &&
                  ctx?.selected?.kind === "die" &&
                  ctx.selected.id === die.id &&
                  ctx.selected.fromCardSlot;
                return (
                  <li
                    key={die.id}
                    className="db-free-play-tray-item db-free-play-tray-item-empty"
                  >
                    <span
                      className="db-free-play-tray-socket"
                      data-kind="die"
                      data-return-ready={canReturnSelected || undefined}
                      role={canReturnSelected ? "button" : undefined}
                      tabIndex={canReturnSelected ? 0 : undefined}
                      aria-label={
                        canReturnSelected
                          ? text.returnToTray(die.name)
                          : text.placedOnCard(die.name)
                      }
                      onClick={
                        canReturnSelected && ctx
                          ? () => ctx.returnComponent(die.id)
                          : undefined
                      }
                      onKeyDown={
                        canReturnSelected && ctx
                          ? (event) => {
                              if (event.key === "Enter" || event.key === " ") {
                                event.preventDefault();
                                ctx.returnComponent(die.id);
                              }
                            }
                          : undefined
                      }
                    />
                  </li>
                );
              }
              const { isSelected, toggle } = traySelection("die", die.id);
              const isDragging =
                ctx?.dragging?.kind === "die" && ctx.dragging.id === die.id;
              const colorStyle = dieColorStyle(die.color);
              return (
                <li
                  key={die.id}
                  className="db-free-play-tray-item"
                  data-free-play-component-id={die.id}
                  data-dragging={isDragging || undefined}
                  onClickCapture={ignorePointerClick}
                  onPointerEnter={
                    interactive && ctx
                      ? () =>
                          ctx.setHovered({
                            kind: "die",
                            id: die.id,
                            fromCardSlot: false,
                          })
                      : undefined
                  }
                  onPointerLeave={
                    interactive && ctx ? () => ctx.setHovered(null) : undefined
                  }
                  onPointerDown={
                    toggle && ctx
                      ? (event) =>
                          ctx.startPointerTrack(
                            event,
                            {
                              kind: "die",
                              id: die.id,
                              name: die.name,
                              sides: die.sides,
                              value: die.value,
                              color: die.color,
                              fromCardSlot: false,
                            },
                            toggle,
                          )
                      : undefined
                  }
                  onDoubleClick={
                    interactive
                      ? () => {
                          submitInteraction(game, "rollDie", { dieId: die.id });
                        }
                      : undefined
                  }
                >
                  <Die
                    value={die.value}
                    sides={die.sides}
                    rollKey={die.rollCount}
                    silent={isDragging}
                    staggerIndex={index}
                    label={die.name}
                    onRoll={toggle}
                    aria-pressed={isSelected}
                    selected={isSelected}
                    size="sm"
                    style={colorStyle}
                    disabled={!interactive}
                  />
                </li>
              );
            })}
          </ul>
        </div>
      ) : null}
      {tokens.length > 0 ? (
        <div className="db-free-play-tray-group" data-kind="tokens">
          <ul className="db-free-play-tray-items" aria-label={text.tokens}>
            {tokens.map((token) => {
              if (token.location.kind !== "tray") {
                const canReturnSelected =
                  interactive &&
                  ctx?.selected?.kind === "piece" &&
                  ctx.selected.id === token.id &&
                  ctx.selected.fromCardSlot;
                return (
                  <li
                    key={token.id}
                    className="db-free-play-tray-item db-free-play-tray-item-empty"
                  >
                    <span
                      className="db-free-play-tray-socket"
                      data-kind="token"
                      data-size={compact ? "sm" : "md"}
                      data-return-ready={canReturnSelected || undefined}
                      role={canReturnSelected ? "button" : undefined}
                      tabIndex={canReturnSelected ? 0 : undefined}
                      aria-label={
                        canReturnSelected
                          ? text.returnToTray(token.name)
                          : text.placedOnCard(token.name)
                      }
                      onClick={
                        canReturnSelected && ctx
                          ? () => ctx.returnComponent(token.id)
                          : undefined
                      }
                      onKeyDown={
                        canReturnSelected && ctx
                          ? (event) => {
                              if (event.key === "Enter" || event.key === " ") {
                                event.preventDefault();
                                ctx.returnComponent(token.id);
                              }
                            }
                          : undefined
                      }
                    />
                  </li>
                );
              }
              const { isSelected, toggle } = traySelection("piece", token.id);
              const isDragging =
                ctx?.dragging?.kind === "piece" && ctx.dragging.id === token.id;
              return (
                <li
                  key={token.id}
                  className="db-free-play-tray-item"
                  data-free-play-component-id={token.id}
                  data-dragging={isDragging || undefined}
                  onClickCapture={ignorePointerClick}
                  onPointerDown={
                    toggle && ctx
                      ? (event) =>
                          ctx.startPointerTrack(
                            event,
                            {
                              kind: "piece",
                              id: token.id,
                              name: token.name,
                              icon: token.icon,
                              color: token.color,
                              fromCardSlot: false,
                            },
                            toggle,
                          )
                      : undefined
                  }
                >
                  <button
                    type="button"
                    className="db-free-play-token-btn"
                    disabled={!interactive}
                    aria-label={token.name}
                    aria-pressed={isSelected}
                    onClick={toggle}
                  >
                    <FreePlayTokenChip
                      name={token.name}
                      icon={token.icon}
                      color={token.color}
                      size={compact ? "sm" : "md"}
                      selected={isSelected}
                    />
                  </button>
                </li>
              );
            })}
          </ul>
        </div>
      ) : null}
    </div>
  );
  return <div className="db-free-play-tray-scroll">{strip}</div>;
}

/** Compact shared dice and tokens tray strip rendered above shared table zones. */
export function FreePlayTableTray({
  view,
}: {
  readonly view: FreePlayView | null;
}) {
  const text = useTableMessages();
  const sharedDice = (view?.dice ?? []).filter((die) => die.ownerId === null);
  const sharedTokens = (view?.tokens ?? []).filter(
    (token) => token.ownerId === null,
  );
  if (sharedDice.length === 0 && sharedTokens.length === 0) return null;
  return (
    <TrayStrip
      dice={sharedDice}
      tokens={sharedTokens}
      interactive
      trayLabel={text.sharedTray}
    />
  );
}

/** Compact per-player dice and tokens tray rendered in the viewer's dock or an opponent's seat bar. */
export function FreePlayPlayerTray({
  playerId,
  view,
  interactive,
  compact = false,
}: {
  readonly playerId?: string;
  readonly view: FreePlayView | null;
  readonly interactive?: boolean;
  readonly compact?: boolean;
}) {
  const game = useGame();
  const text = useTableMessages();
  const resolvedPlayerId = playerId ?? game.me?.id;
  if (!resolvedPlayerId) return null;
  const resolvedInteractive = interactive ?? resolvedPlayerId === game.me?.id;
  const playerDice = (view?.dice ?? []).filter(
    (die) => die.ownerId === resolvedPlayerId,
  );
  const playerTokens = (view?.tokens ?? []).filter(
    (token) => token.ownerId === resolvedPlayerId,
  );
  if (playerDice.length === 0 && playerTokens.length === 0) return null;
  return (
    <TrayStrip
      dice={playerDice}
      tokens={playerTokens}
      interactive={resolvedInteractive}
      trayLabel={text.playerTray}
      compact={compact}
    />
  );
}

function slotAcceptsKind(
  slot: { readonly accepts?: readonly CardSlotComponentKind[] },
  kind: "die" | "piece" | "card",
): boolean {
  return !slot.accepts?.length || slot.accepts.includes(kind);
}

/** Interactive drop & tap-to-place slot overlay rendered directly onto a card face. */
export function FreePlayCardSlotsOverlay({
  card,
  view,
}: {
  readonly card: AnyCard;
  readonly view: FreePlayView | null;
}) {
  const game = useGame();
  const ctx = useContext(FreePlayComponentsContext);
  const text = useTableMessages();
  const declaredSlots = (card.view?.slots ?? []).filter(
    (slot) => (slot.face ?? "front") === "front",
  );
  if (!card.view || declaredSlots.length === 0) return null;

  const occupancyBySlot = view?.cardSlotContents?.[card.id] ?? {};
  const diceById = new Map((view?.dice ?? []).map((die) => [die.id, die]));
  const tokensById = new Map(
    (view?.tokens ?? []).map((token) => [token.id, token]),
  );
  const activeKind = ctx?.dragging?.kind ?? ctx?.selected?.kind ?? null;

  return (
    <div className="db-free-play-card-slots">
      {declaredSlots.map((slot) => {
        const entry = occupancyBySlot[slot.id];
        const zoneId = entry?.zoneId;
        const occupants = entry?.occupants ?? [];
        const full =
          slot.capacity !== undefined && occupants.length >= slot.capacity;
        const compatible =
          activeKind !== null &&
          Boolean(zoneId) &&
          !full &&
          slotAcceptsKind(slot, activeKind);
        const hovered =
          ctx?.hoveredSlot?.cardId === card.id &&
          ctx.hoveredSlot.slotId === slot.id;

        return (
          <div
            key={slot.id}
            className="db-free-play-card-slot"
            data-free-play-card-slot="true"
            data-slot-zone-id={zoneId}
            data-slot-card-id={card.id}
            data-slot-id={slot.id}
            data-slot-accepts={slot.accepts?.join(",")}
            data-slot-occupant-ids={
              occupants.map((o) => o.id).join(",") || undefined
            }
            data-slot-rotation={slot.rotation || undefined}
            data-slot-full={full ? "true" : undefined}
            data-slot-compatible={compatible ? "true" : undefined}
            data-slot-hover={hovered ? "true" : undefined}
            data-slot-occupied={occupants.length > 0 ? "true" : undefined}
            style={{
              left: `${slot.rect.x * 100}%`,
              top: `${slot.rect.y * 100}%`,
              width: `${slot.rect.width * 100}%`,
              height: `${slot.rect.height * 100}%`,
              ...(slot.rotation ? { rotate: `${slot.rotation}deg` } : {}),
            }}
            onPointerDown={
              compatible || occupants.length > 0
                ? (event) => event.stopPropagation()
                : undefined
            }
            onClick={
              compatible && zoneId && ctx?.selected
                ? (event) => {
                    event.stopPropagation();
                    ctx.placeSelectedInSlot(zoneId, card.id, slot.id);
                  }
                : undefined
            }
            role={compatible && ctx?.selected ? "button" : undefined}
            tabIndex={compatible && ctx?.selected ? 0 : undefined}
            aria-label={slot.name ?? slot.id}
            onKeyDown={
              compatible && zoneId && ctx?.selected
                ? (event) => {
                    if (event.key === "Enter" || event.key === " ") {
                      event.preventDefault();
                      event.stopPropagation();
                      ctx.placeSelectedInSlot(zoneId, card.id, slot.id);
                    }
                  }
                : undefined
            }
          >
            {occupants.map((occupant) => {
              if (occupant.kind === "die") {
                const die = diceById.get(occupant.id);
                if (!die) return null;
                const isDragging =
                  ctx?.dragging?.kind === "die" && ctx.dragging.id === die.id;
                const isSelected =
                  ctx?.selected?.kind === "die" && ctx.selected.id === die.id;
                const toggleSelect = ctx
                  ? () =>
                      ctx.select(
                        isSelected
                          ? null
                          : { kind: "die", id: die.id, fromCardSlot: true },
                      )
                  : undefined;
                return (
                  <div
                    key={die.id}
                    role="button"
                    tabIndex={0}
                    aria-pressed={isSelected}
                    aria-label={text.onSlot(
                      `${die.name}: ${die.value ?? text.unrolled}`,
                      slot.name ?? slot.id,
                    )}
                    className="db-free-play-slot-occupant db-free-play-slot-die"
                    data-free-play-component-id={die.id}
                    data-selected={isSelected || undefined}
                    data-dragging={isDragging || undefined}
                    onClickCapture={ignorePointerClick}
                    onClick={(event) => {
                      event.stopPropagation();
                      toggleSelect?.();
                    }}
                    onDoubleClick={(event) => {
                      event.stopPropagation();
                      submitInteraction(game, "rollDie", { dieId: die.id });
                    }}
                    onPointerEnter={
                      ctx
                        ? () =>
                            ctx.setHovered({
                              kind: "die",
                              id: die.id,
                              fromCardSlot: true,
                            })
                        : undefined
                    }
                    onPointerLeave={
                      ctx ? () => ctx.setHovered(null) : undefined
                    }
                    onPointerDown={
                      ctx && toggleSelect
                        ? (event) =>
                            ctx.startPointerTrack(
                              event,
                              {
                                kind: "die",
                                id: die.id,
                                name: die.name,
                                sides: die.sides,
                                value: die.value,
                                color: die.color,
                                fromCardSlot: true,
                              },
                              toggleSelect,
                            )
                        : undefined
                    }
                    onKeyDown={
                      toggleSelect
                        ? (event) => {
                            if (event.key === "Enter" || event.key === " ") {
                              event.preventDefault();
                              event.stopPropagation();
                              toggleSelect();
                            }
                          }
                        : undefined
                    }
                  >
                    <Die
                      value={die.value}
                      sides={die.sides}
                      rollKey={die.rollCount}
                      silent={isDragging}
                      label={die.name}
                      selected={isSelected}
                      style={dieColorStyle(die.color)}
                    />
                  </div>
                );
              }
              if (occupant.kind === "piece") {
                const token = tokensById.get(occupant.id);
                if (!token) return null;
                const isDragging =
                  ctx?.dragging?.kind === "piece" &&
                  ctx.dragging.id === token.id;
                const isSelected =
                  ctx?.selected?.kind === "piece" &&
                  ctx.selected.id === token.id;
                const toggleSelect = ctx
                  ? () =>
                      ctx.select(
                        isSelected
                          ? null
                          : { kind: "piece", id: token.id, fromCardSlot: true },
                      )
                  : undefined;
                return (
                  <div
                    key={token.id}
                    role="button"
                    tabIndex={0}
                    aria-pressed={isSelected}
                    className="db-free-play-slot-occupant"
                    data-free-play-component-id={token.id}
                    data-selected={isSelected || undefined}
                    data-dragging={isDragging || undefined}
                    aria-label={text.onSlot(token.name, slot.name ?? slot.id)}
                    onClickCapture={ignorePointerClick}
                    onClick={(event) => {
                      event.stopPropagation();
                      toggleSelect?.();
                    }}
                    onPointerEnter={
                      ctx
                        ? () =>
                            ctx.setHovered({
                              kind: "piece",
                              id: token.id,
                              fromCardSlot: true,
                            })
                        : undefined
                    }
                    onPointerLeave={
                      ctx ? () => ctx.setHovered(null) : undefined
                    }
                    onPointerDown={
                      ctx && toggleSelect
                        ? (event) =>
                            ctx.startPointerTrack(
                              event,
                              {
                                kind: "piece",
                                id: token.id,
                                name: token.name,
                                icon: token.icon,
                                color: token.color,
                                fromCardSlot: true,
                              },
                              toggleSelect,
                            )
                        : undefined
                    }
                    onKeyDown={
                      toggleSelect
                        ? (event) => {
                            if (event.key === "Enter" || event.key === " ") {
                              event.preventDefault();
                              event.stopPropagation();
                              toggleSelect();
                            }
                          }
                        : undefined
                    }
                  >
                    <FreePlayTokenChip
                      name={token.name}
                      icon={token.icon}
                      color={token.color}
                      size="slot"
                      selected={isSelected}
                    />
                  </div>
                );
              }
              return null;
            })}
          </div>
        );
      })}
    </div>
  );
}
