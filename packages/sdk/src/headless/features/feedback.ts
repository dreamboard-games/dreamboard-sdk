import { createHapticPlayer, type HapticStyle } from "../../shared/haptics.js";
import type { CoreInstance } from "../model.js";
import type { GameEvent } from "../../shared/protocol/frame.js";
import { diceHits } from "./dice-hits.js";
import { tableSounds } from "./table-sounds.js";

type DiceContacts =
  | readonly [number]
  | readonly [number, number, number]
  | readonly [number, number, number, number];
type SampleCue = keyof typeof tableSounds;
type SynthCue =
  | "button.tap"
  | "card.select"
  | "card.deselect"
  | "card.invalid"
  | "resource.spend"
  | "card.sweep"
  | "turn.start"
  | "moment.settle"
  | "moment.callout"
  | "moment.win"
  | "dice.pickup"
  | "dice.place"
  | "piece.hop"
  | "piece.slide";

export type FeedbackCue = SampleCue | SynthCue | "dice.roll";

export type FeedbackSoundPack = "default" | "wood";

export interface FeedbackOptions {
  /** Acoustic voice preset for tabletop cues. `"wood"` tunes dice and piece impacts for wooden boards and meeples. */
  soundPack?: FeedbackSoundPack;
  sounds?: Partial<
    Record<
      FeedbackCue,
      | string
      | ((context: AudioContext, step?: number, output?: AudioNode) => void)
    >
  >;
  onEvent?(
    event: GameEvent,
  ): { cue?: FeedbackCue; haptic?: HapticStyle } | void;
}

// Skip the quiet lead-in in the bundled recordings; authored samples start at zero.
const sampleMix: Record<SampleCue, { gain: number; offset: number }> = {
  "card.place": { gain: 0.62, offset: 0.105 },
  "card.slide": { gain: 0.34, offset: 0.125 },
  "card.deal": { gain: 0.48, offset: 0.04 },
  "card.flip": { gain: 0.52, offset: 0.038 },
  "resource.gain": { gain: 0.5, offset: 0.075 },
};

const coalesceMs: Partial<Record<FeedbackCue, number>> = {
  "card.slide": 45,
  "card.place": 90,
  "card.sweep": 140,
  "dice.roll": 120,
  "dice.pickup": 55,
  "dice.place": 50,
  "piece.hop": 50,
  "piece.slide": 90,
};

const noiseBuffers = new WeakMap<AudioContext, AudioBuffer>();

function getNoiseBuffer(context: AudioContext): AudioBuffer | null {
  if (typeof context.createBuffer !== "function") return null;
  let buffer = noiseBuffers.get(context);
  if (buffer) return buffer;
  const sampleRate = context.sampleRate || 44100;
  const length = Math.max(1, Math.floor(sampleRate * 0.25));
  buffer = context.createBuffer(1, length, sampleRate);
  const channel = buffer.getChannelData(0);
  // Mild pink-ish smoothing so filtered noise sounds like paper/felt rather than harsh static.
  let previous = 0;
  for (let i = 0; i < length; i++) {
    const white = Math.random() * 2 - 1;
    previous = previous * 0.45 + white * 0.55;
    channel[i] = previous;
  }
  noiseBuffers.set(context, buffer);
  return buffer;
}

function playNoiseBurst(
  context: AudioContext,
  output: AudioNode,
  at: number,
  options: {
    duration: number;
    frequency: number;
    endFrequency?: number;
    q: number;
    gain: number;
    attack?: number;
  },
) {
  const buffer = getNoiseBuffer(context);
  if (
    !buffer ||
    typeof context.createBufferSource !== "function" ||
    typeof context.createBiquadFilter !== "function"
  )
    return;
  const source = context.createBufferSource();
  source.buffer = buffer;
  const filter = context.createBiquadFilter();
  filter.type = "bandpass";
  filter.Q.setValueAtTime(options.q, at);
  filter.frequency.setValueAtTime(options.frequency, at);
  if (options.endFrequency !== undefined) {
    filter.frequency.exponentialRampToValueAtTime(
      Math.max(40, options.endFrequency),
      at + options.duration,
    );
  }
  const gain = context.createGain();
  const attack = options.attack ?? 0.004;
  gain.gain.setValueAtTime(0.0001, at);
  gain.gain.exponentialRampToValueAtTime(options.gain, at + attack);
  gain.gain.exponentialRampToValueAtTime(0.0001, at + options.duration);
  source.connect(filter).connect(gain).connect(output);
  source.start(at);
  source.stop(at + options.duration + 0.01);
}

function playTone(
  context: AudioContext,
  output: AudioNode,
  at: number,
  options: {
    frequency: number;
    endFrequency?: number;
    duration: number;
    gain: number;
    type?: OscillatorType;
    filterHz?: number;
    harmonic?: number;
  },
) {
  const oscillator = context.createOscillator();
  oscillator.type = options.type ?? "triangle";
  oscillator.frequency.setValueAtTime(options.frequency, at);
  if (options.endFrequency !== undefined) {
    oscillator.frequency.exponentialRampToValueAtTime(
      Math.max(30, options.endFrequency),
      at + options.duration,
    );
  }
  const gain = context.createGain();
  gain.gain.setValueAtTime(0.0001, at);
  gain.gain.exponentialRampToValueAtTime(options.gain, at + 0.006);
  gain.gain.exponentialRampToValueAtTime(0.0001, at + options.duration);

  if (options.filterHz && typeof context.createBiquadFilter === "function") {
    const filter = context.createBiquadFilter();
    filter.type = "lowpass";
    filter.frequency.setValueAtTime(options.filterHz, at);
    oscillator.connect(filter).connect(gain).connect(output);
  } else {
    oscillator.connect(gain).connect(output);
  }
  oscillator.start(at);
  oscillator.stop(at + options.duration + 0.015);

  if (options.harmonic) {
    const overtone = context.createOscillator();
    overtone.type = "sine";
    overtone.frequency.setValueAtTime(options.frequency * 2, at);
    const overtoneGain = context.createGain();
    overtoneGain.gain.setValueAtTime(0.0001, at);
    overtoneGain.gain.exponentialRampToValueAtTime(
      options.gain * options.harmonic,
      at + 0.006,
    );
    overtoneGain.gain.exponentialRampToValueAtTime(
      0.0001,
      at + options.duration * 0.65,
    );
    overtone.connect(overtoneGain).connect(output);
    overtone.start(at);
    overtone.stop(at + options.duration * 0.65 + 0.015);
  }
}

function playWoodKnock(
  context: AudioContext,
  output: AudioNode,
  at: number,
  options: {
    baseHz: number;
    gain: number;
    duration?: number;
    clickHz?: number;
    clickGain?: number;
  },
) {
  const duration = options.duration ?? 0.048;
  playTone(context, output, at, {
    frequency: options.baseHz,
    endFrequency: options.baseHz * 0.62,
    duration,
    gain: options.gain,
    type: "triangle",
    filterHz: 1150,
  });
  playTone(context, output, at, {
    frequency: options.baseHz * 1.92,
    endFrequency: options.baseHz * 1.38,
    duration: duration * 0.45,
    gain: options.gain * 0.42,
    type: "sine",
    filterHz: 1750,
  });
  playNoiseBurst(context, output, at, {
    duration: 0.015,
    frequency: options.clickHz ?? 1450,
    q: 2.0,
    gain: options.clickGain ?? options.gain * 0.72,
    attack: 0.002,
  });
}

type SynthVoice = (sound: {
  context: AudioContext;
  output: AudioNode;
  now: number;
  step: number;
  pitchScale: number;
}) => void;

type SynthPack = Record<SynthCue, SynthVoice>;

const defaultPack: SynthPack = {
  "button.tap"({ context, output, now }) {
    playNoiseBurst(context, output, now, {
      duration: 0.018,
      frequency: 1550,
      q: 1.8,
      gain: 0.075,
    });
    playTone(context, output, now, {
      frequency: 245,
      endFrequency: 118,
      duration: 0.036,
      gain: 0.085,
      type: "triangle",
      filterHz: 1100,
    });
  },
  "card.select"({ context, output, now, pitchScale }) {
    playNoiseBurst(context, output, now, {
      duration: 0.016,
      frequency: 2300,
      q: 1.9,
      gain: 0.06,
    });
    playTone(context, output, now, {
      frequency: 392 * pitchScale,
      endFrequency: 440 * pitchScale,
      duration: 0.072,
      gain: 0.11,
      type: "triangle",
      filterHz: 1850,
      harmonic: 0.25,
    });
  },
  "resource.spend"({ context, output, now }) {
    playTone(context, output, now, {
      frequency: 410,
      endFrequency: 240,
      duration: 0.085,
      gain: 0.1,
      type: "triangle",
    });
  },
  "card.deselect"({ context, output, now }) {
    playTone(context, output, now, {
      frequency: 330,
      endFrequency: 220,
      duration: 0.062,
      gain: 0.08,
      type: "triangle",
      filterHz: 1200,
    });
  },
  "card.invalid"({ context, output, now }) {
    playTone(context, output, now, {
      frequency: 130,
      endFrequency: 72,
      duration: 0.068,
      gain: 0.12,
      type: "triangle",
      filterHz: 420,
    });
    playTone(context, output, now + 0.072, {
      frequency: 102,
      endFrequency: 58,
      duration: 0.075,
      gain: 0.11,
      type: "triangle",
      filterHz: 360,
    });
  },
  "card.sweep"({ context, output, now }) {
    playNoiseBurst(context, output, now, {
      duration: 0.185,
      frequency: 1050,
      endFrequency: 360,
      q: 1.25,
      gain: 0.17,
      attack: 0.04,
    });
  },
  "turn.start"({ context, output, now }) {
    playTone(context, output, now, {
      frequency: 587.33,
      duration: 0.19,
      gain: 0.095,
      type: "triangle",
      filterHz: 2100,
      harmonic: 0.22,
    });
    playTone(context, output, now + 0.085, {
      frequency: 880,
      duration: 0.23,
      gain: 0.09,
      type: "triangle",
      filterHz: 2200,
      harmonic: 0.2,
    });
  },
  "moment.settle"({ context, output, now }) {
    playTone(context, output, now, {
      frequency: 261.63,
      duration: 0.19,
      gain: 0.085,
      type: "triangle",
      filterHz: 1400,
    });
    playTone(context, output, now + 0.036, {
      frequency: 392,
      duration: 0.22,
      gain: 0.075,
      type: "triangle",
      filterHz: 1400,
    });
  },
  "moment.callout"({ context, output, now }) {
    playTone(context, output, now, {
      frequency: 440,
      duration: 0.24,
      gain: 0.105,
      type: "triangle",
      filterHz: 2400,
      harmonic: 0.25,
    });
    playTone(context, output, now + 0.032, {
      frequency: 659.25,
      duration: 0.27,
      gain: 0.095,
      type: "triangle",
      filterHz: 2500,
      harmonic: 0.2,
    });
  },
  "moment.win"({ context, output, now }) {
    [392, 493.88, 587.33, 783.99].forEach((hz, index) => {
      playTone(context, output, now + index * 0.048, {
        frequency: hz,
        duration: index === 3 ? 0.34 : 0.24,
        gain: index === 3 ? 0.105 : 0.095,
        type: "triangle",
        filterHz: 2600,
        harmonic: 0.22,
      });
    });
  },
  "dice.pickup"({ context, output, now, pitchScale }) {
    // Crisp, dry resin lift off felt/cardstock: tiny high-Q click + short muted body tap.
    playNoiseBurst(context, output, now, {
      duration: 0.014,
      frequency: 2450,
      endFrequency: 1850,
      q: 2.4,
      gain: 0.068,
      attack: 0.002,
    });
    playTone(context, output, now, {
      frequency: 420 * pitchScale,
      endFrequency: 540 * pitchScale,
      duration: 0.022,
      gain: 0.052,
      type: "triangle",
      filterHz: 1350,
    });
  },
  "dice.place"({ context, output, now, pitchScale }) {
    // Solid acrylic-on-cardstock clack followed by a quiet micro-settle tap.
    playNoiseBurst(context, output, now, {
      duration: 0.018,
      frequency: 1480,
      endFrequency: 920,
      q: 2.2,
      gain: 0.11,
      attack: 0.002,
    });
    playTone(context, output, now, {
      frequency: 330 * pitchScale,
      endFrequency: 145 * pitchScale,
      duration: 0.034,
      gain: 0.092,
      type: "triangle",
      filterHz: 1250,
    });
    playNoiseBurst(context, output, now + 0.024, {
      duration: 0.012,
      frequency: 2050,
      q: 2.6,
      gain: 0.042,
      attack: 0.002,
    });
    playTone(context, output, now + 0.024, {
      frequency: 240 * pitchScale,
      endFrequency: 150 * pitchScale,
      duration: 0.02,
      gain: 0.036,
      type: "triangle",
      filterHz: 1100,
    });
  },
  "piece.hop"({ context, output, now, step, pitchScale }) {
    const hopHz = (460 + step * 45) * (1 + (pitchScale - 1) * 0.15);
    playNoiseBurst(context, output, now, {
      duration: 0.015,
      frequency: 1900,
      q: 2.0,
      gain: 0.06,
    });
    playTone(context, output, now, {
      frequency: hopHz,
      endFrequency: hopHz * 0.65,
      duration: 0.052,
      gain: 0.095,
      type: "triangle",
      filterHz: 1800,
      harmonic: 0.18,
    });
  },
  "piece.slide"({ context, output, now }) {
    playNoiseBurst(context, output, now, {
      duration: 0.18,
      frequency: 380,
      endFrequency: 880,
      q: 1.4,
      gain: 0.13,
      attack: 0.025,
    });
    playTone(context, output, now, {
      frequency: 260,
      endFrequency: 420,
      duration: 0.16,
      gain: 0.055,
      type: "triangle",
      filterHz: 1100,
    });
  },
};

const synthPacks: Record<FeedbackSoundPack, SynthPack> = {
  default: defaultPack,
  wood: {
    ...defaultPack,
    "button.tap"({ context, output, now }) {
      playWoodKnock(context, output, now, {
        baseHz: 290,
        gain: 0.095,
        duration: 0.042,
        clickHz: 1420,
      });
    },
    "card.select"({ context, output, now, pitchScale }) {
      playWoodKnock(context, output, now, {
        baseHz: 460 * (1 + (pitchScale - 1) * 0.2),
        gain: 0.085,
        duration: 0.036,
        clickHz: 1950,
      });
    },
    "card.invalid"({ context, output, now }) {
      playWoodKnock(context, output, now, {
        baseHz: 165,
        gain: 0.12,
        duration: 0.062,
        clickHz: 680,
      });
      playWoodKnock(context, output, now + 0.082, {
        baseHz: 132,
        gain: 0.11,
        duration: 0.072,
        clickHz: 560,
      });
    },
    "piece.hop"({ context, output, now, step }) {
      const baseHz = 300 + step * 28;
      playWoodKnock(context, output, now, {
        baseHz,
        gain: 0.115,
        duration: 0.054,
        clickHz: 1500 + step * 65,
      });
    },
    "piece.slide"({ context, output, now }) {
      playNoiseBurst(context, output, now, {
        duration: 0.14,
        frequency: 420,
        endFrequency: 780,
        q: 1.5,
        gain: 0.085,
        attack: 0.02,
      });
      playWoodKnock(context, output, now + 0.115, {
        baseHz: 265,
        gain: 0.11,
        duration: 0.052,
        clickHz: 1320,
      });
    },
  },
};

/** Browser feedback belongs to one game lifetime and reads current host preferences on every cue. */
export function feedbackFeature<G>(
  game: CoreInstance<G>,
  options: FeedbackOptions = {},
) {
  const soundPack = options.soundPack ?? "default";
  const synth = synthPacks[soundPack];
  let audio: AudioContext | undefined;
  let output: GainNode | undefined;
  let active = false;
  const localHaptics = createHapticPlayer();
  let stopImpacts: (() => void) | undefined;
  const lastPlayed = new Map<FeedbackCue, number>();
  const samples = new Map<string, Promise<AudioBuffer>>();
  const prefs = () => game.getOptions().source.presentation?.get().preferences;

  function decodeSample(context: AudioContext, sample: string) {
    let decoded = samples.get(sample);
    if (!decoded) {
      decoded = context.decodeAudioData(
        Uint8Array.from(atob(sample), (c) => c.charCodeAt(0)).buffer,
      );
      // Swallow background pre-decode errors so unhandled rejections never leak.
      void decoded.catch(() => {});
      samples.set(sample, decoded);
    }
    return decoded;
  }

  function warmSamples(context: AudioContext) {
    if (typeof context.decodeAudioData !== "function") return;
    for (const sample of Object.values(tableSounds)) {
      decodeSample(context, sample);
    }
    if (options.sounds) {
      for (const override of Object.values(options.sounds)) {
        if (typeof override === "string") decodeSample(context, override);
      }
    }
  }

  function unlock() {
    if (typeof AudioContext === "undefined" || prefs()?.muted) return;
    if (!audio) {
      audio = new AudioContext({ latencyHint: "interactive" });
      output = audio.createGain();
      output.connect(audio.destination);
      warmSamples(audio);
    }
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
    output = undefined;
    samples.clear();
    lastPlayed.clear();
    stopImpacts?.();
    localHaptics.cancel();
  }
  // Schedule against the audio clock so decoding and JS frame timing don't
  // move the impacts. A reroll can cancel even a still-decoding throw.
  function scheduleDice(
    context: AudioContext,
    destination: AudioNode,
    contactsMs: DiceContacts,
  ) {
    const start = context.currentTime;
    const wood = soundPack === "wood";
    const sources: AudioBufferSourceNode[] = [];
    let cancelled = false;
    const first = Math.floor(Math.random() * diceHits.length);
    const rate = (wood ? 0.74 : 1.17) * (0.96 + Math.random() * 0.08);
    // Bring out the wooden table's low resonance beneath the sharp die click.
    let mix = destination;
    if (wood) {
      const body = context.createBiquadFilter();
      body.type = "lowshelf";
      body.frequency.setValueAtTime(700, start);
      body.gain.setValueAtTime(8, start);
      body.connect(destination);
      mix = body;
    }
    contactsMs.forEach((ms, i) => {
      const hit = diceHits[(first + i) % diceHits.length];
      void decodeSample(context, hit)
        .then((buffer) => {
          if (cancelled || context !== audio || prefs()?.muted) return;
          const at = start + ms / 1000;
          const node = context.createBufferSource();
          node.buffer = buffer;
          node.playbackRate.value = rate * (1 + i * 0.035);
          const gain = context.createGain();
          gain.gain.setValueAtTime(0.52 * 0.5 ** i, at);
          if (wood) {
            const treble = context.createBiquadFilter();
            treble.type = "lowpass";
            treble.frequency.setValueAtTime(4000 - 650 * i, at);
            node.connect(treble).connect(gain);
          } else {
            node.connect(gain);
          }
          gain.connect(mix);
          node.start(at);
          sources.push(node);
        })
        .catch(() => {});
    });
    return () => {
      cancelled = true;
      for (const node of sources) node.stop();
    };
  }

  function playCue(
    cue?: FeedbackCue,
    haptic?: HapticStyle,
    step = 0,
    diceContactsMs?: DiceContacts,
  ) {
    const timedDie =
      cue === "dice.roll" && diceContactsMs && !options.sounds?.[cue];
    if (!active) return;
    if (cue) {
      const windowMs = coalesceMs[cue];
      if (windowMs !== undefined) {
        const now = performance.now();
        const previous = lastPlayed.get(cue) ?? -Infinity;
        if (now - previous < windowMs) {
          // Pool members have distinct landings but share an authored full-roll override.
          if (!timedDie || diceContactsMs.length === 1) return;
          haptic = undefined;
        } else {
          lastPlayed.set(cue, now);
        }
      }
    }
    if (
      haptic &&
      prefs()?.haptics !== false &&
      window.matchMedia("(pointer: coarse)").matches
    ) {
      const source = game.getOptions().source;
      // Other players can advance the turn before this phone is touched.
      if (
        !source.playHaptic?.(haptic) &&
        navigator.userActivation?.hasBeenActive !== false
      )
        localHaptics.play(haptic);
    }
    const context = audio;
    if (
      !cue ||
      !context ||
      !output ||
      // WebKit can still be resuming from pointerdown on the first click.
      // Future impacts can already be queued on its suspended audio clock.
      (context.state !== "running" &&
        !(timedDie && context.state === "suspended")) ||
      prefs()?.muted
    )
      return;
    const destination = output;
    destination.gain.setValueAtTime(prefs()?.volume ?? 1, context.currentTime);
    const override = options.sounds?.[cue];
    if (typeof override === "function") {
      override(context, step, destination);
      return;
    }
    const sample =
      override ??
      (cue in tableSounds ? tableSounds[cue as SampleCue] : undefined);
    if (sample) {
      const mix = cue in sampleMix ? sampleMix[cue as SampleCue] : undefined;
      const decoded = decodeSample(context, sample);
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
          const gain = context.createGain();
          gain.gain.setValueAtTime(mix?.gain ?? 0.55, context.currentTime);
          node.connect(gain).connect(destination);
          node.start(0, override ? 0 : mix?.offset);
        })
        .catch(() => {});
      return;
    }
    if (cue === "dice.roll") {
      return scheduleDice(
        context,
        destination,
        diceContactsMs ?? [0, 160, 256],
      );
    }
    const clampedStep = Math.max(0, Math.min(step, 8));
    synth[cue as SynthCue]({
      context,
      output: destination,
      now: context.currentTime,
      step: clampedStep,
      pitchScale: 2 ** (clampedStep / 12),
    });
  }
  function play(cue?: FeedbackCue, haptic?: HapticStyle, step = 0) {
    playCue(cue, haptic, step);
  }
  /** Schedule one die's contacts relative to launch. Cancel on interruption. */
  function playDiceRoll(contactsMs: DiceContacts, haptics = true) {
    const stopAudio = playCue("dice.roll", undefined, 0, contactsMs);
    if (!active || !haptics) return stopAudio;
    stopImpacts?.();
    const source = game.getOptions().source;
    const seat = game.snapshot?.me;
    if (prefs()?.suppressFrameFeedback || prefs()?.haptics === false)
      return stopAudio;
    // The leader of a pool owns the contacts. A reduced-motion roll just lands.
    const timers: ReturnType<typeof setTimeout>[] = [];
    const styles = ["dice", "light", "tick"] as const;
    contactsMs.forEach((delay, index) => {
      const style = index === contactsMs.length - 1 ? "medium" : styles[index]!;
      const impact = () => {
        if (source === game.getOptions().source && seat === game.snapshot?.me)
          playFrame(undefined, style);
      };
      if (delay === 0) impact();
      else timers.push(setTimeout(impact, delay));
    });
    const cancel = () => {
      timers.forEach(clearTimeout);
      if (stopImpacts === cancel) stopImpacts = undefined;
    };
    stopImpacts = cancel;
    return () => {
      cancel();
      stopAudio?.();
    };
  }
  function playFrame(cue?: FeedbackCue, haptic?: HapticStyle, step = 0) {
    if (!prefs()?.suppressFrameFeedback) play(cue, haptic, step);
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
      playFrame("turn.start", "light");
    for (const event of next.frame.events) {
      const feedback = options.onEvent?.(event);
      if (feedback) playFrame(feedback.cue, feedback.haptic);
    }
  });
  return {
    root: { feedback: { play, playDiceRoll, playFrame, enable } },
    dispose() {
      unsubscribe();
      disable();
    },
  };
}
