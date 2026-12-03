import { useLayoutEffect, useState } from "react";
import type { DealShuffle } from "./pile-riffle";
import { useGame } from "../runtime";

/** The deck riffles this many times before the first card leaves it. */
const RIFFLES = 2;
const RIFFLE_MS = 700;
const STAGGER_MS = 110;
const FLIGHT_MS = 560;
/** How far through its flight a hand card turns face up. */
const TURN_AT = 0.5;
const EASE = "cubic-bezier(0.2, 0.8, 0.2, 1)";

/**
 * A new game opens by shuffling the deck and dealing: the deck riffles, then
 * cards fly face down to each place in the viewer's hand, turning face up as
 * they land, and to the other seats in turn. A resumed game, a table without
 * a draw pile, reduced motion and a still preview (the host sets
 * `--table-intro: none`) skip it. Returns whether the deal is running, which
 * hides the hand's cards until they land, and the riffle it asks of the deck.
 */
export function useDealIntro(enabled?: boolean): {
  dealing: boolean;
  shuffle: DealShuffle | null;
} {
  // Decided once, when the first frame of the game arrives.
  const startable = useGame((game) => {
    if (!game.snapshot) return null;
    return enabled ?? false;
  });
  const [dealing, setDealing] = useState<boolean | null>(null);
  const [shuffle, setShuffle] = useState<DealShuffle | null>(null);
  if (dealing === null && startable !== null)
    setDealing(
      startable &&
        !matchMedia("(prefers-reduced-motion: reduce)").matches &&
        getComputedStyle(document.documentElement)
          .getPropertyValue("--table-intro")
          .trim() !== "none",
    );
  useLayoutEffect(() => {
    if (!dealing) return;
    const timers: ReturnType<typeof setTimeout>[] = [];
    const flights: Animation[] = [];
    const copies: HTMLElement[] = [];
    let cancelled = false;
    // Let the hand's fan settle before measuring where its cards end up.
    timers.push(
      setTimeout(() => {
        const deck = document.querySelector<HTMLElement>(
          ".db-draw-pile-card, [data-opening-deck]",
        );
        const back = deck?.querySelector<HTMLElement>(".db-card");
        const pile = deck?.closest<HTMLElement>("[data-zone]");
        const hand = [
          ...document.querySelectorAll<HTMLElement>(".db-hand-card[data-card]"),
        ];
        if (!back || !pile || hand.length === 0) {
          setDealing(false);
          return;
        }
        for (let round = 1; round <= RIFFLES; round++)
          timers.push(
            setTimeout(
              () =>
                setShuffle({
                  zoneId: pile.dataset.zone!,
                  hostId: pile.dataset.zoneHost!,
                  round,
                }),
              (round - 1) * RIFFLE_MS,
            ),
          );
        const seats = [
          ...document.querySelectorAll<HTMLElement>(".db-seat-cards"),
        ];
        const held = seats.map(
          (seat) => Number.parseInt(seat.textContent ?? "", 10) || 0,
        );
        const from = back.getBoundingClientRect();
        // Round by round, as a dealer would: the viewer, then each other seat.
        const order: { target: HTMLElement; card?: HTMLElement }[] = [];
        const rounds = Math.max(hand.length, ...held);
        for (let round = 0; round < rounds; round++) {
          if (hand[round])
            order.push({ target: hand[round], card: hand[round] });
          seats.forEach((seat, index) => {
            if (round < held[index]) order.push({ target: seat });
          });
        }
        order.forEach(({ target, card }, index) => {
          const to = target.getBoundingClientRect();
          const face = card?.querySelector<HTMLElement>(".db-card");
          // The fan turns and scales each card; land in its pose.
          const pose = card?.closest<HTMLElement>(".db-hand-pose");
          const turn = new DOMMatrix(
            pose ? getComputedStyle(pose).transform : undefined,
          );
          const width = face?.offsetWidth ?? from.width;
          const height = face?.offsetHeight ?? from.height;
          const landing = face
            ? `rotate(${Math.atan2(turn.b, turn.a)}rad) scale(${Math.hypot(turn.a, turn.b)})`
            : `scale(${(to.height * 0.7) / width})`;
          const copy = document.createElement("div");
          copy.className = "db-card-arrival";
          copy.setAttribute("aria-hidden", "true");
          copy.style.cssText = `width:${width}px;height:${height}px;--card-w:${width}px;opacity:0`;
          const flip = document.createElement("div");
          flip.className = "db-card-flip";
          if (face) {
            const front = document.createElement("div");
            front.className = "db-card-flip-face";
            front.append(face.cloneNode(true));
            const reverse = document.createElement("div");
            reverse.className = "db-card-flip-back";
            reverse.append(back.cloneNode(true));
            flip.append(front, reverse);
          } else flip.append(back.cloneNode(true));
          copy.append(flip);
          document.body.append(copy);
          copies.push(copy);
          const timing = {
            duration: FLIGHT_MS,
            delay: RIFFLES * RIFFLE_MS + index * STAGGER_MS,
            easing: EASE,
            fill: "forwards",
          } as const;
          const place = (box: DOMRect) =>
            `translate(${box.left + box.width / 2 - width / 2}px, ${box.top + box.height / 2 - height / 2}px)`;
          const flight = copy.animate(
            [
              {
                opacity: 1,
                transform: `${place(from)} scale(${from.width / width})`,
              },
              {
                opacity: face ? 1 : 0,
                transform: `${place(to)} ${landing}`,
              },
            ],
            timing,
          );
          if (face)
            flip.animate(
              [
                { transform: "rotateY(180deg)" },
                { transform: "rotateY(180deg)", offset: TURN_AT },
                { transform: "rotateY(0deg)" },
              ],
              timing,
            );
          flights.push(flight);
          void flight.finished.then(() => {
            if (cancelled) return;
            card?.setAttribute("data-dealt", "");
            copy.remove();
          });
        });
        void Promise.allSettled(flights.map((flight) => flight.finished)).then(
          () => {
            if (!cancelled) setDealing(false);
          },
        );
      }, 150),
    );
    return () => {
      cancelled = true;
      timers.forEach(clearTimeout);
      flights.forEach((flight) => flight.cancel());
      copies.forEach((copy) => copy.remove());
    };
  }, [dealing]);
  return { dealing: dealing === true, shuffle };
}
