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
