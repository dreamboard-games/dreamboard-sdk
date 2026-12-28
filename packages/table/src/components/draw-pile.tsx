import { useTableMessages } from "../table-locale";
import { useInteractionPresentation } from "../interaction-presentation";
import { Popover } from "@base-ui/react/popover";
import {
  createGestureRecognizer,
  magneticDropPoint,
  type GestureRecognizer,
} from "@dreamboard-games/sdk";
import {
  useGame,
  useShortcutTarget,
  useShortcutHints,
  useZonePresentation,
} from "../runtime";
import {
  animate,
  motion,
  useMotionValue,
  useReducedMotion,
  type MotionStyle,
} from "motion/react";
import {
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type PointerEvent,
  type ReactNode,
} from "react";
import { createPortal } from "react-dom";
import { CardDraw } from "./card-action-icons";
import { ActionButton, ActionPopover } from "./action-surface";
import {
  backImageOf,
  CardBack,
  cardDragScale,
  cardPickup,
  cardSettle,
} from "./card";
import { Pile } from "./pile";
import { PileLook } from "./pile-look";
import { PileRiffle } from "./pile-riffle";
import { useCardMotion, type CardBox, type CardPlacement } from "./card-motion";

import type { GameModel as Model } from "../runtime";
import type { TableAddress, TableDrawBinding } from "../types";
import { hostCollisionPadding } from "./host-insets";
export type DrawPileProps<G = unknown> = TableAddress<G> &
  TableDrawBinding<G> & {
    label?: string;
    className?: string;
    children?: ReactNode;
  };
/** Above the pile, or beside it where the turn controls sit right above the hand. */
function menuPlacement(pile: HTMLElement | null) {
  const dock = pile?.closest(".db-table-dock");
  const controls = dock?.querySelector(".db-table-player-bar");
  if (!pile || !dock || !controls?.getBoundingClientRect().height)
    return { side: "top", sideOffset: 10 } as const;
  const box = pile.getBoundingClientRect();
  const row = dock.getBoundingClientRect();
  return {
    side: box.x + box.width / 2 < row.x + row.width / 2 ? "right" : "left",
    sideOffset: 4,
    // Narrow the menu to the room beside the pile instead of flipping it.
    collisionAvoidance: { side: "none" },
  } as const;
}

/** A face-down draw action: tap for its menu or drag its top card onto a destination zone. It riffles when shuffled. */
export function DrawPile(props: DrawPileProps) {
  const text = useTableMessages();
  const { actionLabel, submitError, unavailableReason } =
    useInteractionPresentation();
  const {
    destinationHostId,
    interaction: key,
    params,
    resolveDropParams,
    destinationZoneId,
    label: labelProp,
    className,
    children,
    zoneId,
    hostId,
  } = props;
  const label = labelProp === undefined ? text.drawPile : labelProp;
  const actionsLabel = text.zoneActions(label);
  const shortcutTarget = { kind: "zone" as const, zoneId, hostId };
  const shortcut = useShortcutTarget(shortcutTarget);
  const hints = useShortcutHints(shortcutTarget);
  const draw = useGame((game) => game.interactions.find(key));
  const { count } = useZonePresentation(zoneId, hostId);
  const backAt = (index: number) => (game: Model) => {
    const card = game.zones.find(zoneId, hostId)?.getCards()[index];
    return card ? backImageOf(card) : null;
  };
  const back = useGame(backAt(0));
  const nextBack = useGame(backAt(1));
  const snapshot = useGame((game) => game.snapshot);
  const feedback = useGame((game) => game.feedback);
  const request = useGame((game) => game.request);
  const table = useCardMotion();
  const reduced = useReducedMotion();
  const control = useRef<HTMLButtonElement>(null);
  const pile = useRef<HTMLElement>(null);
  const [open, setOpen] = useState(false);
  const [error, setError] = useState<{
    message?: string;
    code?: string;
  } | null>(null);
  const [ghost, setGhost] = useState<{
    box: CardBox;
    phase: "drag" | "pending" | "return";
    snapshot: Model["snapshot"];
    landed?: Promise<unknown>;
  } | null>(null);
  const press = useRef<{
    recognizer: GestureRecognizer;
    detach(): void;
  } | null>(null);
  const suppressClick = useRef(false);
  const x = useMotionValue(0);
  const y = useMotionValue(0);
  const scale = useMotionValue(1);
  const rotate = useMotionValue(0);
  const flight = useRef<{
    controls: ReturnType<typeof animate>[];
    finish(): void;
  } | null>(null);
  const available = !!draw && !draw.getSubmitProps(params).disabled;
  const latest = useRef({
    draw,
    params,
    resolveDropParams,
    available,
    count,
    snapshot,
    table,
  });
  latest.current = {
    draw,
    params,
    resolveDropParams,
    available,
    count,
    snapshot,
    table,
  };
  const highlighted = useRef<HTMLElement | null>(null);
  const snapped = useRef(false);
  interface DropCandidate {
    readonly zone: { zoneId: string; hostId: string };
    readonly element: HTMLElement;
    readonly params: Parameters<NonNullable<typeof draw>["submit"]>[0];
    readonly isHand: boolean;
  }
  const candidates = useRef<DropCandidate[]>([]);
  const hovered = useRef<DropCandidate | null>(null);
  const sourceZone = { zoneId, hostId };
  const destinationZone = {
    zoneId: destinationZoneId,
    hostId: destinationHostId,
  };

  function clearTarget() {
    for (const candidate of candidates.current) {
      candidate.element.removeAttribute("data-drop-target");
      candidate.element.removeAttribute("data-drop-over");
    }
    candidates.current = [];
    hovered.current = null;
    highlighted.current = null;
    snapped.current = false;
    latest.current.table.setDrop(null);
  }
  function collectCandidates(): DropCandidate[] {
    const { draw: action, resolveDropParams: resolve } = latest.current;
    if (!action || !resolve) return [];
    const root = control.current?.closest("[data-game-ui]");
    if (!root) return [];
    const found: DropCandidate[] = [];
    const seen = new Set<string>();
    const addCandidate = (element: HTMLElement) => {
      const { zoneId: targetZoneId, hostId: targetHostId } = element.dataset;
      if (!targetZoneId || !targetHostId) return;
      if (targetZoneId === zoneId && targetHostId === hostId) return;
      const keyId = `${targetZoneId}\0${targetHostId}`;
      if (seen.has(keyId)) return;
      seen.add(keyId);
      const zone = { zoneId: targetZoneId, hostId: targetHostId };
      const resolved = resolve(zone);
      if (!resolved || action.getSubmitProps(resolved).disabled) return;
      found.push({
        zone,
        element,
        params: resolved,
        isHand: element.dataset.display === "hand",
      });
    };
    // Wrapped controls follow their zone in DOM order. Tabs are used for
    // hands with no mounted zone.
    root
      .querySelectorAll<HTMLElement>(
        ":is(.db-table-zone, .db-hand, .db-card-row, .db-card-pile)[data-zone-id][data-host-id]",
      )
      .forEach(addCandidate);
    root
      .querySelectorAll<HTMLElement>(
        ".db-table-hand-tabs .db-table-tab[data-zone-id][data-host-id]",
      )
      .forEach(addCandidate);
    return found;
  }
  function destination() {
    const root = control.current?.closest("[data-game-ui]");
    if (!root) return null;
    return (
      root.querySelector<HTMLElement>(
        `.db-hand[data-zone="${CSS.escape(destinationZoneId)}"][data-zone-host="${CSS.escape(destinationHostId)}"]`,
      ) ??
      root.querySelector<HTMLElement>(
        `.db-table-zone[data-zone-id="${CSS.escape(destinationZoneId)}"][data-host-id="${CSS.escape(destinationHostId)}"]`,
      ) ??
      root.querySelector<HTMLElement>(
        `.db-table-hand-tabs [data-zone-id="${CSS.escape(destinationZoneId)}"][data-host-id="${CSS.escape(destinationHostId)}"]`,
      ) ??
      null
    );
  }
  function hitCandidate(
    clientX: number,
    clientY: number,
    coarse: boolean,
  ): { candidate: DropCandidate; point: { x: number; y: number } } | null {
    const margin = coarse ? 12 : 4;
    let best: {
      candidate: DropCandidate;
      point: { x: number; y: number };
      area: number;
    } | null = null;
    for (const candidate of candidates.current) {
      const rect = candidate.element.getBoundingClientRect();
      if (rect.width === 0 && rect.height === 0) continue;
      const point = candidate.isHand
        ? magneticDropPoint(
            { x: clientX, y: clientY },
            rect,
            hovered.current === candidate,
            coarse,
          )
        : clientX >= rect.left - margin &&
            clientX <= rect.right + margin &&
            clientY >= rect.top - margin &&
            clientY <= rect.bottom + margin
          ? { x: clientX, y: clientY }
          : null;
      if (!point) continue;
      const area = rect.width * rect.height;
      if (!best || area < best.area) best = { candidate, point, area };
    }
    return best ? { candidate: best.candidate, point: best.point } : null;
  }
  function snap(clientX: number, clientY: number, coarse: boolean) {
    if (candidates.current.length > 0) {
      const hit = hitCandidate(clientX, clientY, coarse);
      if (hovered.current && hovered.current !== hit?.candidate) {
        hovered.current.element.removeAttribute("data-drop-over");
      }
      hovered.current = hit?.candidate ?? null;
      if (hit) {
        hit.candidate.element.setAttribute("data-drop-over", "true");
        snapped.current = true;
        latest.current.table.setDrop(hit.candidate.zone, true);
        return hit.point;
      }
      snapped.current = false;
      latest.current.table.setDrop(null);
      return null;
    }
    const hand = highlighted.current;
    const point = hand
      ? magneticDropPoint(
          { x: clientX, y: clientY },
          hand.getBoundingClientRect(),
          snapped.current,
          coarse,
        )
      : null;
    snapped.current = point !== null;
    latest.current.table.setDrop(destinationZone, snapped.current);
    return point;
  }
  function returnToPile() {
    clearTarget();
    // Lifting the last card empties the pile, so its outline is home.
    const home = pile
      .current!.querySelector(".db-pile-stack")!
      .getBoundingClientRect();
    const landed = moveTo(
      {
        x: home.x,
        y: home.y,
        width: home.width,
        height: home.height,
        rotate: 0,
      },
      home,
    );
    setGhost((current) =>
      current ? { ...current, phase: "return", landed } : null,
    );
    void landed.then(() =>
      setGhost((current) => (current?.landed === landed ? null : current)),
    );
  }
  function completeFlight() {
    const previous = flight.current;
    flight.current = null;
    previous?.finish();
    previous?.controls.forEach((animation) => animation.complete());
  }
  function moveTo(target: CardPlacement, source: CardBox) {
    completeFlight();
    const transition = reduced ? { duration: 0 } : cardSettle;
    const controls = [
      animate(x, target.x + (target.width - source.width) / 2, transition),
      animate(y, target.y + (target.height - source.height) / 2, transition),
      animate(scale, target.width / source.width, transition),
      animate(rotate, target.rotate, transition),
    ];
    // Motion's cancelled animations do not settle their promises. A released
    // visual handoff also lands when another flight replaces it or the pile leaves.
    let finish!: () => void;
    const landed = new Promise<void>((resolve) => {
      finish = resolve;
    });
    flight.current = { controls, finish };
    void Promise.all(controls).then(() => {
      if (flight.current?.controls === controls) flight.current = null;
      finish();
    });
    return landed;
  }
  function placement(box: CardBox): CardPlacement {
    const width = box.width * scale.get();
    const height = box.height * scale.get();
    return {
      x: x.get() + (box.width - width) / 2,
      y: y.get() + (box.height - height) / 2,
      width,
      height,
      rotate: rotate.get(),
    };
  }
  async function submit(
    box: CardBox,
    targetZone = destinationZone,
    submitParams = latest.current.params,
  ) {
    const current = latest.current;
    const canSubmit =
      !!current.draw && !current.draw.getSubmitProps(submitParams).disabled;
    if (!canSubmit || !current.draw) {
      returnToPile();
      return;
    }
    setOpen(false);
    setError(null);
    // Empty draws still submit and report errors, but have no physical card to lift.
    const target =
      current.count > 0 ? current.table.getDrawTarget(targetZone) : null;
    const animated = current.count > 0 && target !== null;
    if (animated) {
      const landed = moveTo(target, box);
      current.table.stageDraw(
        sourceZone,
        targetZone,
        () => placement(box),
        target,
        landed,
      );
      current.table.setDrop(targetZone, true);
      setGhost({ box, phase: "pending", snapshot: current.snapshot, landed });
    } else {
      clearTarget();
      setGhost(null);
    }
    try {
      const result = await current.draw.submit(submitParams);
      if (!result.accepted) {
        if (animated) {
          current.table.clearDraw();
          returnToPile();
        }
        setError({ message: result.message, code: result.errorCode });
      }
    } catch (cause) {
      if (animated) {
        current.table.clearDraw();
        returnToPile();
      }
      setError({
        message: cause instanceof Error ? cause.message : String(cause),
      });
    }
  }

  useLayoutEffect(() => {
    if (
      ghost?.phase === "pending" &&
      snapshot !== ghost.snapshot &&
      request === null
    ) {
      const pending = ghost;
      void pending.landed?.then(() =>
        setGhost((current) => (current === pending ? null : current)),
      );
    }
  }, [snapshot, request, ghost]);
  useEffect(() => {
    press.current?.recognizer.cancel();
  }, [snapshot, request, zoneId, hostId, destinationZoneId, destinationHostId]);
  useEffect(
    () => () => {
      press.current?.detach();
      latest.current.table.setDrop(null);
      completeFlight();
      x.stop();
      y.stop();
      scale.stop();
      rotate.stop();
    },
    [],
  );

  function start(event: PointerEvent<HTMLButtonElement>) {
    if (event.button !== 0) return;
    suppressClick.current = false;
    if (press.current || ghost) return;
    const box = event.currentTarget.getBoundingClientRect();
    const grab = {
      x: event.clientX - box.x,
      y:
        event.clientY -
        box.y +
        (event.pointerType === "touch" ? box.height * 0.3 : 0),
    };
    const recognizer = createGestureRecognizer(
      event.nativeEvent,
      {
        hold() {},
        dragStart() {
          if (latest.current.count === 0) return false;
          const dynamicCandidates = collectCandidates();
          if (
            dynamicCandidates.length === 0 &&
            (!latest.current.available || latest.current.resolveDropParams)
          )
            return false;
          setOpen(false);
          x.set(box.x);
          y.set(box.y);
          scale.set(1);
          rotate.set(0);
          void animate(
            scale,
            reduced ? 1 : cardDragScale,
            reduced ? { duration: 0 } : cardPickup,
          );
          feedback.play("card.slide", "medium");
          // Lifting the last card unmounts the button. Keep the rest of the
          // gesture in the game iframe by transferring capture to the pile.
          if (latest.current.count === 1)
            pile.current!.setPointerCapture(event.pointerId);
          setGhost({ box, phase: "drag", snapshot });
          if (dynamicCandidates.length > 0) {
            candidates.current = dynamicCandidates;
            for (const candidate of dynamicCandidates)
              candidate.element.setAttribute("data-drop-target", "true");
          } else {
            highlighted.current = destination();
            latest.current.table.setDrop(destinationZone);
          }
          return true;
        },
        dragMove(at) {
          const point = snap(at.x, at.y, event.pointerType === "touch") ?? at;
          x.set(point.x - grab.x);
          y.set(point.y - grab.y);
        },
        end(kind, at) {
          const over =
            kind === "drag" && snap(at.x, at.y, event.pointerType === "touch");
          const dropped = hovered.current;
          press.current?.detach();
          press.current = null;
          const touchTap = kind === "tap" && event.pointerType === "touch";
          suppressClick.current = kind !== "tap" || touchTap;
          if (touchTap) {
            setOpen((current) => !current);
          }
          if (kind !== "drag") {
            clearTarget();
            return;
          }
          if (over) {
            const targetZone = dropped?.zone ?? destinationZone;
            const targetParams = dropped?.params ?? latest.current.params;
            clearTarget();
            void submit(
              {
                x: x.get(),
                y: y.get(),
                width: box.width,
                height: box.height,
              },
              targetZone,
              targetParams,
            );
          } else returnToPile();
        },
        cancel(kind) {
          press.current?.detach();
          press.current = null;
          suppressClick.current = kind !== "tap";
          if (kind === "drag") returnToPile();
          else clearTarget();
        },
      },
      { dragDirection: "any" },
    );
    const move = (next: globalThis.PointerEvent) => recognizer.move(next);
    const up = (next: globalThis.PointerEvent) => recognizer.up(next);
    const cancel = (next: globalThis.PointerEvent) => recognizer.cancel(next);
    const blur = () => recognizer.cancel();
    const escape = (next: KeyboardEvent) => {
      if (next.key === "Escape") recognizer.cancel();
    };
    addEventListener("pointermove", move);
    addEventListener("pointerup", up);
    addEventListener("pointercancel", cancel);
    addEventListener("blur", blur);
    addEventListener("keydown", escape);
    event.currentTarget.setPointerCapture(event.pointerId);
    press.current = {
      recognizer,
      detach() {
        removeEventListener("pointermove", move);
        removeEventListener("pointerup", up);
        removeEventListener("pointercancel", cancel);
        removeEventListener("blur", blur);
        removeEventListener("keydown", escape);
      },
    };
  }

  // A lifted card has left the pile until the frame that draws it arrives.
  const lifted = ghost !== null && ghost.snapshot === snapshot;
  const drawControl = (
    <button
      {...shortcut.props}
      ref={control}
      type="button"
      className="db-draw-pile-card"
      aria-label={actionsLabel}
      data-draw-available={available}
      aria-haspopup="dialog"
      aria-expanded={open}
      data-draw-pile={zoneId}
      onPointerDown={(event) => {
        shortcut.props.onPointerDown(event);
        start(event);
      }}
      onDragStart={(event) => event.preventDefault()}
      onContextMenu={(event) => event.preventDefault()}
      onMouseDown={(event) => {
        // A touch tap already opened and focused the menu.
        if (suppressClick.current) event.preventDefault();
      }}
      onClick={(event) => {
        if (suppressClick.current && event.detail !== 0) {
          suppressClick.current = false;
          return;
        }
        setOpen((current) => !current);
      }}
    >
      {count > 0 && <CardBack image={lifted ? nextBack : back} />}
    </button>
  );
  return (
    <>
      <Pile
        ref={pile}
        count={lifted ? count - 1 : count}
        label={label}
        empty={count === 0 ? drawControl : undefined}
        data-zone-id={zoneId}
        data-host-id={hostId}
        data-display="pile"
        data-zone={zoneId}
        data-zone-host={hostId}
        className={className}
      >
        {drawControl}
        <PileRiffle {...sourceZone} />
        <PileLook {...sourceZone} />
      </Pile>
      {open && (
        <Popover.Root
          open
          onOpenChange={(next, details) => {
            if (
              !next &&
              !(
                details.reason === "outside-press" &&
                details.event.target instanceof Node &&
                control.current?.contains(details.event.target)
              )
            )
              setOpen(false);
          }}
        >
          <Popover.Portal>
            <Popover.Positioner
              anchor={control.current}
              {...menuPlacement(control.current)}
              collisionPadding={hostCollisionPadding()}
              className="z-50"
            >
              <ActionPopover
                aria-label={actionsLabel}
                finalFocus={() => control.current}
              >
                <ActionButton
                  primary
                  icon={CardDraw}
                  label={draw ? actionLabel(draw) : text.draw}
                  keys={hints.flatMap((hint) =>
                    hint.kind === "interaction" && hint.interaction === key
                      ? hint.keys
                      : [],
                  )}
                  disabled={!available}
                  data-action="draw"
                  data-interaction={key}
                  onClick={() => {
                    completeFlight();
                    const box = control.current!.getBoundingClientRect();
                    x.set(box.x);
                    y.set(box.y);
                    scale.set(1);
                    rotate.set(0);
                    void submit(box);
                  }}
                />
                {!available && (
                  <p role="status" className="m-0 px-2 py-1 text-sm">
                    {unavailableReason(draw) ?? text.drawUnavailable}
                  </p>
                )}
                {children}
              </ActionPopover>
            </Popover.Positioner>
          </Popover.Portal>
        </Popover.Root>
      )}
      {error && <p role="status">{submitError(key, error, text.drawFailed)}</p>}
      {ghost &&
        createPortal(
          <motion.div
            aria-hidden
            data-draw-overlay={ghost.phase}
            className="db-draw-overlay"
            style={
              {
                x,
                y,
                scale,
                rotate,
                width: ghost.box.width,
                height: ghost.box.height,
                "--card-w": `${ghost.box.width}px`,
              } as MotionStyle
            }
          >
            <CardBack image={back} />
          </motion.div>,
          document.body,
        )}
    </>
  );
}
