import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  type PointerEvent as ReactPointerEvent,
  type ReactNode,
} from "react";
import { createPortal } from "react-dom";
import { Dices, RotateCcw } from "lucide-react";
import type { AnyCard, CardSlotComponentKind } from "@dreamboard-games/sdk";
import { Die, DieSilhouette } from "./components/dice";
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

type HoveredSlot = {
  readonly zoneId: string;
  readonly cardId: string;
  readonly slotId: string;
};

type SelectedComponent = {
  readonly kind: "die" | "piece";
  readonly id: string;
  readonly fromCardSlot: boolean;
};

interface FreePlayComponentContextValue {
  readonly dragging: DraggedComponent | null;
  readonly hoveredSlot: HoveredSlot | null;
  readonly overTray: boolean;
  readonly selected: SelectedComponent | null;
  select(next: SelectedComponent | null): void;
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

function findHoveredSlot(
  clientX: number,
  clientY: number,
  kind: "die" | "piece",
): HoveredSlot | null {
  if (typeof document.elementsFromPoint !== "function") return null;
  const elements = document.elementsFromPoint(clientX, clientY);
  for (const el of elements) {
    const slotEl = el.closest?.<HTMLElement>("[data-free-play-card-slot]");
    if (!slotEl) continue;
    const accepts = slotEl.dataset.slotAccepts;
    if (accepts && !accepts.split(",").includes(kind)) continue;
    if (slotEl.dataset.slotFull === "true") continue;
    const zoneId = slotEl.dataset.slotZoneId;
    const cardId = slotEl.dataset.slotCardId;
    const slotId = slotEl.dataset.slotId;
    if (zoneId && cardId && slotId) {
      return { zoneId, cardId, slotId };
    }
  }
  return null;
}

function isOverTray(clientX: number, clientY: number): boolean {
  if (typeof document.elementsFromPoint !== "function") return false;
  return document
    .elementsFromPoint(clientX, clientY)
    .some((el) => Boolean(el.closest?.("[data-free-play-tray]")));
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

/** Shared drag & tap-to-place coordinator for Free Play dice, tokens, and card slots. */
export function FreePlayComponentsProvider({
  children,
}: {
  readonly children: ReactNode;
}) {
  const game = useGame();
  const [dragging, setDragging] = useState<DraggedComponent | null>(null);
  const [hoveredSlot, setHoveredSlot] = useState<HoveredSlot | null>(null);
  const [overTray, setOverTray] = useState(false);
  const [selected, setSelected] = useState<SelectedComponent | null>(null);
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
    (cue: "piece.slide" | "piece.hop" | "moment.settle") => {
      try {
        game.feedback.playFrame(cue);
      } catch {
        // Audio feedback is optional in headless tests.
      }
    },
    [game.feedback],
  );

  const placeInSlot = useCallback(
    (componentId: string, zoneId: string, cardId: string, slotId: string) => {
      const ok = submitInteraction(game, "placeComponent", {
        componentId,
        target: freePlayCardSlotTargetId(zoneId, cardId, slotId),
      });
      if (ok) {
        playCue("moment.settle");
        setSelected(null);
      }
    },
    [game, playCue],
  );

  const returnComponent = useCallback(
    (componentId: string) => {
      const ok = submitInteraction(game, "returnComponent", { componentId });
      if (ok) {
        playCue("piece.hop");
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

  useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") setSelected(null);
    }
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, []);

  useEffect(() => {
    function onPointerMove(event: PointerEvent) {
      const current = dragRef.current;
      if (!current || event.pointerId !== current.pointerId) return;
      const dx = event.clientX - current.startX;
      const dy = event.clientY - current.startY;
      if (!current.active && Math.hypot(dx, dy) >= 6) {
        current.active = true;
        playCue("piece.slide");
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
      setHoveredSlot(
        findHoveredSlot(event.clientX, event.clientY, current.item.kind),
      );
      setOverTray(isOverTray(event.clientX, event.clientY));
    }

    function finish(event: PointerEvent, cancelled: boolean) {
      const current = dragRef.current;
      if (!current || event.pointerId !== current.pointerId) return;
      dragRef.current = null;
      if (!current.active) {
        if (!cancelled) current.onClick();
      } else if (!cancelled) {
        const slot = findHoveredSlot(
          event.clientX,
          event.clientY,
          current.item.kind,
        );
        if (slot) {
          placeInSlot(current.item.id, slot.zoneId, slot.cardId, slot.slotId);
        } else if (current.item.fromCardSlot) {
          returnComponent(current.item.id);
        }
      }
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

  const value = useMemo<FreePlayComponentContextValue>(
    () => ({
      dragging,
      hoveredSlot,
      overTray,
      selected,
      select: setSelected,
      startPointerTrack,
      placeSelectedInSlot,
      returnComponent,
    }),
    [
      dragging,
      hoveredSlot,
      overTray,
      selected,
      startPointerTrack,
      placeSelectedInSlot,
      returnComponent,
    ],
  );

  return (
    <FreePlayComponentsContext.Provider value={value}>
      {children}
      {dragging && typeof document !== "undefined"
        ? createPortal(
            <div
              className="db-free-play-drag-ghost"
              aria-hidden="true"
              style={{
                left: dragging.x,
                top: dragging.y,
                transform: `translate(-50%, -50%) scale(1.14) rotate(${dragging.tilt}deg)`,
                ...(dragging.color
                  ? ({ "--db-die-accent": dragging.color } as CSSProperties)
                  : {}),
              }}
            >
              {dragging.kind === "die" ? (
                <span className="db-free-play-drag-die">
                  <DieSilhouette
                    value={dragging.value ?? null}
                    sides={dragging.sides ?? 6}
                  />
                </span>
              ) : (
                <FreePlayTokenChip
                  name={dragging.name}
                  icon={dragging.icon}
                  color={dragging.color}
                  size="md"
                />
              )}
            </div>,
            document.body,
          )
        : null}
    </FreePlayComponentsContext.Provider>
  );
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
  const trayDice = dice.filter((die) => die.location.kind === "tray");
  const trayTokens = tokens.filter((token) => token.location.kind === "tray");
  const placedCount =
    dice.length - trayDice.length + (tokens.length - trayTokens.length);
  if (dice.length === 0 && tokens.length === 0) return null;

  const firstTrayLoc = trayDice[0]?.location;
  const rollTrayId =
    firstTrayLoc?.kind === "tray"
      ? freePlaySlotId(firstTrayLoc.zoneId, firstTrayLoc.hostId)
      : null;

  const selectedDie =
    interactive && ctx?.selected?.kind === "die"
      ? trayDice.find((d) => d.id === ctx.selected?.id)
      : undefined;

  return (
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
      {trayDice.length > 0 ? (
        <div className="db-free-play-tray-group" data-kind="dice">
          {interactive && rollTrayId ? (
            <button
              type="button"
              className="db-free-play-tray-roll"
              onClick={() => {
                submitInteraction(game, "rollTray", { tray: rollTrayId });
              }}
              aria-label="Roll all dice"
            >
              <Dices aria-hidden="true" size={14} />
              <span>Roll</span>
            </button>
          ) : null}
          <ul className="db-free-play-tray-items" aria-label="Dice">
            {trayDice.map((die) => {
              const isSelected =
                interactive &&
                ctx?.selected?.kind === "die" &&
                ctx.selected.id === die.id;
              const isDragging =
                ctx?.dragging?.kind === "die" && ctx.dragging.id === die.id;
              const accentStyle = die.color
                ? ({ "--db-die-accent": die.color } as CSSProperties)
                : undefined;
              return (
                <li
                  key={die.id}
                  className="db-free-play-tray-item"
                  data-dragging={isDragging || undefined}
                  style={accentStyle}
                  onPointerDown={
                    interactive && ctx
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
                            () =>
                              ctx.select(
                                isSelected
                                  ? null
                                  : {
                                      kind: "die",
                                      id: die.id,
                                      fromCardSlot: false,
                                    },
                              ),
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
                    label={`${die.name}${die.value ? `: ${die.value}` : ""}`}
                    selected={isSelected}
                    size="sm"
                    disabled={!interactive}
                  />
                </li>
              );
            })}
          </ul>
          {selectedDie ? (
            <div
              className="db-free-play-die-controls"
              role="group"
              aria-label={`Adjust ${selectedDie.name}`}
            >
              <button
                type="button"
                className="db-free-play-mini-btn"
                onClick={() => {
                  submitInteraction(game, "rollDie", { dieId: selectedDie.id });
                }}
              >
                Roll
              </button>
              <button
                type="button"
                className="db-free-play-mini-btn"
                aria-label="Decrease die value"
                disabled={(selectedDie.value ?? 1) <= 1}
                onClick={() => {
                  const next = Math.max(1, (selectedDie.value ?? 2) - 1);
                  submitInteraction(game, "setDieValue", {
                    dieId: selectedDie.id,
                    value: next,
                  });
                }}
              >
                −
              </button>
              <button
                type="button"
                className="db-free-play-mini-btn"
                aria-label="Increase die value"
                disabled={(selectedDie.value ?? 0) >= selectedDie.sides}
                onClick={() => {
                  const next = Math.min(
                    selectedDie.sides,
                    (selectedDie.value ?? 0) + 1,
                  );
                  submitInteraction(game, "setDieValue", {
                    dieId: selectedDie.id,
                    value: next,
                  });
                }}
              >
                +
              </button>
            </div>
          ) : null}
        </div>
      ) : null}

      {trayTokens.length > 0 ? (
        <div className="db-free-play-tray-group" data-kind="tokens">
          <ul className="db-free-play-tray-items" aria-label="Tokens">
            {trayTokens.map((token) => {
              const isSelected =
                interactive &&
                ctx?.selected?.kind === "piece" &&
                ctx.selected.id === token.id;
              const isDragging =
                ctx?.dragging?.kind === "piece" && ctx.dragging.id === token.id;
              return (
                <li
                  key={token.id}
                  className="db-free-play-tray-item"
                  data-dragging={isDragging || undefined}
                >
                  <button
                    type="button"
                    className="db-free-play-token-btn"
                    aria-label={token.name}
                    aria-pressed={isSelected}
                    disabled={!interactive}
                    onPointerDown={
                      interactive && ctx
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
                              () =>
                                ctx.select(
                                  isSelected
                                    ? null
                                    : {
                                        kind: "piece",
                                        id: token.id,
                                        fromCardSlot: false,
                                      },
                                ),
                            )
                        : undefined
                    }
                  >
                    <FreePlayTokenChip
                      name={token.name}
                      icon={token.icon}
                      color={token.color}
                      size="sm"
                      selected={isSelected}
                    />
                  </button>
                </li>
              );
            })}
          </ul>
        </div>
      ) : null}

      {interactive &&
      placedCount > 0 &&
      trayDice.length === 0 &&
      trayTokens.length === 0 ? (
        <span className="db-free-play-tray-empty-drop">
          <RotateCcw aria-hidden="true" size={12} />
          <span>Drop here to return</span>
        </span>
      ) : null}
    </div>
  );
}

/** Compact shared dice and tokens tray strip rendered above shared table zones. */
export function FreePlayTableTray({
  view,
}: {
  readonly view: FreePlayView | null;
}) {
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
      trayLabel="Shared dice and tokens"
    />
  );
}

/** Compact per-player dice and tokens tray rendered inside a player's seat bar. */
export function FreePlayPlayerTray({
  playerId,
  view,
  interactive,
}: {
  readonly playerId: string;
  readonly view: FreePlayView | null;
  readonly interactive: boolean;
}) {
  const playerDice = (view?.dice ?? []).filter(
    (die) => die.ownerId === playerId,
  );
  const playerTokens = (view?.tokens ?? []).filter(
    (token) => token.ownerId === playerId,
  );
  if (playerDice.length === 0 && playerTokens.length === 0) return null;
  return (
    <TrayStrip
      dice={playerDice}
      tokens={playerTokens}
      interactive={interactive}
      trayLabel="Player dice and tokens"
      compact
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
  const ctx = useContext(FreePlayComponentsContext);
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
            data-slot-full={full ? "true" : undefined}
            data-slot-compatible={compatible ? "true" : undefined}
            data-slot-hover={hovered ? "true" : undefined}
            data-slot-occupied={occupants.length > 0 ? "true" : undefined}
            style={{
              left: `${slot.rect.x * 100}%`,
              top: `${slot.rect.y * 100}%`,
              width: `${slot.rect.width * 100}%`,
              height: `${slot.rect.height * 100}%`,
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
                return (
                  <div
                    key={die.id}
                    role="button"
                    tabIndex={0}
                    aria-label={`${die.name} on ${slot.name ?? slot.id} (click to return)`}
                    className="db-free-play-slot-occupant db-free-play-slot-die"
                    data-dragging={isDragging || undefined}
                    style={
                      die.color
                        ? ({ "--db-die-accent": die.color } as CSSProperties)
                        : undefined
                    }
                    onPointerDown={
                      ctx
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
                              () => ctx.returnComponent(die.id),
                            )
                        : undefined
                    }
                    onKeyDown={
                      ctx
                        ? (event) => {
                            if (event.key === "Enter" || event.key === " ") {
                              event.preventDefault();
                              event.stopPropagation();
                              ctx.returnComponent(die.id);
                            }
                          }
                        : undefined
                    }
                  >
                    <DieSilhouette value={die.value} sides={die.sides} />
                  </div>
                );
              }
              if (occupant.kind === "piece") {
                const token = tokensById.get(occupant.id);
                if (!token) return null;
                const isDragging =
                  ctx?.dragging?.kind === "piece" &&
                  ctx.dragging.id === token.id;
                return (
                  <div
                    key={token.id}
                    role="button"
                    tabIndex={0}
                    className="db-free-play-slot-occupant"
                    data-dragging={isDragging || undefined}
                    aria-label={`${token.name} on ${slot.name ?? slot.id} (click to return)`}
                    onPointerDown={
                      ctx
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
                              () => ctx.returnComponent(token.id),
                            )
                        : undefined
                    }
                    onKeyDown={
                      ctx
                        ? (event) => {
                            if (event.key === "Enter" || event.key === " ") {
                              event.preventDefault();
                              event.stopPropagation();
                              ctx.returnComponent(token.id);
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
