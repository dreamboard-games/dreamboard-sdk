import { useLayoutEffect, useRef, useState } from "react";
import type { GameSource } from "@dreamboard-games/sdk";
import { useGame, type GameView } from "./game";

export const HOP_MS = 165;
type Intent =
  | { kind: "roll" }
  | ({ kind: "move" } & Pick<
      GameView["legalMoves"][number],
      "tokenId" | "tokenNumber" | "fromSpace" | "path"
    >);

type Preview = {
  source: GameSource;
  seat: string;
  version: number;
  id: string;
  intent: Intent;
  step: number;
};

export type DisplayedPreview = Preview & { remainingMs: number };

export function useLudoPreview() {
  const game = useGame();
  const source = game.getOptions().source;
  const { snapshot } = game;
  const [pending, setPending] = useState<Preview | null>(null);
  const [waitingFor, setWaitingFor] = useState<string>();
  const displayed = useRef<DisplayedPreview | null>(null);

  // The bound die calls onRoll *after* its submit handler. The other controls
  // call this same observer immediately after their SDK handlers return.
  function observeSubmit(interactionId: string, intent: Intent) {
    const request = game.request;
    if (
      !snapshot ||
      !request ||
      request.operation !== "submit" ||
      request.interactionId !== interactionId ||
      source !== game.getOptions().source ||
      snapshot !== game.snapshot ||
      snapshot.causedBy === request.clientActionId
    )
      return;
    setPending({
      source,
      seat: snapshot.me,
      version: snapshot.version,
      id: request.clientActionId,
      intent,
      step: 0,
    });
  }

  const active =
    pending &&
    pending.source === source &&
    pending.seat === snapshot?.me &&
    pending.version === snapshot.version &&
    pending.id === game.request?.clientActionId &&
    snapshot.causedBy !== pending.id
      ? pending
      : null;
  if (pending && !active) setPending(null);

  // Read the last painted step before usePresentation plans the incoming frame.
  // A bundled acknowledgment may have already removed the request.
  const last = displayed.current;
  const handoff =
    last &&
    last.source === source &&
    last.seat === snapshot?.me &&
    snapshot.version === last.version + 1 &&
    snapshot.causedBy === last.id
      ? last
      : null;

  // Only change the die's animation key for a roll that still needs a toss.
  const seq = game.view?.rollSeq;
  const seat = snapshot?.me;
  const [display, setDisplay] = useState({
    source,
    seat,
    perspectiveKey: 0,
    seq,
    rollKey: seq,
  });
  if (source !== display.source || seat !== display.seat) {
    // Never animate a token back from an earlier perspective's preview.
    setDisplay({
      source,
      seat,
      perspectiveKey: display.perspectiveKey + 1,
      seq,
      rollKey: seq,
    });
  } else if (seq !== display.seq) {
    setDisplay({
      ...display,
      seq,
      rollKey: handoff?.intent.kind === "roll" ? display.rollKey : seq,
    });
  }

  const id = active?.id;
  if (waitingFor && waitingFor !== id) setWaitingFor(undefined);
  useLayoutEffect(() => {
    if (!id) return;
    const timer = window.setTimeout(() => setWaitingFor(id), 1500);
    return () => window.clearTimeout(timer);
  }, [id]);

  const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  useLayoutEffect(() => {
    if (!active || reduced) {
      displayed.current = null;
      return;
    }

    // A result that wins the first animation frame gets the ordinary committed
    // animation and cue. Track the unfinished part of each hop without rendering
    // React again until its target changes.
    let frame = requestAnimationFrame((started) => {
      const { intent, step } = active;
      displayed.current = { ...active, remainingMs: HOP_MS };
      if (intent.kind === "roll") {
        game.feedback.play("dice.roll");
        return;
      }
      game.feedback.play("piece.hop", "tick", step);
      const advance = (now: number) => {
        const remainingMs = Math.max(0, HOP_MS - (now - started));
        displayed.current = { ...active, remainingMs };
        if (remainingMs > 0) {
          frame = requestAnimationFrame(advance);
        } else if (step + 1 < intent.path.length) {
          setPending((current) =>
            current === active ? { ...current, step: step + 1 } : current,
          );
        }
      };
      frame = requestAnimationFrame(advance);
    });
    return () => cancelAnimationFrame(frame);
  }, [active, reduced, game]);

  const intent = active?.intent;
  return {
    observeSubmit,
    intent,
    space:
      active?.intent.kind === "move" && !reduced
        ? active.intent.path[active.step]
        : undefined,
    waiting: Boolean(id && waitingFor === id),
    reduced,
    handoff,
    rollKey: display.rollKey,
    perspectiveKey: display.perspectiveKey,
  };
}
