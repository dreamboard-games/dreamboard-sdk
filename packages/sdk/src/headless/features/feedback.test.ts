import { createStore } from "@tanstack/store";
import { afterEach, describe, expect, it, vi } from "vitest";
import { createGameInstance } from "../instance.js";
import type { PluginPresentation } from "../sources/iframe.js";
import { createTestSource } from "../../testing/sources/test-source.js";
import { feedbackFeature, type FeedbackCue } from "./feedback.js";

function createFakeAudioContext() {
  const oscillators: Array<{
    type: OscillatorType;
    starts: number;
    frequency: number;
  }> = [];
  const gains: Array<{ values: number[] }> = [];
  const filters: Array<{ type: BiquadFilterType }> = [];
  const bufferSources: Array<{
    playbackRate: { value: number };
    starts: number;
  }> = [];
  const decoded: ArrayBuffer[] = [];

  class FakeAudioContext {
    state: AudioContextState = "running";
    currentTime = 0;
    sampleRate = 44100;
    destination = {};
    resume = vi.fn(async () => {
      this.state = "running";
    });
    close = vi.fn(async () => {
      this.state = "closed";
    });
    decodeAudioData = vi.fn(async (data: ArrayBuffer) => {
      decoded.push(data);
      return { length: 100 };
    });
    createBuffer(_channels: number, length: number) {
      const channel = new Float32Array(length);
      return {
        getChannelData: () => channel,
      };
    }
    createOscillator() {
      const entry = { type: "sine" as OscillatorType, starts: 0, frequency: 0 };
      oscillators.push(entry);
      return {
        get type() {
          return entry.type;
        },
        set type(value: OscillatorType) {
          entry.type = value;
        },
        frequency: {
          setValueAtTime: vi.fn((value: number) => {
            entry.frequency = value;
          }),
          exponentialRampToValueAtTime: vi.fn(),
        },
        connect: vi.fn((target: unknown) => target),
        start: vi.fn(() => {
          entry.starts += 1;
        }),
        stop: vi.fn(),
      };
    }
    createBiquadFilter() {
      const entry = { type: "lowpass" as BiquadFilterType };
      filters.push(entry);
      return {
        get type() {
          return entry.type;
        },
        set type(value: BiquadFilterType) {
          entry.type = value;
        },
        Q: { setValueAtTime: vi.fn() },
        frequency: {
          setValueAtTime: vi.fn(),
          exponentialRampToValueAtTime: vi.fn(),
        },
        connect: vi.fn((target: unknown) => target),
      };
    }
    createGain() {
      const entry = { values: [] as number[] };
      gains.push(entry);
      return {
        gain: {
          setValueAtTime: vi.fn((value: number) => {
            entry.values.push(value);
          }),
          exponentialRampToValueAtTime: vi.fn((value: number) => {
            entry.values.push(value);
          }),
        },
        connect: vi.fn((target: unknown) => target),
      };
    }
    createBufferSource() {
      const entry = { playbackRate: { value: 1 }, starts: 0 };
      bufferSources.push(entry);
      return {
        buffer: null,
        playbackRate: entry.playbackRate,
        connect: vi.fn((target: unknown) => target),
        start: vi.fn(() => {
          entry.starts += 1;
        }),
        stop: vi.fn(),
      };
    }
  }

  return {
    FakeAudioContext,
    oscillators,
    gains,
    filters,
    bufferSources,
    decoded,
  };
}

function createFakeEnvironment(muted = false) {
  const listeners = new Map<string, Set<() => void>>();
  const doc = {
    addEventListener: vi.fn((type: string, fn: () => void) => {
      const set = listeners.get(type) ?? new Set();
      set.add(fn);
      listeners.set(type, set);
    }),
    removeEventListener: vi.fn((type: string, fn: () => void) => {
      listeners.get(type)?.delete(fn);
    }),
  };
  const win = {
    matchMedia: vi.fn(() => ({ matches: false })),
  };
  const baseSource = createTestSource({
    me: "alice",
    players: [{ playerId: "alice", displayName: "Alice" }],
    version: 1,
    frame: {
      players: ["alice"],
      events: [],
      view: {},
      flow: {
        currentPhase: "play",
        activePlayers: ["alice"],
        simultaneousPhase: null,
      },
      availableInteractions: [],
      zones: {},
    },
  });
  const source = {
    ...baseSource,
    presentation: createStore<PluginPresentation>({
      mode: "play",
      preferences: { muted, haptics: true },
    }),
  };
  return {
    source,
    doc,
    win,
    unlock() {
      for (const fn of listeners.get("pointerdown") ?? []) fn();
    },
  };
}

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("feedbackFeature", () => {
  it("waits for a gesture on the receiving phone before vibrating locally", () => {
    const env = createFakeEnvironment();
    env.win.matchMedia.mockReturnValue({ matches: true });
    const userActivation = { hasBeenActive: false };
    const vibrate = vi.fn();
    vi.stubGlobal("document", env.doc);
    vi.stubGlobal("window", env.win);
    vi.stubGlobal("navigator", { userActivation, vibrate });
    const game = createGameInstance()({
      source: env.source,
      features: (core) => ({ feedback: feedbackFeature(core) }),
    });
    const disable = game.feedback.enable();
    game.feedback.playFrame(undefined, "light");
    expect(vibrate).not.toHaveBeenCalled();
    userActivation.hasBeenActive = true;
    game.feedback.playFrame(undefined, "light");
    expect(vibrate).toHaveBeenCalledOnce();
    disable();
    game.dispose();
  });

  it("pre-decodes built-in samples on unlock and routes sample playback through calibrated gain", async () => {
    const audio = createFakeAudioContext();
    const env = createFakeEnvironment();
    vi.stubGlobal("AudioContext", audio.FakeAudioContext);
    vi.stubGlobal("document", env.doc);
    vi.stubGlobal("window", env.win);

    const game = createGameInstance()({
      source: env.source,
      features: (core) => ({ feedback: feedbackFeature(core) }),
    });
    const disable = game.feedback.enable();
    env.unlock();

    // All 5 Kenney CC0 samples warm up immediately on first gesture.
    expect(audio.decoded.length).toBe(5);

    env.source.presentation.setState(() => ({
      mode: "play",
      preferences: {
        muted: false,
        haptics: true,
        volume: 0.25,
        suppressFrameFeedback: true,
      },
    }));
    game.feedback.playFrame("card.place");
    await Promise.resolve();
    expect(audio.bufferSources).toHaveLength(0);
    game.feedback.play("card.place");
    await Promise.resolve();
    expect(audio.bufferSources.length).toBe(1);
    expect(audio.gains[0]?.values).toContain(0.25);
    expect(audio.gains.some((g) => g.values.includes(0.62))).toBe(true);

    // Coalesces immediate duplicate card.place within the 90ms window.
    game.feedback.play("card.place");
    await Promise.resolve();
    expect(audio.bufferSources.length).toBe(1);

    disable();
    game.dispose();
  });

  it("synthesizes shaped acoustic voices for all synth cues and forwards step to custom overrides", () => {
    const audio = createFakeAudioContext();
    const env = createFakeEnvironment();
    vi.stubGlobal("AudioContext", audio.FakeAudioContext);
    vi.stubGlobal("document", env.doc);
    vi.stubGlobal("window", env.win);

    const custom = vi.fn();
    const game = createGameInstance()({
      source: env.source,
      features: (core) => ({
        feedback: feedbackFeature(core, {
          sounds: { "moment.callout": custom },
        }),
      }),
    });
    game.feedback.enable();
    env.unlock();

    const cues: FeedbackCue[] = [
      "button.tap",
      "card.select",
      "card.deselect",
      "card.invalid",
      "card.sweep",
      "turn.start",
      "moment.settle",
      "moment.win",
      "dice.roll",
      "dice.pickup",
      "dice.place",
      "piece.hop",
      "piece.slide",
    ];
    for (const cue of cues) {
      game.feedback.play(cue, undefined, 2);
    }
    expect(audio.oscillators.some((o) => o.type === "triangle")).toBe(true);
    expect(audio.filters.some((f) => f.type === "lowpass")).toBe(true);
    expect(audio.filters.some((f) => f.type === "bandpass")).toBe(true);

    game.feedback.play("moment.callout", undefined, 3);
    expect(custom).toHaveBeenCalledTimes(1);
    expect(custom.mock.calls[0]?.[1]).toBe(3);

    game.dispose();
  });

  it("does not play audio when host preferences are muted", () => {
    const audio = createFakeAudioContext();
    const env = createFakeEnvironment(true);
    vi.stubGlobal("AudioContext", audio.FakeAudioContext);
    vi.stubGlobal("document", env.doc);
    vi.stubGlobal("window", env.win);

    const game = createGameInstance()({
      source: env.source,
      features: (core) => ({ feedback: feedbackFeature(core) }),
    });
    game.feedback.enable();
    env.unlock();
    game.feedback.play("moment.win");
    expect(audio.oscillators.length).toBe(0);
    expect(audio.decoded.length).toBe(0);
    game.dispose();
  });

  it.each([
    { soundPack: "default", selectHz: 392, bounces: 6 },
    { soundPack: "wood", selectHz: 460, bounces: 9 },
  ] as const)(
    "uses $soundPack voices, shared cues, and authored overrides",
    ({ soundPack, selectHz, bounces }) => {
      const audio = createFakeAudioContext();
      const env = createFakeEnvironment();
      vi.stubGlobal("AudioContext", audio.FakeAudioContext);
      vi.stubGlobal("document", env.doc);
      const custom = vi.fn();
      const game = createGameInstance()({
        source: env.source,
        features: (core) => ({
          feedback: feedbackFeature(core, {
            soundPack,
            sounds: { "piece.hop": custom },
          }),
        }),
      });
      game.feedback.enable();
      env.unlock();

      game.feedback.play("piece.hop", undefined, 3);
      expect(custom).toHaveBeenCalledOnce();
      expect(audio.oscillators).toHaveLength(0);
      game.feedback.play("card.select");
      expect(audio.oscillators[0]?.frequency).toBe(selectHz);
      game.feedback.play("card.deselect");
      expect(audio.oscillators.at(-1)?.frequency).toBe(330);
      const beforeRoll = audio.oscillators.length;
      game.feedback.play("dice.roll");
      expect(audio.oscillators.length - beforeRoll).toBe(bounces * 2);
      game.dispose();
    },
  );

  it("synthesizes warm wooden knocks and extended dice bounces when soundPack is 'wood'", () => {
    const audio = createFakeAudioContext();
    const env = createFakeEnvironment();
    vi.stubGlobal("AudioContext", audio.FakeAudioContext);
    vi.stubGlobal("document", env.doc);
    vi.stubGlobal("window", env.win);

    const game = createGameInstance()({
      source: env.source,
      features: (core) => ({
        feedback: feedbackFeature(core, { soundPack: "wood" }),
      }),
    });
    game.feedback.enable();
    env.unlock();

    const woodCues: FeedbackCue[] = [
      "button.tap",
      "card.select",
      "card.invalid",
      "dice.roll",
      "piece.hop",
      "piece.slide",
    ];
    for (const cue of woodCues) {
      game.feedback.play(cue, undefined, 1);
    }

    // Wooden dice.roll plays 9 resonant bounces (each with 2 oscillators) + wood impacts for other cues.
    expect(audio.oscillators.length).toBeGreaterThanOrEqual(24);
    expect(audio.bufferSources.length).toBeGreaterThanOrEqual(12);
    game.dispose();
  });
});
