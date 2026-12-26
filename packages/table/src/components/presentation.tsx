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
  type CSSProperties,
  type ReactNode,
} from "react";
import { useGame } from "../runtime";
import { usePresentationHandoff, type ActionHandoff } from "./action-preview";

const ribbonSparks: readonly [number, number][] = [
  [-110, -44],
  [-72, -62],
  [-28, -68],
  [30, -64],
  [78, -54],
  [116, -34],
  [-96, 38],
  [-44, 56],
  [48, 52],
  [102, 36],
];

/**
 * Plays the beats `planBeats` derives from each committed change. While a beat
 * plays, `view` and `phase` hold the moment being shown, so a screen chosen by
 * phase stays up until its moment ends. It also tells the host whether the UI
 * is still presenting, so hosts can hold bot turns until it has finished.
 */
export function usePresentation<View, Phase extends string = string>(
  view: View | null,
  version: number | undefined,
  perspective: string | undefined,
  planBeats: (
    previous: View,
    next: View,
    events: readonly GameEvent[],
    handoff?: ActionHandoff,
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
  const dismissible = useSyncExternalStore(
    (listener) => {
      const sub = queue.dismissible.subscribe(listener);
      return () => sub.unsubscribe();
    },
    () => queue.dismissible.get(),
    () => true,
  );
  const reduced = useReducedMotion();
  const game = useGame();
  const handoff = usePresentationHandoff();
  const source = game.getOptions().source;
  const livePhase = (game.snapshot?.frame.flow.currentPhase ??
    null) as Phase | null;
  const liveActivePlayers: readonly string[] =
    game.snapshot?.frame.flow.activePlayers ?? [];
  // Derive the first beat before committing the new board, so flights see
  // the fourth card land before a trick is cleared.
  const [transition, setTransition] = useState(() => ({
    view,
    version,
    perspective,
    source,
    phase: livePhase,
    heldPhase: livePhase,
    activePlayers: liveActivePlayers,
    heldActivePlayers: liveActivePlayers,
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
        ? planBeats(
            transition.view,
            view,
            game.snapshot?.frame.events ?? [],
            !reduced &&
              version === game.snapshot?.version &&
              perspective === game.snapshot?.me
              ? handoff
              : undefined,
          )
        : [];
    setTransition({
      view,
      version,
      perspective,
      source,
      phase: livePhase,
      heldPhase: transition.phase,
      activePlayers: liveActivePlayers,
      heldActivePlayers: transition.activePlayers,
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
  const pendingFirst =
    applied.current !== transition && !transition.continues
      ? (transition.beats.find((item) => item.durationMs > 0) ?? null)
      : null;
  const current = reduced ? null : (pendingFirst ?? beat);
  const canSkip =
    reduced || !current
      ? true
      : pendingFirst
        ? !(pendingFirst.minDurationMs && pendingFirst.minDurationMs > 0)
        : dismissible;
  useEffect(() => {
    if (current)
      game.feedback.playFrame(current.cue, current.haptic, current.step);
  }, [game, current]);
  const announcement = reduced
    ? transition.beats.find((item) => item.banner)?.banner
    : undefined;
  const busy = current !== null;
  useEffect(() => () => source.reportPresentation?.(null), [source]);
  useEffect(() => {
    source.reportPresentation?.(
      version === undefined ? null : { version, busy },
    );
  }, [source, version, busy]);
  // A moment carried over from an earlier frame keeps its banner, not its board.
  const holding = current !== null && transition.beats.includes(current);
  const activePlayers = holding
    ? transition.heldActivePlayers
    : liveActivePlayers;
  const isMyTurn = Boolean(perspective && activePlayers.includes(perspective));
  return {
    view: holding ? current.view : view,
    /** The phase on screen: the beat's own, the previous frame's while its moments play, then the live phase. */
    phase: ((holding ? (current.phase ?? transition.heldPhase) : null) ??
      livePhase) as Phase | null,
    /** Active players synchronized with `view` and `phase` so turn handoff beats never flash viewer-only prompts early. */
    activePlayers,
    /** True when `perspective` is active in the presented frame. */
    isMyTurn,
    /** True while any beat plays. Hosts hold bot turns until it is false. */
    busy,
    beat: current,
    canSkip,
    announcement,
    dismiss: queue.dismiss,
    skip: queue.skip,
  };
}

export type StageBannerVariant = "pill" | "ribbon" | "toast";
/** How much a ribbon darkens the table: keep `"dim"` for the few moments that end a round or the game. */
export type StageBannerScrim = "dim" | "soft" | "none";

export function StageBanner({
  eyebrow,
  title,
  subtitle,
  tone = "neutral",
  variant = "pill",
  scrim = "dim",
  media,
  canSkip = true,
  dismissLabel,
  onSkip,
  skipLabel,
}: PresentationBanner & {
  variant?: StageBannerVariant;
  /** Ribbon only. Defaults to `"dim"`. */
  scrim?: StageBannerScrim;
  media?: ReactNode;
  canSkip?: boolean;
  dismissLabel?: string;
  onSkip?(): void;
  skipLabel?: string;
}) {
  if (variant === "ribbon") {
    const interactive = Boolean(onSkip);
    const body = (
      <>
        <div
          className="db-stage-ribbon"
          data-has-media={media ? "true" : undefined}
        >
          <span
            className="db-stage-ribbon-rule"
            data-edge="top"
            aria-hidden="true"
          />
          <span
            className="db-stage-ribbon-rule"
            data-edge="bottom"
            aria-hidden="true"
          />
          <span className="db-stage-ribbon-glint" aria-hidden="true" />
          {tone === "win" && (
            <span className="db-stage-ribbon-sparks" aria-hidden="true">
              {ribbonSparks.map(([tx, ty], i) => (
                <i
                  key={i}
                  style={
                    {
                      "--tx": `${tx}px`,
                      "--ty": `${ty}px`,
                    } as CSSProperties
                  }
                />
              ))}
            </span>
          )}
          <div className="db-stage-ribbon-body">
            {media && <div className="db-stage-ribbon-media">{media}</div>}
            <span role="status" className="db-stage-banner-text">
              {eyebrow && (
                <em className="db-stage-banner-eyebrow">{eyebrow}</em>
              )}
              <strong>{title}</strong>
              {subtitle && <small>{subtitle}</small>}
            </span>
          </div>
        </div>
        {dismissLabel && (
          <span
            className="db-stage-banner-hint"
            data-ready={canSkip || undefined}
            aria-hidden={!canSkip}
          >
            {dismissLabel}
          </span>
        )}
      </>
    );
    return interactive ? (
      <button
        className="db-stage-banner"
        data-variant="ribbon"
        data-scrim={scrim}
        data-tone={tone}
        data-can-skip={canSkip || undefined}
        type="button"
        onClick={() => {
          if (canSkip) onSkip?.();
        }}
        aria-label={skipLabel ?? title}
      >
        {body}
      </button>
    ) : (
      <div
        className="db-stage-banner"
        data-variant="ribbon"
        data-scrim={scrim}
        data-tone={tone}
      >
        {body}
      </div>
    );
  }

  if (variant === "toast") {
    return (
      <div className="db-stage-banner" data-variant="toast" data-tone={tone}>
        <span role="status" className="db-stage-banner-text">
          {media && <span className="db-stage-toast-media">{media}</span>}
          {eyebrow && <em className="db-stage-banner-eyebrow">{eyebrow}</em>}
          <strong>{title}</strong>
          {subtitle && <small>{subtitle}</small>}
        </span>
      </div>
    );
  }

  const contents = (
    <span role="status" className="db-stage-banner-text">
      {eyebrow && <em className="db-stage-banner-eyebrow">{eyebrow}</em>}
      <strong>{title}</strong>
      {subtitle && <small>{subtitle}</small>}
    </span>
  );
  return onSkip ? (
    <button
      className="db-stage-banner"
      data-tone={tone}
      data-can-skip={canSkip || undefined}
      type="button"
      onClick={() => {
        if (canSkip) onSkip();
      }}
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
