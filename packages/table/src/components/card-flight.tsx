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
      previous.snapshot.me !== snapshot.me ||
      snapshot.version < previous.snapshot.version ||
      snapshot.version > previous.snapshot.version + 1
    )
      return null;
    if (
      previous.snapshot === snapshot &&
      previous.presentationKey === this.props.presentationKey
    )
      return false as const;
    const root = this.root.current!;
    const drag = new Map<string, DOMRect>();
    for (const el of document.querySelectorAll<HTMLElement>("[data-drag-card]"))
      drag.set(el.dataset.dragCard!, el.getBoundingClientRect());
    return { cards: readCards(root), anchors: readAnchors(root), drag };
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
      const origin = advanced
        ? (this.props.origin(id) ?? (!from ? dealOrigin(to.element) : null))
        : null;
      if (!from && !origin) continue;
      const start =
        before.drag.get(id) ??
        from?.box ??
        (origin &&
          ("player" in origin
            ? before.anchors.get(origin.player)
            : (before.anchors.get(zoneKey(origin.zone, origin.hostId)) ??
              before.anchors.get(origin.hostId))));
      if (!start) continue;
      this.fly(
        to.element,
        start,
        to.box,
        origin?.hidden ?? false,
        index++,
        false,
      );
    }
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
      if (target)
        this.fly(
          from.element,
          from.box,
          target.getBoundingClientRect(),
          false,
          0,
          true,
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
  ) {
    const ghost = document.createElement("div");
    ghost.inert = true;
    ghost.setAttribute("aria-hidden", "true");
    ghost.dataset.cardFlight = departing ? "departure" : "arrival";
    const width = departing ? from.width : to.width,
      height = departing ? from.height : to.height;
    if (!width || !height) return;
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
    const saved = element.style.opacity;
    if (!departing) element.style.opacity = "0";
    let animation = animate(
      ghost,
      {
        x: to.x + to.width / 2 - from.x - from.width / 2,
        y: to.y + to.height / 2 - from.y - from.height / 2,
        scale: departing ? [1, 0.35] : [Math.min(1, from.width / width), 1],
        opacity: departing ? [1, 0] : 1,
      },
      { duration: 0.32, delay: Math.min(index * 0.045, 0.32), ease: "easeOut" },
    );
    const cleanup = () => {
      this.flights.delete(cleanup);
      animation.stop();
      ghost.remove();
      if (!departing) element.style.opacity = saved;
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
        this.props.cue("card.flip", index);
        animation = animate(ghost, { rotateY: [-90, 0] }, { duration: 0.1 });
        await animation;
      } else if (!departing)
        this.props.cue(index ? "card.deal" : "card.place", index);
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
      cue={(cue, step) => game.feedback.play(cue, undefined, step)}
    >
      {children}
    </FlightBoundary>
  );
}
