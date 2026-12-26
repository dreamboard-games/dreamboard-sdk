import { useControlPreview } from "./action-preview";
import { useTableMessages } from "../table-locale";
import { useInteractionPresentation } from "../interaction-presentation";
import { useStagedCard, type CardTapMode } from "./table-stage";
import type { TableAction } from "../types";
import type { TableCard } from "../runtime";
import type { SeatCardId } from "@dreamboard-games/sdk";
import type { CardGestureOptions } from "@dreamboard-games/sdk/react";
import {
  useCardGesture,
  useDragOverlay,
  useGame,
  useCardPresentation,
} from "../runtime";
import {
  useContext,
  useId,
  useEffect,
  useState,
  type CSSProperties,
  type ReactNode,
} from "react";
import {
  CardActions,
  getCardActions,
  getCardActionInput,
  getBlockedCardAction,
  ZoneCardActions,
} from "./card-actions";
import { TouchCardPreview, useCardBrowsingContext } from "./card-browsing";
import { CardPreview } from "./card-preview";
import type { CardState } from "./card";
import {
  CardBack,
  backImageOf,
  cardPickup,
  cardSettle,
  dragCopyScale,
  useSnapTick,
} from "./card";
import { motion } from "motion/react";
import { createPortal } from "react-dom";

export interface CardControlProps<G = unknown> extends CardGestureOptions<G> {
  cardId: SeatCardId<G>;
  tapMode?: CardTapMode;
  /** Click-only reference cards stay outside gameplay gestures and shortcuts. */
  clickOnly?: boolean;
  secondTapSubmits?: boolean;
  renderCard(card: TableCard<G>, state: CardState): ReactNode;
  /**
   * Draws the inspected face. Leave out table markers such as damage or
   * exhaustion; defaults to the idle card.
   */
  renderPreview?(card: TableCard<G>): ReactNode;
  getCardLabel?(card: TableCard<G>): string;
  /** Caller-owned selection, for example a batch-selection toolbar. */
  onChooseAction?(route: TableAction<G>): void;
  selection?: {
    readonly selected: boolean;
    readonly active: boolean;
    toggle(): void;
  };
  choosing?: boolean;
  disabled?: boolean;
  style?: CSSProperties;
  className?: string;
  /** Reports the action menu opening and closing, so a hand can hold the card still. */
  onMenuChange?(open: boolean): void;
  /** An action was chosen from the menu, as when a sheet should get out of the way. */
  onAction?(): void;
  /** More actions after the card's own in its menu, such as its pile's. */
  moreActions?: ReactNode;
  /** A hand can position the control and animate its arrival. */
  children?(slot: {
    raised: boolean;
    hovered: boolean;
    anchor: HTMLElement | null;
    control: ReactNode;
  }): ReactNode;
}

/** Taps stage a card within a tabletop, or open its contextual menu on an unbound surface. */
export function CardControl({
  cardId,
  tapMode,
  clickOnly = false,
  secondTapSubmits = false,
  drag,
  dragDirection,
  renderCard,
  renderPreview = (card) => renderCard(card, "idle"),
  getCardLabel,
  choosing = false,
  onChooseAction,
  selection,
  disabled = false,
  style,
  className = "db-hand-card",
  onMenuChange,
  onAction,
  moreActions,
  children,
}: CardControlProps) {
  const text = useTableMessages();
  const { actionLabel } = useInteractionPresentation();
  const staged = useStagedCard();
  const mode = tapMode ?? (staged ? "select" : "menu");
  const origin = useId();
  const request = useControlPreview(cardId);
  const submitting = request.active?.origin === origin;
  const feedback = useGame((game) => game.feedback);
  const presentation = useCardPresentation(cardId);
  const card = presentation.card;
  const browsing = useCardBrowsingContext();
  const gesture = useCardGesture(cardId, { drag, dragDirection });
  const overlay = useDragOverlay();
  const [anchor, setAnchor] = useState<HTMLElement | null>(null);
  const [inspecting, setInspecting] = useState(false);
  const bindings = useContext(ZoneCardActions);
  const [open, setOpen] = useState(false);
  const [shake, setShake] = useState(0);
  const dragging = overlay !== null;
  const perspective = useGame((game) => game.snapshot?.me);
  useEffect(() => {
    setOpen(false);
    setInspecting(false);
  }, [perspective]);
  useEffect(() => {
    if (dragging) {
      setOpen(false);
      setInspecting(false);
    }
  }, [dragging]);
  const copied = !children && overlay?.cardId === cardId;
  useSnapTick(copied && overlay.fit.snapped);
  const menu = open && !dragging;
  useEffect(() => {
    if (!menu) return;
    onMenuChange?.(true);
    return () => onMenuChange?.(false);
  }, [menu, onMenuChange]);
  if (!card) return null;
  const actions = getCardActions(card, bindings);
  const referenceBack =
    clickOnly && !presentation.hidden ? backImageOf(card) : null;
  const preview = presentation.hidden ? (
    <CardBack image={backImageOf(card)} />
  ) : (
    renderPreview(card)
  );
  const selected =
    selection?.selected ||
    card.getIsSelected() ||
    staged?.selected?.id === card.id;
  const raised = selected || (open && card.getIsEligible());
  const state: CardState = raised
    ? "selected"
    : card.getIsEligible()
      ? "eligible"
      : choosing
        ? "dimmed"
        : "idle";
  const face =
    presentation.isPending && presentation.hidden ? (
      <CardBack image={backImageOf(card)} />
    ) : (
      renderCard(card, state)
    );
  const draggedInOverlay = Boolean(
    overlay?.cardIds.includes(cardId) && !presentation.isPending,
  );
  const dragGhost = draggedInOverlay && (overlay?.cardIds.length ?? 0) > 1;
  const control = (
    <button
      {...(clickOnly ? {} : gesture.props)}
      ref={setAnchor}
      type="button"
      className={className}
      disabled={disabled || gesture.isPending || submitting}
      aria-busy={submitting || gesture.isPending || undefined}
      data-pending-tap={submitting || undefined}
      data-pending-move={gesture.isPending || undefined}
      data-drag-ghost={dragGhost || undefined}
      style={{
        ...gesture.props.style,
        ...style,
        ...(draggedInOverlay && !dragGhost ? { visibility: "hidden" } : {}),
      }}
      data-value={card.id}
      data-card={card.id}
      data-action={mode === "inspect" ? "inspect" : "select"}
      data-hovered={(gesture.isActive && !dragging) || undefined}
      data-disabled={
        mode === "inspect" ? undefined : String(!card.getCanSelect())
      }
      aria-haspopup={
        mode === "menu" ? "menu" : mode === "inspect" ? "dialog" : undefined
      }
      aria-expanded={mode === "menu" ? open : undefined}
      aria-pressed={mode === "inspect" ? undefined : selected}
      aria-label={
        (presentation.hidden ? text.faceDownCard : getCardLabel?.(card)) ??
        (card.hidden ? text.faceDownCard : String(card.id))
      }
      data-card-type={presentation.hidden ? undefined : card.view?.cardType}
      data-card-state={state}
      data-shake={shake ? (shake % 2 ? "a" : "b") : undefined}
      onClick={(event) => {
        if (mode === "inspect") {
          feedback.play("button.tap", "tick");
          setInspecting(true);
          return;
        }
        if (selection && (event.shiftKey || selection.active)) {
          selection.toggle();
          return;
        }
        const blocked = getBlockedCardAction(card, bindings);
        const pick = !blocked && actions.length === 1 ? actions[0] : null;
        const input = pick ? getCardActionInput(pick, cardId) : undefined;
        const candidate = {
          id: card.id,
          bindings,
          choose: onChooseAction,
          preview,
        };
        if (mode !== "menu" && (blocked || !actions.length)) {
          setShake((v) => v + 1);
          feedback.play("card.invalid", "error");
          staged?.stage(
            candidate,
            blocked ? text.cardActionBlocked(actionLabel(blocked)) : undefined,
          );
          if (browsing.inSheet) browsing.closeSheet();
          return;
        }
        if (
          pick &&
          input &&
          (input.selectionMode === "many" ||
            mode === "instant" ||
            (mode === "select" && selected && secondTapSubmits))
        ) {
          if (mode !== "menu")
            feedback.play(
              input.selectionMode === "many"
                ? input.getIsSelected(cardId)
                  ? "card.deselect"
                  : "card.select"
                : "card.place",
              "light",
            );
          const choose = () => {
            if (mode !== "menu" && staged && input.selectionMode === "single")
              staged.commit(candidate, pick);
            else if (onChooseAction) onChooseAction(pick);
            else if (
              mode !== "menu" &&
              input.selectionMode === "single" &&
              pick.getInputs().length === 1
            )
              pick.getSubmitHandler({ [input.key]: cardId })();
            else input.getSelectHandler(cardId)();
          };
          // A custom handler can supply its own typed preview.
          if (onChooseAction) choose();
          else request.track(pick.id, origin, choose);
          return;
        }
        if (mode !== "menu" && staged) {
          feedback.play(selected ? "card.deselect" : "card.select", "light");
          staged.stage(selected ? null : candidate);
          if (browsing.inSheet) browsing.closeSheet();
          return;
        }
        setOpen(actions.length ? !open : true);
        // Only a card the game's own actions are meant for, but can't take
        // now, shakes; a card nothing is meant for just opens to inspection.
        if (!open && blocked) setShake((value) => value + 1);
      }}
    >
      {face}
    </button>
  );
  return (
    <>
      {children ? (
        children({
          raised,
          hovered: gesture.isActive && !dragging,
          anchor,
          control,
        })
      ) : (
        <motion.div
          layoutId={staged ? undefined : card.id}
          initial={false}
          transition={cardSettle}
        >
          {control}
        </motion.div>
      )}
      {copied &&
        (!overlay.settling || !overlay.landing) &&
        anchor &&
        createPortal(
          <motion.div
            ref={overlay.ref}
            className="db-drag-overlay"
            data-drag-card={card.id}
          >
            <motion.div
              layoutId={card.id}
              initial={false}
              animate={{ scale: dragCopyScale(overlay.fit) }}
              transition={overlay.fit.scale === null ? cardPickup : cardSettle}
            >
              {overlay.fit.concealed ? (
                <CardBack image={backImageOf(card)} />
              ) : (
                renderCard(card, "selected")
              )}
            </motion.div>
          </motion.div>,
          document.body,
        )}
      {open && !dragging && anchor && (
        <CardActions
          cardId={cardId}
          anchor={anchor}
          onChooseAction={onChooseAction}
          onAction={() => {
            onAction?.();
            if (browsing.inSheet) browsing.closeSheet();
          }}
          onClose={() => setOpen(false)}
          onInspect={() => {
            setOpen(false);
            setInspecting(true);
          }}
        >
          {moreActions}
        </CardActions>
      )}
      {browsing.session &&
        anchor &&
        !dragging &&
        (gesture.isActive || gesture.inspecting === "hold") && (
          <TouchCardPreview
            session={browsing.session}
            anchor={anchor}
            cardId={cardId}
          >
            {preview}
          </TouchCardPreview>
        )}
      {(inspecting ||
        (gesture.inspecting && !browsing.session && !browsing.covered)) && (
        <CardPreview
          via={inspecting ? "action" : gesture.inspecting!}
          reverse={
            referenceBack ? <CardBack image={referenceBack} /> : undefined
          }
          anchor={anchor}
          onClose={() => setInspecting(false)}
        >
          {preview}
        </CardPreview>
      )}
    </>
  );
}
