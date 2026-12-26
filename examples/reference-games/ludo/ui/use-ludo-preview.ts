import { useLayoutEffect, useState } from "react";
import { useGame, useActionPreview, type GameView } from "./game";

export const HOP_MS = 165;
export type LudoIntent =
  | { kind: "roll" }
  | ({ kind: "move" } & Pick<
      GameView["legalMoves"][number],
      "tokenId" | "tokenNumber" | "fromSpace" | "path"
    >);

export function useLudoPreview() {
  const game = useGame();
  const source = game.getOptions().source;
  const {
    active: intent,
    handoff,
    markDisplayed,
    getSubmitHandler,
  } = useActionPreview();
  const [waitingFor, setWaitingFor] = useState<string>();
  const [hop, setHop] = useState({ intent, step: 0 });
  if (hop.intent !== intent) setHop({ intent, step: 0 });

  // Only change the die's animation key for a roll that still needs a toss.
  const seq = game.view?.rollSeq;
  const seat = game.snapshot?.me;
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

  const id = intent ? game.request?.clientActionId : undefined;
  if (waitingFor && waitingFor !== id) setWaitingFor(undefined);
  useLayoutEffect(() => {
    if (!id) return;
    const timer = window.setTimeout(() => setWaitingFor(id), 1500);
    return () => window.clearTimeout(timer);
  }, [id]);

  const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  useLayoutEffect(() => {
    if (!intent || reduced) return;

    // A result that wins the first animation frame gets the ordinary committed
    // animation and cue. Track the unfinished part of each hop without rendering
    // React again until its target changes.
    let frame = requestAnimationFrame((started) => {
      const { step } = hop;
      markDisplayed(step, HOP_MS);
      if (intent.kind === "roll") {
        game.feedback.play("dice.roll");
        return;
      }
      game.feedback.play("piece.hop", "tick", step);
      const advance = (now: number) => {
        const remainingMs = Math.max(0, HOP_MS - (now - started));
        markDisplayed(step, remainingMs);
        if (remainingMs > 0) {
          frame = requestAnimationFrame(advance);
        } else if (step + 1 < intent.path.length) {
          setHop((current) =>
            current === hop ? { intent, step: step + 1 } : current,
          );
        }
      };
      frame = requestAnimationFrame(advance);
    });
    return () => cancelAnimationFrame(frame);
  }, [hop, intent, reduced, game, markDisplayed]);

  return {
    getSubmitHandler,
    intent,
    space:
      intent?.kind === "move" && !reduced ? intent.path[hop.step] : undefined,
    waiting: Boolean(id && waitingFor === id),
    reduced,
    handoff,
    rollKey: display.rollKey,
    perspectiveKey: display.perspectiveKey,
  };
}
