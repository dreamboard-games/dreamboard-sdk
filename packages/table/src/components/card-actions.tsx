import { useTableMessages } from "../table-locale";
import { useInteractionPresentation } from "../interaction-presentation";
import { Menu } from "@base-ui/react/menu";
import { ActionContents, ActionMenuItem } from "./action-menu-item";
import { isCardTargetInput } from "@dreamboard-games/sdk";
import {
  ArrowDownToLine,
  Ellipsis,
  Minus,
  Move,
  Play,
  Plus,
  RefreshCw,
  RotateCcw,
  RotateCw,
  ScanEye,
  ShoppingBag,
  Sparkles,
  Trash2,
  Undo2,
  type LucideIcon,
} from "lucide-react";
import {
  useGame,
  useShortcutHints,
  type GameCard as Card,
  type CardId,
} from "../runtime";
import {
  createContext,
  useCallback,
  useContext,
  useRef,
  useState,
  type CSSProperties,
  type ReactNode,
} from "react";
import type { CardActionsLayout, TableZoneProps } from "../types";
import { freePlaySlotId } from "../free-play-slot";
import { hostCollisionPadding } from "./host-insets";

/** The bound game's canonical interaction type. */
export type CardAction = ReturnType<Card["getInteractions"]>[number];

/** Resolve an eligible card-target input, preferring one still awaiting a value. */
export function getCardActionInput(route: CardAction, cardId: CardId) {
  const inputs = route.getInputs().filter(isCardTargetInput);
  const eligible = inputs.filter(
    (input) => !input.getTargetProps(cardId).disabled,
  );
  return eligible.find((input) => !input.getIsReady()) ?? eligible[0];
}

/** The interactions this card can start now, in the game's order. */
export function getCardActions(card: Card, bindings: CardActionBindings) {
  return card
    .getInteractions()
    .filter(
      (route) =>
        route.key !== bindings.reorder?.interaction &&
        route.key !== bindings.insert?.interaction &&
        getCardActionInput(route, card.id),
    );
}
/**
 * The game action that is blocked for this card, as for an
 * unaffordable card in hand. Null when none is meant for it here, as in a
 * discard pile, or when another player holds it.
 */
export function getBlockedCardAction(card: Card, bindings: CardActionBindings) {
  if (card.game.players.getAll().some((p) => p.id === card.hostId && !p.isMe))
    return null;
  const meant = card.game.interactions.list().filter(
    (route) =>
      route.key !== bindings.reorder?.interaction &&
      route.key !== bindings.insert?.interaction &&
      (bindings.isPrimaryCardAction?.(route) ?? true) &&
      route.getInputs().some((input) => {
        const domain = input.getDomain();
        return (
          domain.type === "cardTarget" &&
          (domain.zoneIds?.includes(card.zone) ?? false)
        );
      }),
  );
  if (
    !meant.length ||
    meant.some((route) => getCardActionInput(route, card.id))
  )
    return null;
  // Interaction reasons describe the whole action, such as no legal input.
  return meant[0];
}

type CardActionBindings = Pick<
  TableZoneProps,
  "reorder" | "insert" | "isPrimaryCardAction"
>;
export const ZoneCardActions = createContext<CardActionBindings>({});
export const CardActionsLayoutContext =
  createContext<CardActionsLayout>("menu");

const OVERFLOW_ACTION_IDS = new Set([
  "sendToBack",
  "returnToHand",
  "discard",
  "trash",
]);
const DANGER_ACTION_IDS = new Set(["discard", "trash"]);

const TOOL_ICON_BY_ID: Readonly<Record<string, LucideIcon>> = {
  move: Move,
  flip: RefreshCw,
  rotateLeft: RotateCcw,
  rotateRight: RotateCw,
  exhaust: RotateCw,
  toggleExhaustion: RotateCw,
  sendToBack: ArrowDownToLine,
  returnToHand: Undo2,
  discard: Trash2,
  trash: Trash2,
};

function primaryIconFor(id: string): LucideIcon {
  if (id === "playCard" || id === "play") return Play;
  if (id === "buy") return ShoppingBag;
  return Sparkles;
}

function readAnchorSurfaceVars(anchor: HTMLElement): CSSProperties | undefined {
  if (typeof getComputedStyle !== "function") return undefined;
  const computed = getComputedStyle(anchor);
  const table =
    computed.getPropertyValue("--surface-table").trim() ||
    computed.getPropertyValue("--table").trim();
  const turn = computed.getPropertyValue("--turn").trim();
  if (!table && !turn) return undefined;
  return {
    ...(table ? { "--table": table } : {}),
    ...(turn ? { "--turn": turn } : {}),
  } as CSSProperties;
}

interface CardActionMarker {
  readonly exhausted?: boolean;
  readonly rotation?: number;
  readonly damage?: number;
}

function readCardMarker(card: Card): CardActionMarker | undefined {
  const view = card.game.view as {
    markers?: Readonly<Record<string, readonly CardActionMarker[]>>;
  } | null;
  return view?.markers?.[freePlaySlotId(card.zone, card.hostId)]?.[card.index];
}

function cardMarkerRotation(marker: CardActionMarker | undefined): number {
  if (typeof marker?.rotation === "number") return marker.rotation;
  return marker?.exhausted ? 90 : 0;
}

export interface CardActionsProps {
  cardId: CardId;
  /** The card's own control; the menu opens above it and returns focus to it. */
  anchor: HTMLElement;
  /** Handle selection instead of selecting this card as the interaction input. */
  onChooseAction?(route: CardAction): void;
  /** An action was chosen; the menu then closes. */
  onAction?(): void;
  onClose(): void;
  onInspect?(): void;
  /** More actions after the card's own, such as its pile's. */
  children?: ReactNode;
}
/**
 * A menu of card actions above the card. Free Play tables render a compact
 * floating toolbar with paired rotation/damage controls and overflow; custom
 * games render an equally weighted action menu.
 */
export function CardActions({
  cardId,
  anchor,
  onChooseAction,
  onAction,
  onClose,
  onInspect,
  children,
}: CardActionsProps) {
  const text = useTableMessages();
  const { actionLabel, unavailableReason } = useInteractionPresentation();
  const openingInspection = useRef(false);
  const [overflowOpen, setOverflowOpen] = useState(false);
  // The SDK gesture button is an external anchor, so this menu mounts already open.
  // Focus its first command after Base UI has registered the portalled items.
  const focusMenu = useCallback((node: HTMLDivElement | null) => {
    if (!node) return;
    const frame = requestAnimationFrame(() => {
      node
        .querySelector<HTMLElement>(
          '[role="menuitem"]:not([aria-disabled="true"])',
        )
        ?.focus({ preventScroll: true });
    });
    return () => cancelAnimationFrame(frame);
  }, []);
  const bindings = useContext(ZoneCardActions);
  const layout = useContext(CardActionsLayoutContext);
  const hints = useShortcutHints({ kind: "card", value: cardId });
  const card = useGame((game) => game.cards.find(cardId));
  if (!card) return null;
  const actions = getCardActions(card, bindings);
  const blocked = getBlockedCardAction(card, bindings);
  const keysFor = (action: CardAction) =>
    hints
      .filter(
        (hint) =>
          hint.kind === "interaction" && hint.interaction === action.key,
      )
      .flatMap((hint) => hint.keys);
  const tooltipFor = (label: string, keys: readonly string[]) =>
    keys.length
      ? `${label} (${keys.map((k) => k.toUpperCase()).join(" / ")})`
      : label;

  function choose(action: CardAction) {
    setOverflowOpen(false);
    if (onChooseAction) onChooseAction(action);
    else getCardActionInput(action, cardId)?.getSelectHandler(cardId)();
    onAction?.();
    onClose();
  }

  function handleKeyDownCapture(event: React.KeyboardEvent<HTMLDivElement>) {
    if (event.key === "Escape" && overflowOpen) {
      event.preventDefault();
      event.stopPropagation();
      setOverflowOpen(false);
      return;
    }
    if (
      event.defaultPrevented ||
      event.repeat ||
      event.nativeEvent.isComposing ||
      event.altKey ||
      event.ctrlKey ||
      event.metaKey ||
      event.shiftKey
    )
      return;
    const matching = actions.filter(
      (action) =>
        getCardActionInput(action, cardId) &&
        hints.some(
          (hint) =>
            hint.kind === "interaction" &&
            hint.interaction === action.key &&
            hint.keys.includes(event.key),
        ),
    );
    if (matching.length !== 1) return;
    if (onChooseAction) {
      event.preventDefault();
      event.stopPropagation();
      choose(matching[0]);
      return;
    }
    const pending = card!.game.shortcuts.handle(event.key, {
      kind: "card",
      value: cardId,
    });
    if (!pending) return;
    event.preventDefault();
    event.stopPropagation();
    onAction?.();
    onClose();
    void pending
      .then((result) => {
        if (result.kind === "interaction" && !result.result.accepted)
          card!.game.getOptions().onError?.(
            new Error(result.result.message ?? result.result.errorCode, {
              cause: result.result,
            }),
          );
      })
      .catch((error) => card!.game.getOptions().onError?.(error));
  }

  if (layout === "toolbar") {
    const marker = readCardMarker(card);
    const rotation = ((cardMarkerRotation(marker) % 360) + 360) % 360;
    const damage = marker?.damage ?? 0;
    const surfaceVars = readAnchorSurfaceVars(anchor);

    const rotateLeft = actions.find((a) => a.id === "rotateLeft");
    const rotateRight = actions.find((a) => a.id === "rotateRight");
    const hasRotatePair = Boolean(rotateLeft && rotateRight);
    const addDamage = actions.find((a) => a.id === "addDamage");
    const removeDamage = actions.find((a) => a.id === "removeDamage");
    const hasDamageGroup = Boolean(addDamage || removeDamage);

    const groupedIds = new Set<string>();
    if (hasRotatePair) {
      groupedIds.add("rotateLeft");
      groupedIds.add("rotateRight");
    }
    if (hasDamageGroup) {
      groupedIds.add("addDamage");
      groupedIds.add("removeDamage");
    }

    const ungrouped = actions.filter((a) => !groupedIds.has(a.id));
    const primaryActions = ungrouped.filter(
      (a) =>
        (bindings.isPrimaryCardAction?.(a) ?? false) &&
        !OVERFLOW_ACTION_IDS.has(a.id),
    );
    const candidateOverflow = ungrouped.filter((a) =>
      OVERFLOW_ACTION_IDS.has(a.id),
    );
    const mainActions = ungrouped.filter(
      (a) => !primaryActions.includes(a) && !candidateOverflow.includes(a),
    );

    const coreControlCount =
      primaryActions.length +
      mainActions.length +
      (hasRotatePair ? 1 : 0) +
      (hasDamageGroup ? 1 : 0);
    const useOverflow =
      (candidateOverflow.length > 0 || Boolean(children)) &&
      coreControlCount >= 2;
    const inlineActions = useOverflow
      ? mainActions
      : [...mainActions, ...candidateOverflow];
    const overflowActions = useOverflow ? candidateOverflow : [];
    const hasBeforeInspect =
      primaryActions.length > 0 ||
      inlineActions.length > 0 ||
      hasRotatePair ||
      hasDamageGroup;

    return (
      <Menu.Root
        open
        modal={false}
        onOpenChange={(open, details) => {
          if (
            !open &&
            !(
              details.reason === "outside-press" &&
              details.event.target instanceof Node &&
              anchor.contains(details.event.target)
            )
          ) {
            setOverflowOpen(false);
            onClose();
          }
        }}
      >
        <Menu.Portal>
          <Menu.Positioner
            anchor={anchor}
            side="top"
            sideOffset={10}
            collisionPadding={hostCollisionPadding()}
            className="z-50"
          >
            <Menu.Popup
              ref={focusMenu}
              finalFocus={() => (openingInspection.current ? false : anchor)}
              aria-label={text.cardActions}
              className="db-card-actions db-action-menu db-card-toolbar"
              data-layout="toolbar"
              style={surfaceVars}
              onKeyDownCapture={handleKeyDownCapture}
            >
              {blocked ? (
                <p role="status" className="db-card-toolbar-status">
                  {text.cardActionBlocked(actionLabel(blocked))}
                </p>
              ) : null}
              <div className="db-card-toolbar-row">
                {primaryActions.map((action) => {
                  const label = actionLabel(action);
                  const keys = keysFor(action);
                  const Icon = primaryIconFor(action.id);
                  return (
                    <Menu.Item
                      key={action.key}
                      label={label}
                      aria-label={label}
                      title={tooltipFor(label, keys)}
                      className="db-action-menu-item db-toolbar-primary"
                      data-action="card-action"
                      data-interaction={action.key}
                      aria-keyshortcuts={keys.join(" ") || undefined}
                      onClick={() => choose(action)}
                    >
                      <Icon size={14} strokeWidth={2.2} aria-hidden="true" />
                      <span>{label}</span>
                    </Menu.Item>
                  );
                })}
                {primaryActions.length > 0 &&
                (inlineActions.length > 0 || hasRotatePair) ? (
                  <span className="db-toolbar-divider" aria-hidden="true" />
                ) : null}

                {inlineActions.map((action) => {
                  const label = actionLabel(action);
                  const keys = keysFor(action);
                  const isExhaust =
                    action.id === "exhaust" || action.id === "toggleExhaustion";
                  const Icon = TOOL_ICON_BY_ID[action.id] ?? Sparkles;
                  const caption = isExhaust
                    ? marker?.exhausted
                      ? text.ready
                      : text.exhaust
                    : label;
                  return (
                    <Menu.Item
                      key={action.key}
                      label={label}
                      aria-label={label}
                      title={tooltipFor(label, keys)}
                      className="db-action-menu-item db-toolbar-item"
                      data-action="card-action"
                      data-interaction={action.key}
                      data-tone={
                        DANGER_ACTION_IDS.has(action.id) ? "danger" : undefined
                      }
                      aria-keyshortcuts={keys.join(" ") || undefined}
                      onClick={() => choose(action)}
                    >
                      <Icon size={17} strokeWidth={1.85} aria-hidden="true" />
                      <span className="db-toolbar-caption">{caption}</span>
                    </Menu.Item>
                  );
                })}

                {hasRotatePair && rotateLeft && rotateRight ? (
                  <div
                    role="group"
                    aria-label={text.rotate}
                    className="db-toolbar-group"
                  >
                    <div className="db-toolbar-pair">
                      <Menu.Item
                        label={actionLabel(rotateLeft)}
                        aria-label={actionLabel(rotateLeft)}
                        title={tooltipFor(
                          actionLabel(rotateLeft),
                          keysFor(rotateLeft),
                        )}
                        className="db-action-menu-item db-toolbar-mini"
                        data-action="card-action"
                        data-interaction={rotateLeft.key}
                        aria-keyshortcuts={
                          keysFor(rotateLeft).join(" ") || undefined
                        }
                        onClick={() => choose(rotateLeft)}
                      >
                        <RotateCcw
                          size={15}
                          strokeWidth={1.9}
                          aria-hidden="true"
                        />
                      </Menu.Item>
                      <Menu.Item
                        label={actionLabel(rotateRight)}
                        aria-label={actionLabel(rotateRight)}
                        title={tooltipFor(
                          actionLabel(rotateRight),
                          keysFor(rotateRight),
                        )}
                        className="db-action-menu-item db-toolbar-mini"
                        data-action="card-action"
                        data-interaction={rotateRight.key}
                        aria-keyshortcuts={
                          keysFor(rotateRight).join(" ") || undefined
                        }
                        onClick={() => choose(rotateRight)}
                      >
                        <RotateCw
                          size={15}
                          strokeWidth={1.9}
                          aria-hidden="true"
                        />
                      </Menu.Item>
                    </div>
                    <span className="db-toolbar-caption" aria-hidden="true">
                      {rotation ? `${text.rotate} · ${rotation}°` : text.rotate}
                    </span>
                  </div>
                ) : null}

                {hasDamageGroup ? (
                  <>
                    {primaryActions.length > 0 ||
                    inlineActions.length > 0 ||
                    hasRotatePair ? (
                      <span className="db-toolbar-divider" aria-hidden="true" />
                    ) : null}
                    <div
                      role="group"
                      aria-label={text.damage}
                      className="db-toolbar-group"
                    >
                      <div className="db-toolbar-pair">
                        {removeDamage ? (
                          <Menu.Item
                            label={actionLabel(removeDamage)}
                            aria-label={actionLabel(removeDamage)}
                            disabled={damage <= 0}
                            title={tooltipFor(
                              actionLabel(removeDamage),
                              keysFor(removeDamage),
                            )}
                            className="db-action-menu-item db-toolbar-mini"
                            data-action="card-action"
                            data-interaction={removeDamage.key}
                            aria-keyshortcuts={
                              keysFor(removeDamage).join(" ") || undefined
                            }
                            onClick={() => choose(removeDamage)}
                          >
                            <Minus
                              size={14}
                              strokeWidth={2.2}
                              aria-hidden="true"
                            />
                          </Menu.Item>
                        ) : (
                          <button
                            type="button"
                            disabled
                            className="db-toolbar-mini"
                            aria-label={text.decrease(text.damage)}
                          >
                            <Minus
                              size={14}
                              strokeWidth={2.2}
                              aria-hidden="true"
                            />
                          </button>
                        )}
                        <span
                          className="db-toolbar-count"
                          data-nonzero={damage > 0 || undefined}
                          aria-hidden="true"
                        >
                          {damage}
                        </span>
                        {addDamage ? (
                          <Menu.Item
                            label={actionLabel(addDamage)}
                            aria-label={actionLabel(addDamage)}
                            title={tooltipFor(
                              actionLabel(addDamage),
                              keysFor(addDamage),
                            )}
                            className="db-action-menu-item db-toolbar-mini"
                            data-action="card-action"
                            data-interaction={addDamage.key}
                            aria-keyshortcuts={
                              keysFor(addDamage).join(" ") || undefined
                            }
                            onClick={() => choose(addDamage)}
                          >
                            <Plus
                              size={14}
                              strokeWidth={2.2}
                              aria-hidden="true"
                            />
                          </Menu.Item>
                        ) : (
                          <button
                            type="button"
                            disabled
                            className="db-toolbar-mini"
                            aria-label={text.increase(text.damage)}
                          >
                            <Plus
                              size={14}
                              strokeWidth={2.2}
                              aria-hidden="true"
                            />
                          </button>
                        )}
                      </div>
                      <span className="db-toolbar-caption" aria-hidden="true">
                        {text.damage}
                      </span>
                    </div>
                  </>
                ) : null}

                {onInspect && hasBeforeInspect ? (
                  <span className="db-toolbar-divider" aria-hidden="true" />
                ) : null}

                {onInspect ? (
                  <Menu.Item
                    label={text.inspectCard}
                    aria-label={text.inspectCard}
                    title={text.inspectCard}
                    className="db-action-menu-item db-toolbar-item"
                    onClick={() => {
                      openingInspection.current = true;
                      onInspect();
                    }}
                  >
                    <ScanEye size={17} strokeWidth={1.85} aria-hidden="true" />
                    <span className="db-toolbar-caption">
                      {text.inspectShort}
                    </span>
                  </Menu.Item>
                ) : null}

                {useOverflow ? (
                  <div className="db-toolbar-overflow-anchor">
                    <button
                      type="button"
                      className="db-toolbar-item"
                      aria-haspopup="menu"
                      aria-expanded={overflowOpen}
                      aria-label={text.moreActions}
                      title={text.moreActions}
                      data-active={overflowOpen || undefined}
                      onClick={(event) => {
                        event.stopPropagation();
                        setOverflowOpen((open) => !open);
                      }}
                    >
                      <Ellipsis
                        size={17}
                        strokeWidth={1.85}
                        aria-hidden="true"
                      />
                      <span className="db-toolbar-caption" aria-hidden="true">
                        {text.more}
                      </span>
                    </button>
                    {overflowOpen ? (
                      <div
                        className="db-toolbar-overflow"
                        role="group"
                        aria-label={text.moreActions}
                      >
                        {overflowActions.map((action) => {
                          const label = actionLabel(action);
                          const keys = keysFor(action);
                          const Icon = TOOL_ICON_BY_ID[action.id];
                          return (
                            <ActionMenuItem
                              key={action.key}
                              label={label}
                              data-action="card-action"
                              data-interaction={action.key}
                              data-tone={
                                DANGER_ACTION_IDS.has(action.id)
                                  ? "danger"
                                  : undefined
                              }
                              aria-keyshortcuts={keys.join(" ") || undefined}
                              onClick={() => choose(action)}
                            >
                              <ActionContents
                                icon={Icon}
                                label={label}
                                keys={keys}
                              />
                            </ActionMenuItem>
                          );
                        })}
                        {children}
                      </div>
                    ) : null}
                  </div>
                ) : (
                  children
                )}
              </div>
            </Menu.Popup>
          </Menu.Positioner>
        </Menu.Portal>
      </Menu.Root>
    );
  }

  return (
    <Menu.Root
      open
      modal={false}
      onOpenChange={(open, details) => {
        // Pressing the card again toggles the menu through the card itself.
        if (
          !open &&
          !(
            details.reason === "outside-press" &&
            details.event.target instanceof Node &&
            anchor.contains(details.event.target)
          )
        )
          onClose();
      }}
    >
      <Menu.Portal>
        <Menu.Positioner
          anchor={anchor}
          side="top"
          sideOffset={10}
          collisionPadding={hostCollisionPadding()}
          className="z-50"
        >
          <Menu.Popup
            ref={focusMenu}
            finalFocus={() => (openingInspection.current ? false : anchor)}
            aria-label={text.cardActions}
            className="db-card-actions db-action-menu"
            onKeyDownCapture={handleKeyDownCapture}
          >
            <Menu.Arrow className="db-card-action-arrow" />
            {blocked ? (
              <p role="status" className="m-0 px-2 py-1 text-sm">
                {text.cardActionBlocked(actionLabel(blocked))}
              </p>
            ) : null}
            {actions.map((action) => (
              <ActionMenuItem
                key={action.key}
                label={actionLabel(action)}
                disabled={!getCardActionInput(action, cardId)}
                title={
                  !getCardActionInput(action, cardId)
                    ? unavailableReason(action)
                    : undefined
                }
                data-action="card-action"
                data-interaction={action.key}
                aria-keyshortcuts={keysFor(action).join(" ") || undefined}
                onClick={() => choose(action)}
              >
                <ActionContents
                  label={actionLabel(action)}
                  keys={keysFor(action)}
                />
              </ActionMenuItem>
            ))}
            {onInspect && (
              <ActionMenuItem
                label={text.inspectCard}
                onClick={() => {
                  openingInspection.current = true;
                  onInspect();
                }}
              >
                <ActionContents icon={ScanEye} label={text.inspectCard} />
              </ActionMenuItem>
            )}
            {children}
          </Menu.Popup>
        </Menu.Positioner>
      </Menu.Portal>
    </Menu.Root>
  );
}
