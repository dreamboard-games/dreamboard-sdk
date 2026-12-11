import { createStore } from "@tanstack/store";
import type { FeedbackCue } from "./feedback.js";
import type { HapticStyle } from "../../shared/haptics.js";

import type { PresentationBanner } from "../../shared/presentation-banner.js";
export type { PresentationBanner } from "../../shared/presentation-banner.js";
export interface PresentationBeat<View> {
  id: string;
  durationMs: number;
  /** Earliest elapsed time (ms) when dismiss() is accepted. Defaults to 0. */
  minDurationMs?: number;
  /** True for full-stage blocking announcements; false for non-blocking toasts. */
  blocking?: boolean;
  view: View;
  banner?: PresentationBanner;
  cue?: FeedbackCue;
  haptic?: HapticStyle;
  /** Optional zero-based sequence index forwarded to feedback.playFrame for pitch-stepped cues. */
  step?: number;
  /** Steps still to travel after this beat in a path move, for a countdown above the piece. */
  remaining?: number;
  /** Who or what the beat is about, such as the moving player's ID, for camera focus and callouts. */
  subject?: string;
  /**
   * The phase the UI shows while this beat plays. Defaults to the phase of
   * the frame before the change, so the previous screen stays up until its
   * moment finishes. Set it when a beat introduces the next screen.
   */
  phase?: string;
}

export interface PathBeatsOptions<View, Step = string> {
  /** Ordered destinations visited during the move (excluding the starting space). */
  path: readonly Step[];
  /** Builds the intermediate display view with the piece positioned at `step`. */
  viewAt(step: Step, index: number): View;
  /** Prefix for generated beat IDs (defaults to `"path"`). */
  idPrefix?: string;
  /** Duration of each step in ms (defaults to `180`). */
  stepMs?: number;
  /** Audio cue played on each hop (defaults to `"piece.hop"`). Pass `false` to silence. */
  cue?: FeedbackCue | false;
  /** Haptic style played on each hop (defaults to `"tick"`). Pass `false` to disable. */
  haptic?: HapticStyle | false;
  /** Whether hops block user input until complete (defaults to `true`). */
  blocking?: boolean;
  /** Who is moving; copied to each beat's `subject`. */
  subject?: string;
  /** Holds the landed view this long after the last hop, so the next turn never starts mid-motion. */
  settleMs?: number;
}

/** Expands a board movement path into step-by-step presentation beats for usePresentation. */
export function planPathBeats<View, Step = string>({
  path,
  viewAt,
  idPrefix = "path",
  stepMs = 180,
  cue = "piece.hop",
  haptic = "tick",
  blocking = true,
  subject,
  settleMs = 0,
}: PathBeatsOptions<View, Step>): PresentationBeat<View>[] {
  const beats: PresentationBeat<View>[] = path.map((space, index) => ({
    id: `${idPrefix}-${index}`,
    durationMs: stepMs,
    blocking,
    view: viewAt(space, index),
    cue: cue === false ? undefined : cue,
    haptic: haptic === false ? undefined : haptic,
    step: index,
    remaining: path.length - 1 - index,
    ...(subject === undefined ? {} : { subject }),
  }));
  const last = beats.at(-1);
  if (last && settleMs > 0)
    beats.push({
      id: `${idPrefix}-settle`,
      durationMs: settleMs,
      blocking,
      view: last.view,
      remaining: 0,
      ...(subject === undefined ? {} : { subject }),
    });
  return beats;
}
/** Holds projected display values only. New frames, seat changes, skips and disposal retire the old timer. */
export function presentationFeature<View>() {
  const state = createStore<PresentationBeat<View> | null>(null);
  const dismissible = createStore<boolean>(true);
  let timer: ReturnType<typeof setTimeout> | undefined;
  let unlockTimer: ReturnType<typeof setTimeout> | undefined;
  function clearTimers() {
    clearTimeout(timer);
    clearTimeout(unlockTimer);
    timer = undefined;
    unlockTimer = undefined;
  }
  function skip() {
    clearTimers();
    state.setState(() => null);
    dismissible.setState(() => true);
  }
  function dismiss() {
    if (!state.get() || !dismissible.get()) return false;
    skip();
    return true;
  }
  function present(
    beats: readonly PresentationBeat<View>[],
    reducedMotion = false,
  ) {
    clearTimers();
    let index = 0;
    function advance() {
      clearTimers();
      while (index < beats.length && beats[index].durationMs <= 0) index++;
      const beat = beats[index++];
      state.setState(() => beat ?? null);
      if (!beat) {
        dismissible.setState(() => true);
        return;
      }
      const lockMs = Math.min(beat.minDurationMs ?? 0, beat.durationMs);
      if (lockMs > 0) {
        dismissible.setState(() => false);
        unlockTimer = setTimeout(() => {
          unlockTimer = undefined;
          dismissible.setState(() => true);
        }, lockMs);
      } else {
        dismissible.setState(() => true);
      }
      timer = setTimeout(advance, beat.durationMs);
    }
    if (reducedMotion) skip();
    else advance();
  }
  return { state, dismissible, present, dismiss, skip, dispose: skip };
}
