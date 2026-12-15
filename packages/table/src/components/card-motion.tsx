import { MotionConfig } from "motion/react";
import {
  createContext,
  useContext,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { GameInstanceContext, useGame, useDragOverlay } from "../runtime";
import { trackDrawRequest, type DrawRequest } from "./draw-request";

import type { GameCard as Card } from "../runtime";
import type { ZoneId } from "../runtime";
export type CardBox = Pick<DOMRectReadOnly, "x" | "y" | "width" | "height">;
export type CardPlacement = CardBox & { rotate: number };
export type CardZone = { zoneId: ZoneId; hostId: Card["hostId"] };
const sameZone = (left: CardZone, right: CardZone) =>
  left.zoneId === right.zoneId && left.hostId === right.hostId;
interface DrawOrigin extends DrawRequest {
  from: CardZone;
  to: CardZone;
  placement(): CardPlacement;
  target: CardPlacement;
  landed: Promise<unknown>;
}
const CardMotionContext = createContext<{
  stageDraw(
    from: CardZone,
    to: CardZone,
    placement: () => CardPlacement,
    target: CardPlacement,
    landed: Promise<unknown>,
  ): void;
  clearDraw(): void;
  getDrawOrigin(
    from: CardZone,
    to: CardZone,
  ): {
    from: CardPlacement;
    to: CardPlacement;
    landed: Promise<unknown>;
  } | null;
  registerHand(zone: CardZone, target: () => CardPlacement): () => void;
  getDrawTarget(zone: CardZone): CardPlacement | null;
  drop: { zone: CardZone; over: boolean } | null;
  setDrop(zone: CardZone | null, over?: boolean): void;
} | null>(null);

/** Subscribe separately so pointer motion never rerenders the game provider's children. */
function DropFeedback() {
  const feedback = useGame((game) => game.feedback);
  const overlay = useDragOverlay();
  const cue = overlay ? (overlay.settling ? "card.place" : "card.slide") : null;
  useLayoutEffect(() => {
    if (cue) feedback.play(cue, "medium");
  }, [feedback, cue]);
  return null;
}

/** One game's card motion: reduced motion and a draw's release position, never hidden card identity. */
export function CardMotionProvider({ children }: { children: ReactNode }) {
  const game = useGame();
  const snapshot = game.snapshot;
  useEffect(() => game.feedback.enable(), [game]);
  const gameUIRef = useRef<HTMLDivElement>(null);
  const pending = useRef<DrawOrigin | null>(null);
  const hands = useRef(
    new Map<ZoneId, Map<Card["hostId"], () => CardPlacement>>(),
  );
  const [drop, setDrop] = useState<{
    zone: CardZone;
    over: boolean;
  } | null>(null);
  // Bind the staged hint to the request synchronously, before its frame can arrive.
  useEffect(() => {
    const subscription = game.store.subscribe(() => {
      const previous = pending.current;
      pending.current = trackDrawRequest(previous, game.store.get());
      if (previous && !pending.current) setDrop(null);
    });
    return () => subscription.unsubscribe();
  }, [game]);
  // Children get the matching origin during render; retire an unused hint after commit.
  useEffect(() => {
    if (pending.current?.clientActionId === snapshot?.causedBy)
      pending.current = null;
    if (!pending.current) setDrop(null);
  }, [snapshot]);
  return (
    <MotionConfig reducedMotion="user">
      <GameInstanceContext value={game}>
        <CardMotionContext.Provider
          value={{
            stageDraw(from, to, placement, target, landed) {
              pending.current = {
                from,
                to,
                placement,
                target,
                snapshot,
                landed,
              };
            },
            clearDraw() {
              pending.current = null;
              setDrop(null);
            },
            registerHand(zone, target) {
              const hosts =
                hands.current.get(zone.zoneId) ??
                new Map<Card["hostId"], () => CardPlacement>();
              hosts.set(zone.hostId, target);
              hands.current.set(zone.zoneId, hosts);
              return () => {
                if (hosts.get(zone.hostId) === target)
                  hosts.delete(zone.hostId);
                if (hosts.size === 0) hands.current.delete(zone.zoneId);
              };
            },
            getDrawTarget(zone) {
              const target = hands.current.get(zone.zoneId)?.get(zone.hostId);
              if (target) return target();
              const root = gameUIRef.current;
              if (!root) return null;
              const zoneEl =
                root.querySelector<HTMLElement>(
                  `.db-table-zone[data-zone-id="${CSS.escape(zone.zoneId)}"][data-host-id="${CSS.escape(zone.hostId)}"]`,
                ) ??
                root.querySelector<HTMLElement>(
                  `[data-zone-id="${CSS.escape(zone.zoneId)}"][data-host-id="${CSS.escape(zone.hostId)}"]`,
                );
              if (!zoneEl) return null;
              const rect = zoneEl.getBoundingClientRect();
              if (rect.width === 0 && rect.height === 0) return null;
              const width = Math.min(rect.width, 84);
              const height = Math.min(rect.height, width * 1.4);
              return {
                x: rect.x + (rect.width - width) / 2,
                y: rect.y + (rect.height - height) / 2,
                width,
                height,
                rotate: 0,
              };
            },
            // In the acknowledging frame the projected card occupies its reserved slot.
            // Removing the gap after paint would fly the card toward a phantom extra slot.
            drop:
              pending.current?.clientActionId &&
              pending.current.clientActionId === snapshot?.causedBy
                ? null
                : drop,
            setDrop(zone, over = false) {
              setDrop((current) =>
                zone === null
                  ? null
                  : current &&
                      sameZone(current.zone, zone) &&
                      current.over === over
                    ? current
                    : { zone, over },
              );
            },
            getDrawOrigin(from, to) {
              const origin = pending.current;
              if (
                !origin ||
                !sameZone(origin.from, from) ||
                !sameZone(origin.to, to) ||
                origin.snapshot?.me !== snapshot?.me ||
                !origin.clientActionId ||
                origin.clientActionId !== snapshot?.causedBy
              )
                return null;
              return {
                from: origin.placement(),
                to: origin.target,
                landed: origin.landed,
              };
            },
          }}
        >
          <DropFeedback />
          <div ref={gameUIRef} data-game-ui className="contents">
            {children}
          </div>
        </CardMotionContext.Provider>
      </GameInstanceContext>
    </MotionConfig>
  );
}

export function useCardMotion() {
  const table = useContext(CardMotionContext);
  if (!table)
    throw new Error("Hand and DrawPile require the UI binding's GameProvider.");
  return table;
}

export type CardEntry = {
  box: CardPlacement | null;
  hidden: boolean;
  dragOwnsSound?: boolean;
  /** The draw overlay owns the flight until this settles. */
  landed?: Promise<unknown>;
};

/**
 * Where a card arriving in `zone` with this frame was last seen, so its
 * `CardArrival` starts there: the drag copy it was released from (marked
 * `data-drag-card`), its own control in the zone it left, or that zone or
 * seat. Read it while rendering the arrival, before the frame removes the old
 * place. A hidden card turns face up on the way.
 */
export function cardEntry(
  card: Card,
  zone: CardZone,
  table: ReturnType<typeof useCardMotion>,
  gameUI: ParentNode | null,
): CardEntry | null {
  const origin = card.getOrigin();
  if (!origin) return null;
  if (
    "zone" in origin &&
    origin.zone === zone.zoneId &&
    origin.hostId === zone.hostId
  )
    return origin.hidden ? { box: null, hidden: true } : null;
  const released =
    "zone" in origin
      ? table.getDrawOrigin(
          { zoneId: origin.zone, hostId: origin.hostId },
          zone,
        )
      : null;
  // The pile owns the first flight; this origin continues from its release slot.
  if (released)
    return {
      box: released.to,
      landed: released.landed,
      hidden: origin.hidden,
    };
  const id = CSS.escape(String(card.id));
  const from = gameUI?.querySelector(
    "zone" in origin
      ? `[data-zone="${CSS.escape(origin.zone)}"][data-zone-host="${CSS.escape(origin.hostId)}"]`
      : `[data-player="${CSS.escape(origin.player)}"]`,
  );
  const groupOverlay = Array.from(
    document.querySelectorAll<HTMLElement>("[data-drag-cards]"),
  ).find((element) =>
    element.dataset.dragCards?.split("\n").includes(String(card.id)),
  );
  const drag =
    document.querySelector(`[data-drag-card="${id}"]`) ?? groupOverlay;
  const place = drag ?? from?.querySelector(`[data-card="${id}"]`) ?? from;
  if (place) {
    const { x, y, width, height } = place.getBoundingClientRect();
    return {
      box: { x, y, width, height, rotate: 0 },
      hidden: origin.hidden,
      dragOwnsSound: !!drag,
    };
  }
  return origin.hidden ? { box: null, hidden: true } : null;
}
