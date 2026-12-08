import {
  presentationFeature,
  type PresentationBeat,
  type PresentationBanner,
  type GameEvent,
} from "@dreamboard-games/sdk";
import { useReducedMotion } from "motion/react";
import {
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import { useGame } from "../runtime";

export function usePresentation<View>(
  view: View | null,
  version: number | undefined,
  perspective: string | undefined,
  planBeats: (
    previous: View,
    next: View,
    events: readonly GameEvent[],
  ) => readonly PresentationBeat<View>[],
) {
  const [queue] = useState(presentationFeature<View>);
  const beat = useSyncExternalStore(
    (listener) => {
      const sub = queue.state.subscribe(listener);
      return () => sub.unsubscribe();
    },
    () => queue.state.get(),
    () => null,
  );
  const reduced = useReducedMotion();
  const game = useGame();
  const source = game.getOptions().source;
  // Derive the first beat before committing the new board, so flights see
  // the fourth card land before a trick is cleared.
  const [transition, setTransition] = useState(() => ({
    view,
    version,
    perspective,
    source,
    beats: [] as readonly PresentationBeat<View>[],
    continues: false,
  }));
  if (
    transition.version !== version ||
    transition.source !== source ||
    transition.perspective !== perspective
  ) {
    const consecutive =
      transition.source === source &&
      transition.perspective === perspective &&
      transition.version !== undefined &&
      version === transition.version + 1;
    const beats =
      consecutive && transition.view !== null && view !== null
        ? planBeats(transition.view, view, game.snapshot?.frame.events ?? [])
        : [];
    setTransition({
      view,
      version,
      perspective,
      source,
      beats,
      // A quick follow-up frame without moments of its own lets the running moment finish.
      continues: consecutive && !beats.some((item) => item.durationMs > 0),
    });
  }
  const applied = useRef<typeof transition | null>(null);
  useLayoutEffect(() => {
    applied.current = transition;
    if (reduced || !transition.continues)
      queue.present(transition.beats, Boolean(reduced));
  }, [transition, queue, reduced]);
  useEffect(() => () => queue.dispose(), [queue]);
  const current = reduced
    ? null
    : applied.current === transition || transition.continues
      ? beat
      : (transition.beats.find((item) => item.durationMs > 0) ?? null);
  useEffect(() => {
    if (current) game.feedback.play(current.cue, current.haptic);
  }, [game, current]);
  const announcement = reduced
    ? transition.beats.find((item) => item.banner)?.banner
    : undefined;
  return {
    // A moment carried over from an earlier frame keeps its banner, not its board.
    view: current && transition.beats.includes(current) ? current.view : view,
    beat: current,
    announcement,
    skip: queue.skip,
  };
}
export function StageBanner({
  title,
  subtitle,
  tone = "neutral",
  onSkip,
  skipLabel,
}: PresentationBanner & { onSkip?(): void; skipLabel?: string }) {
  const contents = (
    <span role="status" className="db-stage-banner-text">
      <strong>{title}</strong>
      {subtitle && <small>{subtitle}</small>}
    </span>
  );
  return onSkip ? (
    <button
      className="db-stage-banner"
      data-tone={tone}
      type="button"
      onClick={onSkip}
      aria-label={skipLabel ?? title}
    >
      {contents}
    </button>
  ) : (
    <div className="db-stage-banner" data-tone={tone}>
      {contents}
    </div>
  );
}
