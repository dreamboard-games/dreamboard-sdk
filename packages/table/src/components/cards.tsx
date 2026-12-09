import { useTableMessages } from "../table-locale";
import { motion } from "motion/react";
import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type CSSProperties,
  type ReactNode,
  type RefObject,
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

export function cardLabel(card: GameCard, fallback: string) {
  return card.view?.name ?? fallback;
}

function CardArtwork({
  card,
  state,
  layout,
}: {
  card: GameCard;
  state: CardState;
  layout?: boolean;
}) {
  const text = useTableMessages();
  const view = card.view;
  const back = card.hidden ? card.backImage : view?.backImage;
  if (!view)
    return <CardBack image={back} layout={layout} data-card-state={state} />;
  if (view.frontImage)
    return (
      <ImageCard
        src={view.frontImage}
        data-card-type={view.cardType}
        alt={cardLabel(card, text.faceDownCard)}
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
      {cardLabel(card, text.faceDownCard)}
    </Card>
  );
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
  renderPreview = (card) => renderFace(card, "idle", false),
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
  renderPreview?: import("../types").TableZoneProps["renderPreview"];
  /** More actions after the card's own, such as its pile's. */
  moreActions?: ReactNode;
  onChooseAction?(action: CardAction): void;
}) {
  const text = useTableMessages();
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
  const trailingCards =
    overlay?.cardId === card.id && overlay.cardIds.length > 1
      ? overlay.cardIds
          .filter((id) => id !== card.id)
          .slice(0, 2)
          .map((id) => game.cards.find(id))
          .filter((entry): entry is GameCard => entry !== undefined)
      : [];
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
      getCardLabel={(card) => cardLabel(card, text.faceDownCard)}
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
              trailing={trailingCards.map((entry, index) => ({
                id: entry.id,
                depth: index + 1,
                node: overlay.fit.concealed ? (
                  <CardBack image={backImageOf(entry)} />
                ) : (
                  renderFace(entry, "idle", false)
                ),
              }))}
            >
              {overlay.fit.concealed ? (
                <CardBack image={backImageOf(card)} />
              ) : (
                renderFace(card, "selected")
              )}
              {overlay.cardIds.length > 1 ? (
                <span className="db-table-selection-count">
                  {overlay.cardIds.length}
                  <span className="sr-only"> cards</span>
                </span>
              ) : null}
            </DragCopy>
          ) : null}
          {flight && anchor ? (
            <CardArrival
              cue={
                flight.dragOwnsSound
                  ? undefined
                  : flight.hidden
                    ? "card.flip"
                    : "card.place"
              }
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

/** Subtle pointer-velocity lag for cards trailing beneath a dragged stack. */
function useVelocityLag(
  targetRef: RefObject<HTMLDivElement | null>,
  enabled: boolean,
) {
  useEffect(() => {
    const element = targetRef.current;
    if (!element) return;
    const clear = () => {
      element.style.removeProperty("--drag-lag-x");
      element.style.removeProperty("--drag-lag-y");
      element.style.removeProperty("--drag-lag-rot");
    };
    if (!enabled || matchMedia("(prefers-reduced-motion: reduce)").matches) {
      clear();
      return;
    }
    let lastX: number | null = null;
    let lastY: number | null = null;
    let targetX = 0;
    let targetY = 0;
    let curX = 0;
    let curY = 0;
    let raf = 0;
    const clamp = (value: number, max: number) =>
      Math.max(-max, Math.min(max, value));
    const tick = () => {
      curX += (targetX - curX) * 0.22;
      curY += (targetY - curY) * 0.22;
      targetX *= 0.78;
      targetY *= 0.78;
      element.style.setProperty("--drag-lag-x", `${curX.toFixed(2)}px`);
      element.style.setProperty("--drag-lag-y", `${curY.toFixed(2)}px`);
      element.style.setProperty(
        "--drag-lag-rot",
        `${clamp(curX * 0.45, 6).toFixed(2)}deg`,
      );
      if (
        Math.abs(curX) > 0.08 ||
        Math.abs(curY) > 0.08 ||
        Math.abs(targetX) > 0.08 ||
        Math.abs(targetY) > 0.08
      ) {
        raf = requestAnimationFrame(tick);
      } else {
        raf = 0;
        clear();
      }
    };
    const onMove = (event: PointerEvent) => {
      if (lastX !== null && lastY !== null) {
        const dx = event.clientX - lastX;
        const dy = event.clientY - lastY;
        targetX = clamp(targetX - dx * 0.45, 13);
        targetY = clamp(targetY - dy * 0.45, 10);
        if (!raf) raf = requestAnimationFrame(tick);
      }
      lastX = event.clientX;
      lastY = event.clientY;
    };
    window.addEventListener("pointermove", onMove, { passive: true });
    return () => {
      window.removeEventListener("pointermove", onMove);
      if (raf) cancelAnimationFrame(raf);
      clear();
    };
  }, [targetRef, enabled]);
}

/** Follows the pointer, and reports where it was let go as it leaves. */
function DragCopy({
  overlay,
  width,
  onRelease,
  trailing = [],
  children,
}: {
  overlay: NonNullable<ReturnType<typeof useDragOverlay>>;
  width: number;
  onRelease(box: DOMRect): void;
  trailing?: readonly {
    readonly id: string;
    readonly depth: number;
    readonly node: ReactNode;
  }[];
  children: ReactNode;
}) {
  const copy = useRef<HTMLDivElement>(null);
  const stack = useRef<HTMLDivElement>(null);
  useSnapTick(overlay.fit.snapped);
  useVelocityLag(stack, trailing.length > 0 && !overlay.fit.snapped);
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
      data-drag-cards={
        overlay.cardIds.length > 1 ? overlay.cardIds.join("\n") : undefined
      }
      data-drag-snapped={overlay.fit.snapped || undefined}
      className="db-drag-overlay"
      style={{ "--card-w": `${width}px` } as CSSProperties}
    >
      <motion.div
        initial={false}
        animate={{ scale: dragCopyScale(overlay.fit) }}
        transition={overlay.fit.scale === null ? cardPickup : cardSettle}
      >
        <div ref={stack} className="db-drag-stack">
          {[...trailing].reverse().map((item) => (
            <div
              key={item.id}
              aria-hidden="true"
              className="db-drag-stack-trail"
              data-stack-depth={item.depth}
            >
              <div className="db-drag-stack-card">{item.node}</div>
            </div>
          ))}
          <div className="db-drag-stack-lead">{children}</div>
        </div>
      </motion.div>
    </div>,
    document.body,
  );
}
