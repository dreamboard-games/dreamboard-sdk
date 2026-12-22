import { freePlayErrors } from "../free-play-messages";
import { useTablePresentation } from "../table-locale";
import { useInteractionPresentation } from "../interaction-presentation";
import {
  CardDiscard,
  CardFlip,
  CardPlay,
  CardsReturn,
  CardsUnder,
} from "./card-action-icons";
import { Menu } from "@base-ui/react/menu";
import { ActionContents, ActionMenuItem } from "./action-menu-item";
import { isCardTargetInput } from "@dreamboard-games/sdk";
import {
  CopyMinus,
  CopyPlus,
  Ellipsis,
  Minus,
  Move,
  RectangleHorizontal,
  RectangleVertical,
  Plus,
  RotateCcw,
  RotateCw,
  ScanEye,
  ShoppingBag,
  Sparkles,
  Trash2,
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
  Fragment,
  useCallback,
  useContext,
  useRef,
  type CSSProperties,
  type ReactNode,
} from "react";
import {
  TableActionsContext,
  ToolbarContents,
  tooltipFor,
} from "./action-surface";
import type { TableZoneProps } from "../types";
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

/**
 * The interactions this card can start now, in the game's order. While a move
 * is on its way nothing can start; `offered` still lists what the card had.
 */
export function getCardActions(
  card: Card,
  bindings: CardActionBindings,
  offered = false,
) {
  return card
    .getInteractions()
    .filter(
      (route) =>
        route.key !== bindings.reorder?.interaction &&
        route.key !== bindings.insert?.interaction &&
        (offered
          ? route.getIsAvailable() &&
            route
              .getInputs()
              .some(
                (input) =>
                  isCardTargetInput(input) && input.getIsEligible(card.id),
              )
          : getCardActionInput(route, card.id)),
    );
}

export function isSubmitting(game: Card["game"]) {
  return game.interactions
    .list()
    .some((route) => route.getStatus() === "submitting");
}

/** Players often change damage and counters several times in a row. */
const STEPPER_TOOLS = new Set([
  "addDamage",
  "removeDamage",
  "addCounter",
  "removeCounter",
]);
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
const OVERFLOW_ACTION_IDS = new Set([
  "createCopy",
  "removeCopy",
  "sendToBack",
  "returnToHand",
  "discard",
  "trash",
]);
// Battler targets one card at a time. Keep its interaction keys and input
// contracts intact while presenting the same tools as the multi-card actions.
export function cardToolId(id: string) {
  if (id === "toggleExhaustion") return "exhaust";
  if (id === "damageCard") return "addDamage";
  if (id === "healCard") return "removeDamage";
  return id;
}

const TOOL_ICON_BY_ID: Readonly<Record<string, LucideIcon>> = {
  move: Move,
  flip: CardFlip,
  rotateLeft: RotateCcw,
  rotateRight: RotateCw,
  exhaust: RectangleHorizontal,
  sendToBack: CardsUnder,
  returnToHand: CardsReturn,
  discard: CardDiscard,
  trash: Trash2,
  createCopy: CopyPlus,
  removeCopy: CopyMinus,
};

export function cardToolIcon(id: string, exhausted = false) {
  if (id === "exhaust" && exhausted) return RectangleVertical;
  return TOOL_ICON_BY_ID[id] ?? Sparkles;
}

function primaryIconFor(id: string): LucideIcon {
  if (id === "playCard" || id === "play") return CardPlay;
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
  readonly counters?: number;
}

export function readCardMarker(card: Card): CardActionMarker | undefined {
  const view = card.game.view as {
    markers?: Readonly<Record<string, readonly CardActionMarker[]>>;
  } | null;
  return view?.markers?.[freePlaySlotId(card.zone, card.hostId)]?.[card.index];
}

function cardMarkerRotation(marker: CardActionMarker | undefined): number {
  if (typeof marker?.rotation === "number") return marker.rotation;
  return marker?.exhausted ? 90 : 0;
}

export function useCardShortcutKeys(cardId: CardId | undefined) {
  const hints = useShortcutHints(
    cardId === undefined ? null : { kind: "card", value: cardId },
  );
  return (action: CardAction) =>
    hints.flatMap((hint) =>
      hint.kind === "interaction" && hint.interaction === action.key
        ? hint.keys
        : [],
    );
}

export interface CardActionsProps {
  cardId: CardId;
  /** The card's own control; the menu opens above it and returns focus to it. */
  anchor: HTMLElement;
  /** Handle selection instead of selecting this card as the interaction input. */
  onChooseAction?(route: CardAction): void;
  /** An action was chosen; the menu then closes. Damage and counters keep it open. */
  onAction?(): void;
  onClose(): void;
  onInspect?(): void;
  /** More actions after the card's own, such as its pile's. */
  children?: ReactNode;
}
/**
 * A menu of card actions above the card. Free Play tables render a compact
 * floating toolbar with rotation, damage and counter controls and overflow; custom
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
  const { locale, messages: text } = useTablePresentation();
  const { actionLabel, unavailableReason } = useInteractionPresentation();
  const openingInspection = useRef(false);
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
  const { layout } = useContext(TableActionsContext);
  const keysFor = useCardShortcutKeys(cardId);
  const card = useGame((game) => game.cards.find(cardId));
  if (!card) return null;
  const submitting = isSubmitting(card.game);
  const actions = getCardActions(card, bindings, submitting);
  const blocked = submitting ? null : getBlockedCardAction(card, bindings);
  const copiesUsed =
    (card.game.view as { copiesLeft?: number } | null)?.copiesLeft === 0;
  const outOfCopies = (action: CardAction) =>
    copiesUsed && action.id === "createCopy";
  const notice = blocked
    ? text.cardActionBlocked(actionLabel(blocked))
    : actions.some(outOfCopies)
      ? freePlayErrors.copyLimit[locale]
      : undefined;
  function choose(action: CardAction) {
    if (onChooseAction) onChooseAction(action);
    else getCardActionInput(action, cardId)?.getSelectHandler(cardId)();
    closeAfter(action);
  }

  // A tool that still needs another input closes, so the player can give it.
  function closeAfter(action: CardAction) {
    if (
      layout === "toolbar" &&
      action.getInputs().length === 1 &&
      STEPPER_TOOLS.has(cardToolId(action.id))
    )
      return;
    onAction?.();
    onClose();
  }

  function handleKeyDownCapture(event: React.KeyboardEvent<HTMLDivElement>) {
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
        keysFor(action).includes(event.key),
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
    closeAfter(matching[0]);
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
    const surfaceVars = readAnchorSurfaceVars(anchor);

    const rotateLeft = actions.find((a) => a.id === "rotateLeft");
    const rotateRight = actions.find((a) => a.id === "rotateRight");
    const hasRotatePair = Boolean(rotateLeft && rotateRight);
    const byTool = (tool: string) =>
      actions.find((a) => cardToolId(a.id) === tool);
    const steppers = [
      {
        id: "damage",
        label: text.damage,
        count: marker?.damage ?? 0,
        add: byTool("addDamage"),
        remove: byTool("removeDamage"),
      },
      {
        id: "counters",
        label: text.cardCounters,
        count: marker?.counters ?? 0,
        add: byTool("addCounter"),
        remove: byTool("removeCounter"),
      },
    ].filter(({ add, remove }) => add || remove);

    const groupedIds = new Set<string>();
    if (hasRotatePair) {
      groupedIds.add("rotateLeft");
      groupedIds.add("rotateRight");
    }
    for (const { add, remove } of steppers) {
      if (add) groupedIds.add(cardToolId(add.id));
      if (remove) groupedIds.add(cardToolId(remove.id));
    }

    const ungrouped = actions.filter((a) => !groupedIds.has(cardToolId(a.id)));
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
      steppers.length;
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
      steppers.length > 0;

    const stepButton = (
      action: CardAction | undefined,
      Icon: LucideIcon,
      missingLabel: string,
      disabled = false,
    ) => {
      const label = action ? actionLabel(action) : missingLabel;
      const keys = action ? keysFor(action) : [];
      return (
        <Menu.Item
          label={label}
          aria-label={label}
          disabled={!action || disabled}
          closeOnClick={false}
          title={tooltipFor(label, keys)}
          className="db-action-menu-item db-toolbar-mini"
          data-action="card-action"
          data-interaction={action?.key}
          aria-keyshortcuts={keys.join(" ") || undefined}
          onClick={() => action && choose(action)}
        >
          <Icon size={14} strokeWidth={2.2} aria-hidden="true" />
        </Menu.Item>
      );
    };

    return (
      <Menu.Root
        open
        modal={false}
        onOpenChange={(open, details) => {
          // With an external card anchor, Base UI reports More as a sibling.
          // Keep this root mounted while its submenu opens.
          if (details.reason === "sibling-open") {
            details.cancel();
            return;
          }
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
              className="db-action-surface db-card-toolbar"
              data-layout="toolbar"
              style={surfaceVars}
              onKeyDownCapture={handleKeyDownCapture}
            >
              {notice ? (
                <p role="status" className="db-card-toolbar-status">
                  {notice}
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
                  const tool = cardToolId(action.id);
                  const Icon = cardToolIcon(tool, marker?.exhausted);
                  const caption =
                    tool === "exhaust"
                      ? marker?.exhausted
                        ? text.ready
                        : text.exhaust
                      : label;
                  return (
                    <Menu.Item
                      key={action.key}
                      label={caption}
                      aria-label={caption}
                      title={tooltipFor(caption, keys)}
                      disabled={outOfCopies(action)}
                      className="db-action-menu-item db-toolbar-item"
                      data-action="card-action"
                      data-interaction={action.key}
                      data-tone={action.id === "trash" ? "danger" : undefined}
                      aria-keyshortcuts={keys.join(" ") || undefined}
                      onClick={() => choose(action)}
                    >
                      <ToolbarContents icon={Icon} label={caption} />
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

                {steppers.map((stepper, index) => (
                  <Fragment key={stepper.id}>
                    {index > 0 ||
                    primaryActions.length > 0 ||
                    inlineActions.length > 0 ||
                    hasRotatePair ? (
                      <span className="db-toolbar-divider" aria-hidden="true" />
                    ) : null}
                    <div
                      role="group"
                      aria-label={stepper.label}
                      className="db-toolbar-group"
                    >
                      <div className="db-toolbar-pair">
                        {stepButton(
                          stepper.remove,
                          Minus,
                          text.decrease(stepper.label),
                          stepper.count <= 0,
                        )}
                        <span
                          className="db-toolbar-count"
                          data-count={stepper.id}
                          data-nonzero={stepper.count > 0 || undefined}
                          aria-hidden="true"
                        >
                          {stepper.count}
                        </span>
                        {stepButton(
                          stepper.add,
                          Plus,
                          text.increase(stepper.label),
                        )}
                      </div>
                      <span className="db-toolbar-caption" aria-hidden="true">
                        {stepper.label}
                      </span>
                    </div>
                  </Fragment>
                ))}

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
                    <ToolbarContents icon={ScanEye} label={text.inspectShort} />
                  </Menu.Item>
                ) : null}

                {useOverflow ? (
                  <Menu.SubmenuRoot>
                    <Menu.SubmenuTrigger
                      className="db-action-menu-item db-toolbar-item"
                      aria-label={text.moreActions}
                      title={text.moreActions}
                    >
                      <ToolbarContents icon={Ellipsis} label={text.more} />
                    </Menu.SubmenuTrigger>
                    <Menu.Portal>
                      <Menu.Positioner
                        side="bottom"
                        align="end"
                        sideOffset={8}
                        collisionPadding={hostCollisionPadding()}
                        className="z-50"
                      >
                        <Menu.Popup
                          className="db-action-surface db-toolbar-overflow"
                          aria-label={text.moreActions}
                          style={surfaceVars}
                        >
                          {overflowActions.map((action) => {
                            const label = actionLabel(action);
                            const keys = keysFor(action);
                            const Icon = cardToolIcon(action.id);
                            return (
                              <ActionMenuItem
                                key={action.key}
                                label={label}
                                disabled={outOfCopies(action)}
                                data-action="card-action"
                                data-interaction={action.key}
                                data-tone={
                                  action.id === "trash" ? "danger" : undefined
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
                        </Menu.Popup>
                      </Menu.Positioner>
                    </Menu.Portal>
                  </Menu.SubmenuRoot>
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
            {notice ? (
              <p role="status" className="m-0 px-2 py-1 text-sm">
                {notice}
              </p>
            ) : null}
            {actions.map((action) => (
              <ActionMenuItem
                key={action.key}
                label={actionLabel(action)}
                disabled={
                  outOfCopies(action) || !getCardActionInput(action, cardId)
                }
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
