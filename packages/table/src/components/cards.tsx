import { motion } from "motion/react";
import {
  useCallback,
  useLayoutEffect,
  useRef,
  useState,
  type CSSProperties,
  type ReactNode,
} from "react";
import { createPortal } from "react-dom";

import {
  Card,
  CardBack,
  backImageOf,
  cardPickup,
  cardSettle,
  dragCopyScale,
  useSnapTick,
  type CardState,
} from "./card";
import { CardArrival } from "./card-arrival";
import { cardEntry, useCardMotion } from "./card-motion";
import type { CardAction } from "./card-actions";
import { CardControl } from "./card-control";
import { ImageCard } from "./image-card";
import {
  useGame,
  useDragOverlay,
  type CardDrag,
  type GameCard,
} from "../runtime";

export function cardLabel(card: GameCard) {
  return card.view?.name ?? "Face-down card";
}

/** Hold and Alt/Option inspect the face without table markers. */
function CardArtwork({
  card,
  state,
  layout,
}: {
  card: GameCard;
  state: CardState;
  layout?: boolean;
}) {
  const view = card.view;
  const back = card.hidden ? card.backImage : view?.backImage;
  if (!view)
    return <CardBack image={back} layout={layout} data-card-state={state} />;
  if (view.frontImage)
    return (
      <ImageCard
        src={view.frontImage}
        data-card-type={view.cardType}
        alt={cardLabel(card)}
        state={state}
        layout={layout}
      />
    );
  return (
    <Card
      data-card-type={view.cardType}
      state={state}
      layout={layout}
      className="p-2 text-center text-sm"
    >
      {cardLabel(card)}
    </Card>
  );
}
export function renderPreview(card: GameCard) {
  return <CardArtwork card={card} state="idle" />;
}

export function renderCard(card: GameCard, state: CardState, layout = false) {
  return <CardArtwork card={card} state={state} layout={layout} />;
}

/**
 * The SDK owns the press, hit testing and transaction. A card arriving here,
 * or let go without leaving, flies above the table's clipped zones from where
 * it was last seen.
 */
export function TableCard({
  card,
  arriving,
  selectable = false,
  selecting = false,
  batchDrag,
  layout = true,
  renderCard: renderFace = renderCard,
  moreActions,
  onChooseAction,
}: {
  card: GameCard;
  arriving: boolean;
  selectable?: boolean;
  selecting?: boolean;
  batchDrag?: CardDrag;
  layout?: boolean;
  renderCard?: import("../types").RenderCard<unknown>;
  /** More actions after the card's own, such as its pile's. */
  moreActions?: ReactNode;
  onChooseAction?(action: CardAction): void;
}) {
  const game = useGame();
  const overlay = useDragOverlay();
  const landing = useRef(overlay?.landing);
  landing.current = overlay?.landing;
  const table = useCardMotion();
  const [flight, setFlight] = useState(() =>
    arriving
      ? cardEntry(
          card,
          { zoneId: card.zone, hostId: card.hostId },
          table,
          document,
        )
      : null,
  );
  const land = useCallback(() => setFlight(null), []);
  const release = useCallback(({ x, y, width, height }: DOMRect) => {
    // Confirmed drops already fly through the SDK's pending landing.
    if (!landing.current)
      setFlight({ box: { x, y, width, height, rotate: 0 }, hidden: false });
  }, []);
  return (
    <CardControl
      cardId={card.id}
      onChooseAction={onChooseAction}
      selection={
        selectable
          ? {
              selected: game.cardSelection.cardIds.includes(card.id),
              active: selecting,
              toggle: () => game.cardSelection.toggle(card.id),
            }
          : undefined
      }
      drag={
        batchDrag &&
        game.cardSelection.cardIds.includes(card.id) &&
        game.cardSelection.cardIds.length > 1
          ? batchDrag
          : {}
      }
      disabled={!!flight}
      style={flight ? { visibility: "hidden" } : undefined}
      renderCard={(card, state) => renderFace(card, state, layout)}
      renderPreview={renderPreview}
      getCardLabel={cardLabel}
      className="db-table-table-card"
      moreActions={moreActions}
    >
      {({ anchor, control }) => (
        <>
          {control}
          {overlay?.cardId === card.id &&
          (!overlay.settling || !overlay.landing) &&
          anchor ? (
            <DragCopy
              overlay={overlay}
              width={anchor.offsetWidth}
              onRelease={release}
            >
              {overlay.fit.concealed ? (
                <CardBack image={backImageOf(card)} />
              ) : (
                renderFace(card, "selected")
              )}
              {overlay.cardIds.length > 1 ? (
                <span className="db-table-selection-count">
                  {overlay.cardIds.length} cards
                </span>
              ) : null}
            </DragCopy>
          ) : null}
          {flight && anchor ? (
            <CardArrival
              origin={flight.box}
              landed={flight.landed}
              hidden={flight.hidden}
              back={backImageOf(card)}
              target={anchor}
              destination={placementOf(anchor)}
              rotate={0}
              onComplete={land}
            >
              {renderFace(card, "idle")}
            </CardArrival>
          ) : null}
        </>
      )}
    </CardControl>
  );
}

function placementOf(element: HTMLElement) {
  const { x, y, width, height } = element.getBoundingClientRect();
  return { x, y, width, height, rotate: 0 };
}

/** Follows the pointer, and reports where it was let go as it leaves. */
function DragCopy({
  overlay,
  width,
  onRelease,
  children,
}: {
  overlay: NonNullable<ReturnType<typeof useDragOverlay>>;
  width: number;
  onRelease(box: DOMRect): void;
  children: ReactNode;
}) {
  const copy = useRef<HTMLDivElement>(null);
  useSnapTick(overlay.fit.snapped);
  const follow = overlay.ref;
  const ref = useCallback(
    (element: HTMLDivElement | null) => {
      copy.current = element;
      return follow(element);
    },
    [follow],
  );
  // Removal cleans up effects before it detaches the copy from the page.
  useLayoutEffect(() => {
    const element = copy.current!;
    return () => onRelease(element.getBoundingClientRect());
  }, [onRelease]);
  return createPortal(
    <div
      ref={ref}
      data-drag-card={overlay.cardId}
      className="db-drag-overlay"
      style={{ "--card-w": `${width}px` } as CSSProperties}
    >
      <motion.div
        initial={false}
        animate={{ scale: dragCopyScale(overlay.fit) }}
        transition={overlay.fit.scale === null ? cardPickup : cardSettle}
      >
        {children}
      </motion.div>
    </div>,
    document.body,
  );
}
