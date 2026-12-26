import { Component, createRef, type ReactNode } from "react";
import { animate, useReducedMotion } from "motion/react";
import type {
  CardOrigin,
  FeedbackCue,
  SourceSnapshot,
} from "@dreamboard-games/sdk";
import { useGame } from "../runtime";

function readCards(root: HTMLElement) {
  const cards = new Map<
    string,
    {
      element: HTMLElement;
      box: DOMRect;
      zone: Element | null;
      toPlayer?: string;
    }
  >();
  for (const el of root.querySelectorAll<HTMLElement>("[data-card]")) {
    const id = el.dataset.card;
    if (!id || cards.has(id) || el.closest("[aria-hidden=true]")) continue;
    const box = el.getBoundingClientRect();
    if (!box.width || !box.height) continue;
    cards.set(id, {
      element: el,
      box,
      zone: el.closest("[data-zone]"),
      toPlayer: el.closest<HTMLElement>("[data-flight-to-player]")?.dataset
        .flightToPlayer,
    });
  }
  return cards;
}
type Props = {
  children: ReactNode;
  snapshot: SourceSnapshot | null;
  source: object;
  reduced: boolean | null;
  departurePlayer?: string;
  presentationKey?: string;
  inert?: boolean;
  origin(id: string): CardOrigin<unknown> | null;
  cue(cue: FeedbackCue, step: number): void;
};
type Snapshot = {
  seatChanged: boolean;
  cards: ReturnType<typeof readCards>;
  anchors: Map<string, DOMRect>;
  drag: Map<string, DOMRect>;
};
const zoneKey = (zone: string, host: string) => JSON.stringify([zone, host]);
function dealOrigin(card: HTMLElement): CardOrigin<unknown> | null {
  const source = card.closest<HTMLElement>(
    "[data-flight-from-zone][data-flight-from-host]",
  )?.dataset;
  return source?.flightFromZone && source.flightFromHost
    ? {
        zone: source.flightFromZone,
        hostId: source.flightFromHost,
        hidden: true,
      }
    : null;
}
function readAnchors(root: HTMLElement) {
  const anchors = new Map<string, DOMRect>();
  for (const el of root.querySelectorAll<HTMLElement>(
    "[data-zone][data-zone-host],[data-player]",
  )) {
    const key =
      el.dataset.zone !== undefined
        ? zoneKey(el.dataset.zone, el.dataset.zoneHost!)
        : el.dataset.player!;
    anchors.set(key, el.getBoundingClientRect());
  }
  return anchors;
}
/** React's before-mutation lifecycle captures old card positions before reconciled slots move. */
class FlightBoundary extends Component<Props, object, Snapshot | null | false> {
  root = createRef<HTMLDivElement>();
  flights = new Set<() => void>();
  getSnapshotBeforeUpdate(previous: Props) {
    const { snapshot, source, reduced } = this.props;
    if (
      reduced ||
      !snapshot ||
      !previous.snapshot ||
      previous.source !== source ||
      snapshot.version < previous.snapshot.version ||
      snapshot.version > previous.snapshot.version + 1
    )
      return null;
    const seatChanged = previous.snapshot.me !== snapshot.me;
    if (seatChanged && snapshot.version !== previous.snapshot.version + 1)
      return null;
    if (
      previous.snapshot === snapshot &&
      previous.presentationKey === this.props.presentationKey
    )
      return false as const;
    const root = this.root.current!;
    const drag = new Map<string, DOMRect>();
    if (!seatChanged)
      for (const el of document.querySelectorAll<HTMLElement>(
        "[data-drag-card]",
      ))
        drag.set(el.dataset.dragCard!, el.getBoundingClientRect());
    return {
      seatChanged,
      cards: seatChanged ? new Map() : readCards(root),
      anchors: readAnchors(root),
      drag,
    };
  }
  componentDidUpdate(
    previous: Props,
    _: object,
    before: Snapshot | null | false,
  ) {
    const root = this.root.current!;
    if (before === false) return;
    if (!before) {
      this.clear();
      return;
    }
    // A new seat may start an explicitly marked deal from a shared anchor.
    // Clear old ghosts before drawing anything for the incoming perspective.
    if (before.seatChanged) this.clear();
    const current = readCards(root);
    const anchor = (key: string, value: string) =>
      root.querySelector<HTMLElement>(`[data-${key}="${CSS.escape(value)}"]`);
    const advanced =
      previous.snapshot !== null &&
      this.props.snapshot?.version === previous.snapshot.version + 1;
    let index = 0;
    for (const [id, to] of current) {
      const from = before.cards.get(id);
      if (from?.zone === to.zone && from?.element === to.element) continue;
      // The hand owns its draw overlay, fan rotation, reveal and settling.
      if (to.element.closest(".db-hand")) continue;
      const markedDeal = !from ? dealOrigin(to.element) : null;
      const origin = before.seatChanged
        ? markedDeal && "hostId" in markedDeal && markedDeal.hostId === "table"
          ? markedDeal
          : null
        : advanced
          ? (this.props.origin(id) ?? markedDeal)
          : null;
      if (!from && !origin) continue;
      const dragged = before.drag.has(id);
      const start =
        before.drag.get(id) ??
        from?.box ??
        (origin &&
          ("player" in origin
            ? before.anchors.get(origin.player)
            : (before.anchors.get(zoneKey(origin.zone, origin.hostId)) ??
              (before.seatChanged
                ? undefined
                : before.anchors.get(origin.hostId)))));
      if (!start) continue;
      this.fly(
        to.element,
        start,
        to.box,
        origin?.hidden ?? false,
        index++,
        false,
        undefined,
        dragged,
      );
    }
    const departures = new Map<Element, DOMRect[]>();
    const leaving: [HTMLElement, DOMRect, Element][] = [];
    for (const [id, from] of before.cards) {
      if (current.has(id)) continue;
      const player = from.toPlayer ?? previous.departurePlayer;
      const location = Object.entries(
        this.props.snapshot?.frame.zones ?? {},
      ).flatMap(([zone, hosts]) =>
        Object.entries(hosts)
          .filter(([, slot]) => slot.cardIds.includes(id))
          .map(([host]) => ({ zone, host })),
      )[0];
      const target = player
        ? anchor("player", player)
        : location
          ? root.querySelector(
              `[data-zone="${CSS.escape(location.zone)}"][data-zone-host="${CSS.escape(location.host)}"]`,
            )
          : null;
      if (!target) continue;
      departures.set(target, [...(departures.get(target) ?? []), from.box]);
      leaving.push([from.element, from.box, target]);
    }
    // Cards leaving for one place gather into a stack before they go, like a swept trick.
    const sent = new Map<Element, number>();
    for (const [element, box, target] of leaving) {
      const group = departures.get(target)!;
      const order = sent.get(target) ?? 0;
      sent.set(target, order + 1);
      if (order === 0 && group.length > 1) this.props.cue("card.sweep", 0);
      this.fly(
        element,
        box,
        target.getBoundingClientRect(),
        false,
        order,
        true,
        {
          x:
            group.reduce((sum, b) => sum + b.x + b.width / 2, 0) / group.length,
          y:
            group.reduce((sum, b) => sum + b.y + b.height / 2, 0) /
            group.length,
          count: group.length,
        },
      );
    }
  }
  clear() {
    for (const cancel of [...this.flights]) cancel();
  }
  componentWillUnmount() {
    this.clear();
  }
  fly(
    element: HTMLElement,
    from: DOMRect,
    to: DOMRect,
    hidden: boolean,
    index: number,
    departing: boolean,
    gather?: { x: number; y: number; count: number },
    fromDrag = false,
  ) {
    const ghost = document.createElement("div");
    ghost.inert = true;
    ghost.setAttribute("aria-hidden", "true");
    ghost.dataset.cardFlight = departing ? "departure" : "arrival";
    const width = departing ? from.width : to.width,
      height = departing ? from.height : to.height;
    if (!width || !height) return;
    if (!departing && !fromDrag)
      this.props.cue(
        hidden ? "card.flip" : index ? "card.deal" : "card.place",
        index,
      );
    Object.assign(ghost.style, {
      position: "fixed",
      left: `${from.x + from.width / 2 - width / 2}px`,
      top: `${from.y + from.height / 2 - height / 2}px`,
      width: `${width}px`,
      height: `${height}px`,
      pointerEvents: "none",
      zIndex: "60",
    });
    const showFace = () => {
      ghost.classList.remove("db-card", "db-card-back");
      const copy = element.cloneNode(true) as HTMLElement;
      copy.removeAttribute("id");
      for (const child of copy.querySelectorAll("[id]"))
        child.removeAttribute("id");
      Object.assign(copy.style, {
        position: "static",
        width: "100%",
        height: "100%",
        transform: "none",
        opacity: "1",
        visibility: "visible",
      });
      ghost.replaceChildren(copy);
    };
    if (hidden) ghost.classList.add("db-card", "db-card-back");
    else showFace();
    ghost.style.setProperty("--card-w", `${width}px`);
    document.body.append(ghost);
    const savedOpacity = element.style.opacity;
    const savedTransition = element.style.transition;
    if (!departing) {
      element.style.transition = "none";
      element.style.opacity = "0";
    }
    const dx = to.x + to.width / 2 - from.x - from.width / 2;
    const dy = to.y + to.height / 2 - from.y - from.height / 2;
    ghost.style.borderRadius = "var(--card-radius)";
    ghost.style.boxShadow = "0 10px 18px rgb(0 0 0 / 0.34)";
    let animation: ReturnType<typeof animate>;
    if (departing && gather && gather.count > 1) {
      // Gather onto the stack, hold for a beat, then carry the stack away.
      const gx = gather.x - from.x - from.width / 2 + index * 2;
      const gy = gather.y - from.y - from.height / 2 - index * 2;
      animation = animate(
        ghost,
        {
          x: [0, gx, gx, dx],
          y: [0, gy, gy, dy],
          rotate: [0, (index - (gather.count - 1) / 2) * 3, 0, 0],
          scale: [1, 1, 1, 0.35],
          opacity: [1, 1, 1, 0],
        },
        {
          duration: 0.62 + (gather.count - 1 - index) * 0.06,
          delay: index * 0.06,
          times: [0, 0.4, 0.6, 1],
          ease: ["easeOut", "linear", "easeIn"],
        },
      );
    } else if (departing) {
      animation = animate(
        ghost,
        { x: dx, y: dy, scale: [1, 0.35], opacity: [1, 0] },
        { duration: 0.3, delay: index * 0.06, ease: "easeIn" },
      );
    } else {
      // A short arc with a slight lift and tilt reads as a hand placing the card.
      const lift = Math.min(36, Math.hypot(dx, dy) * 0.18);
      const start = Math.min(1, from.width / width);
      animation = animate(
        ghost,
        {
          x: [0, dx * 0.6, dx],
          y: [0, dy * 0.6 - lift, dy],
          rotate: [0, Math.sign(dx) * 4, 0],
          scale: [start, Math.max(start, 1.06), 1],
        },
        {
          duration: 0.26,
          delay: Math.min(index * 0.06, 0.36),
          times: [0, 0.55, 1],
          ease: ["easeOut", [0.3, 0, 0.2, 1]],
        },
      );
    }
    const cleanup = () => {
      this.flights.delete(cleanup);
      animation.stop();
      ghost.remove();
      if (!departing) {
        element.style.opacity = savedOpacity;
        // Flush the restored opacity before re-enabling CSS transitions so cards
        // with `transition: opacity` appear on the exact frame the ghost leaves.
        void element.offsetWidth;
        element.style.transition = savedTransition;
      }
    };
    this.flights.add(cleanup);
    void animation.then(async () => {
      if (!this.flights.has(cleanup)) return;
      if (!departing && hidden) {
        // Turn the back edge-on before revealing the permitted destination face.
        animation = animate(ghost, { rotateY: 90 }, { duration: 0.07 });
        await animation;
        if (!this.flights.has(cleanup)) return;
        showFace();
        animation = animate(ghost, { rotateY: [-90, 0] }, { duration: 0.1 });
        await animation;
      }
      if (this.flights.has(cleanup)) cleanup();
    });
  }
  render() {
    return (
      <div
        className="db-flight-boundary"
        inert={this.props.inert}
        ref={this.root}
      >
        {this.props.children}
      </div>
    );
  }
}
export function CardFlightLayer({
  children,
  departurePlayer,
  presentationKey,
  inert,
}: {
  children: ReactNode;
  departurePlayer?: string;
  presentationKey?: string;
  inert?: boolean;
}) {
  const game = useGame();
  const reduced = useReducedMotion();
  return (
    <FlightBoundary
      snapshot={game.snapshot}
      source={game.getOptions().source}
      reduced={reduced}
      inert={inert}
      presentationKey={presentationKey}
      departurePlayer={departurePlayer}
      origin={(id) => game.cards.find(id)?.getOrigin() ?? null}
      cue={(cue, step) => game.feedback.playFrame(cue, undefined, step)}
    >
      {children}
    </FlightBoundary>
  );
}
