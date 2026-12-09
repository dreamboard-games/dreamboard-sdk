import { createStore } from "@tanstack/store";
import type { FeedbackCue } from "./feedback.js";
import type { HapticStyle } from "../../shared/haptics.js";

import type { PresentationBanner } from "../../shared/presentation-banner.js";
export type { PresentationBanner } from "../../shared/presentation-banner.js";
export interface PresentationBeat<View> {
  id: string;
  durationMs: number;
  view: View;
  banner?: PresentationBanner;
  cue?: FeedbackCue;
  haptic?: HapticStyle;
}
/** Holds projected display values only. New frames, seat changes, skips and disposal retire the old timer. */
export function presentationFeature<View>() {
  const state = createStore<PresentationBeat<View> | null>(null);
  let timer: ReturnType<typeof setTimeout> | undefined;
  function skip() {
    clearTimeout(timer);
    timer = undefined;
    state.setState(() => null);
  }
  function present(
    beats: readonly PresentationBeat<View>[],
    reducedMotion = false,
  ) {
    clearTimeout(timer);
    let index = 0;
    function advance() {
      while (index < beats.length && beats[index].durationMs <= 0) index++;
      const beat = beats[index++];
      state.setState(() => beat ?? null);
      if (beat) timer = setTimeout(advance, beat.durationMs);
    }
    if (reducedMotion) skip();
    else advance();
  }
  return { state, present, skip, dispose: skip };
}
