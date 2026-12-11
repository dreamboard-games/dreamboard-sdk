import { describe, expect, it, vi } from "vitest";
import {
  AmbientCommandSchema,
  BUILT_IN_AMBIENT_TRACK_IDS,
  ambientCommandsEqual,
  isBuiltInAmbientTrackId,
} from "./ambient.js";
import {
  DREAMBOARD_PLUGIN_PROTOCOL,
  DREAMBOARD_PLUGIN_PROTOCOL_VERSION,
  type PluginToHostEnvelope,
} from "./protocol/protocol.js";
import { PluginToHostPayloadSchema } from "./protocol/schema.js";
import { iframeSource } from "../headless/sources/iframe.js";

describe("ambient contract", () => {
  it("validates built-in track ids and normalized asset paths", () => {
    expect(BUILT_IN_AMBIENT_TRACK_IDS).toContain("velvet-parlor");
    expect(BUILT_IN_AMBIENT_TRACK_IDS).toContain("lofi-tabletop");
    expect(BUILT_IN_AMBIENT_TRACK_IDS).toContain("lofi-rainy-study");
    expect(isBuiltInAmbientTrackId("velvet-parlor")).toBe(true);
    expect(isBuiltInAmbientTrackId("unknown-track")).toBe(false);

    expect(
      AmbientCommandSchema.parse({
        source: { track: "velvet-parlor" },
        volume: 0.75,
        fadeMs: 1500,
        loop: true,
      }),
    ).toEqual({
      source: { track: "velvet-parlor" },
      volume: 0.75,
      fadeMs: 1500,
      loop: true,
    });

    expect(
      PluginToHostPayloadSchema.parse({
        type: "runtime.ambient",
        ambient: { source: { assetPath: "assets/audio/theme.ogg" } },
      }),
    ).toEqual({
      type: "runtime.ambient",
      ambient: { source: { assetPath: "assets/audio/theme.ogg" } },
    });

    expect(
      PluginToHostPayloadSchema.parse({
        type: "runtime.ambient",
        ambient: null,
      }),
    ).toEqual({ type: "runtime.ambient", ambient: null });

    expect(
      AmbientCommandSchema.safeParse({
        source: { assetPath: "../secret.ogg" },
      }).success,
    ).toBe(false);
    expect(
      AmbientCommandSchema.safeParse({
        source: { assetPath: "https://example.com/music.mp3" },
      }).success,
    ).toBe(false);
    expect(
      AmbientCommandSchema.safeParse({
        source: { track: "velvet-parlor" },
        volume: 1.5,
      }).success,
    ).toBe(false);
  });

  it("compares ambient commands structurally", () => {
    expect(ambientCommandsEqual(null, null)).toBe(true);
    expect(
      ambientCommandsEqual(
        { source: { track: "lofi-tabletop" }, volume: 0.5 },
        { source: { track: "lofi-tabletop" }, volume: 0.5 },
      ),
    ).toBe(true);
    expect(
      ambientCommandsEqual(
        { source: { track: "lofi-tabletop" }, volume: 0.5 },
        { source: { track: "lofi-tabletop" }, volume: 0.8 },
      ),
    ).toBe(false);
    expect(
      ambientCommandsEqual(
        { source: { track: "lofi-tabletop" } },
        { source: { assetPath: "assets/music.ogg" } },
      ),
    ).toBe(false);
  });

  it("buffers, flushes, dedupes runtime.ambient and reverse-resolves asset URLs in iframeSource", () => {
    const listeners = new Set<
      (event: { source: unknown; origin: string; data: unknown }) => void
    >();
    const postMessage =
      vi.fn<(envelope: PluginToHostEnvelope, origin: string) => void>();
    const parent = { postMessage };
    vi.stubGlobal("window", {
      parent,
      addEventListener: (
        _: string,
        fn: (event: { source: unknown; origin: string; data: unknown }) => void,
      ) => listeners.add(fn),
      removeEventListener: (
        _: string,
        fn: (event: { source: unknown; origin: string; data: unknown }) => void,
      ) => listeners.delete(fn),
    });
    const originalCreateObjectURL = URL.createObjectURL;
    const originalRevokeObjectURL = URL.revokeObjectURL;
    URL.createObjectURL = vi.fn(() => "blob:null/audio-1");
    URL.revokeObjectURL = vi.fn();

    try {
      const source = iframeSource();
      // Buffered before runtime.init
      source.setAmbient({ source: { track: "velvet-parlor" }, volume: 0.7 });
      expect(parent.postMessage).not.toHaveBeenCalled();

      const audioBlob = new Blob(["audio"], { type: "audio/ogg" });
      for (const listener of listeners) {
        listener({
          source: parent,
          origin: "https://studio.dreamboard.games",
          data: {
            protocol: DREAMBOARD_PLUGIN_PROTOCOL,
            version: DREAMBOARD_PLUGIN_PROTOCOL_VERSION,
            channelId: "chan-ambient",
            sequence: 1,
            payload: {
              type: "runtime.init",
              session: {
                sessionId: "sess-1",
                players: [{ playerId: "alice", displayName: "Alice" }],
                assets: { "assets/audio/theme.ogg": audioBlob },
              },
            },
          },
        });
      }

      const ambientCalls = () =>
        postMessage.mock.calls
          .map(([envelope]) => envelope.payload)
          .filter((payload) => payload.type === "runtime.ambient");

      expect(ambientCalls()).toEqual([
        {
          type: "runtime.ambient",
          ambient: { source: { track: "velvet-parlor" }, volume: 0.7 },
        },
      ]);

      // Reverse asset lookup works for delivered blob URLs
      const resolvedUrl = source.resolveAsset("assets/audio/theme.ogg");
      expect(resolvedUrl).toBe("blob:null/audio-1");
      expect(source.resolveAssetPath(resolvedUrl!)).toBe(
        "assets/audio/theme.ogg",
      );

      // Identical ambient command is deduped
      source.setAmbient({ source: { track: "velvet-parlor" }, volume: 0.7 });
      expect(ambientCalls()).toHaveLength(1);

      // Switching to custom asset path and then null emits updates
      source.setAmbient({
        source: { assetPath: "assets/audio/theme.ogg" },
        fadeMs: 1000,
      });
      source.setAmbient(null);
      expect(ambientCalls()).toEqual([
        {
          type: "runtime.ambient",
          ambient: { source: { track: "velvet-parlor" }, volume: 0.7 },
        },
        {
          type: "runtime.ambient",
          ambient: {
            source: { assetPath: "assets/audio/theme.ogg" },
            fadeMs: 1000,
          },
        },
        { type: "runtime.ambient", ambient: null },
      ]);

      source.dispose();
    } finally {
      URL.createObjectURL = originalCreateObjectURL;
      URL.revokeObjectURL = originalRevokeObjectURL;
      vi.unstubAllGlobals();
    }
  });
});
