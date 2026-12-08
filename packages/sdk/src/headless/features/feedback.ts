import { hapticPatterns, type HapticStyle } from "../../shared/haptics.js";
import type { CoreInstance } from "../model.js";
import type { GameEvent } from "../../shared/protocol/frame.js";
import { tableSounds } from "./table-sounds.js";

const notes = {
  "card.select": [520],
  "card.deselect": [320],
  "card.invalid": [95, 65],
  "turn.start": [440, 660],
  "moment.callout": [330, 495],
  "moment.win": [392, 494, 587],
} as const;
export type FeedbackCue = keyof typeof notes | keyof typeof tableSounds;
export interface FeedbackOptions {
  sounds?: Partial<
    Record<FeedbackCue, string | ((context: AudioContext) => void)>
  >;
  onEvent?(
    event: GameEvent,
  ): { cue?: FeedbackCue; haptic?: HapticStyle } | void;
}
/** Browser feedback belongs to one game lifetime and reads current host preferences on every cue. */
export function feedbackFeature<G>(
  game: CoreInstance<G>,
  options: FeedbackOptions = {},
) {
  let audio: AudioContext | undefined;
  let active = false;
  let lastSlide = -Infinity;
  const samples = new Map<string, Promise<AudioBuffer>>();
  const prefs = () => game.getOptions().source.presentation?.get().preferences;
  function unlock() {
    if (typeof AudioContext === "undefined" || prefs()?.muted) return;
    audio ??= new AudioContext();
    if (audio.state === "suspended") void audio.resume().catch(() => {});
  }
  function enable() {
    active = true;
    document.addEventListener("pointerdown", unlock, true);
    document.addEventListener("keydown", unlock, true);
    return disable;
  }
  function disable() {
    if (!active) return;
    active = false;
    document.removeEventListener("pointerdown", unlock, true);
    document.removeEventListener("keydown", unlock, true);
    if (audio) void audio.close().catch(() => {});
    audio = undefined;
    samples.clear();
  }
  function play(cue?: FeedbackCue, haptic?: HapticStyle, step = 0) {
    if (!active) return;
    if (cue === "card.slide") {
      const now = performance.now();
      if (now - lastSlide < 45) return;
      lastSlide = now;
    }
    if (
      haptic &&
      prefs()?.haptics !== false &&
      window.matchMedia("(pointer: coarse)").matches
    ) {
      const source = game.getOptions().source;
      if (!source.playHaptic?.(haptic))
        navigator.vibrate?.(hapticPatterns[haptic]);
    }
    const context = audio;
    if (!cue || !context || context.state !== "running" || prefs()?.muted)
      return;
    const override = options.sounds?.[cue];
    if (typeof override === "function") {
      override(context);
      return;
    }
    const sample =
      override ??
      (cue in tableSounds
        ? tableSounds[cue as keyof typeof tableSounds]
        : undefined);
    if (sample) {
      let decoded = samples.get(sample);
      if (!decoded) {
        decoded = context.decodeAudioData(
          Uint8Array.from(atob(sample), (c) => c.charCodeAt(0)).buffer,
        );
        samples.set(sample, decoded);
      }
      void decoded
        .then((buffer) => {
          if (
            context !== audio ||
            context.state !== "running" ||
            prefs()?.muted
          )
            return;
          const node = context.createBufferSource();
          node.buffer = buffer;
          node.playbackRate.value =
            0.96 + Math.random() * 0.08 + Math.min(step, 8) * 0.015;
          node.connect(context.destination);
          node.start();
        })
        .catch(() => {});
      return;
    }
    notes[cue as keyof typeof notes].forEach((hz, i) => {
      const at = context.currentTime + i * 0.08;
      const oscillator = context.createOscillator();
      const gain = context.createGain();
      oscillator.frequency.value = hz * 2 ** (Math.min(step, 12) / 12);
      gain.gain.setValueAtTime(0.001, at);
      gain.gain.exponentialRampToValueAtTime(0.075, at + 0.006);
      gain.gain.exponentialRampToValueAtTime(0.001, at + 0.11);
      oscillator.connect(gain).connect(context.destination);
      oscillator.start(at);
      oscillator.stop(at + 0.12);
    });
  }
  // Subscribe lazily: features are composed before the complete model exists.
  let last = game.snapshot;
  const unsubscribe = game.subscribe(() => {
    const next = game.snapshot;
    const previous = last;
    last = next;
    if (
      !previous ||
      !next ||
      previous.me !== next.me ||
      next.version !== previous.version + 1
    )
      return;
    if (
      !previous.frame.flow.activePlayers.includes(previous.me) &&
      next.frame.flow.activePlayers.includes(next.me)
    )
      play("turn.start", "light");
    for (const event of next.frame.events) {
      const feedback = options.onEvent?.(event);
      if (feedback) play(feedback.cue, feedback.haptic);
    }
  });
  return {
    root: { feedback: { play, enable } },
    dispose() {
      unsubscribe();
      disable();
    },
  };
}
