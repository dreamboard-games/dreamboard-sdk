import { useTableMessages } from "../table-locale";
import { useInteractionPresentation } from "../interaction-presentation";
import { Menu } from "@base-ui/react/menu";
import { ActionContents, ActionMenuItem } from "./action-menu-item";
import { isCardTargetInput } from "@dreamboard-games/sdk";
import { ScanEye } from "lucide-react";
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
  type ReactNode,
} from "react";
import type { TableZoneProps } from "../types";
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
 * A menu of equally weighted card actions above the card. Choosing one selects the card for that interaction, which submits
 * it when the interaction commits on its own. A card the game's own actions
 * can't take now says why above the rest.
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
  const hints = useShortcutHints({ kind: "card", value: cardId });
  const card = useGame((game) => game.cards.find(cardId));
  if (!card) return null;
  const actions = getCardActions(card, bindings);
  const blocked = getBlockedCardAction(card, bindings);
  function choose(action: CardAction) {
    if (onChooseAction) onChooseAction(action);
    else getCardActionInput(action, cardId)?.getSelectHandler(cardId)();
    onAction?.();
    onClose();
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
            onKeyDownCapture={(event) => {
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
              const pending = card.game.shortcuts.handle(event.key, {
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
                    card.game
                      .getOptions()
                      .onError?.(
                        new Error(
                          result.result.message ?? result.result.errorCode,
                          { cause: result.result },
                        ),
                      );
                })
                .catch((error) => card.game.getOptions().onError?.(error));
            }}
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
                aria-keyshortcuts={
                  hints
                    .filter(
                      (hint) =>
                        hint.kind === "interaction" &&
                        hint.interaction === action.key,
                    )
                    .flatMap((hint) => hint.keys)
                    .join(" ") || undefined
                }
                onClick={() => choose(action)}
              >
                <ActionContents
                  label={actionLabel(action)}
                  keys={hints
                    .filter(
                      (hint) =>
                        hint.kind === "interaction" &&
                        hint.interaction === action.key,
                    )
                    .flatMap((hint) => hint.keys)}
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
