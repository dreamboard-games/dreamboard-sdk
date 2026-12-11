import { act } from "react";
import { createRoot } from "react-dom/client";
import { GlobalRegistrator } from "@happy-dom/global-registrator";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  staticSource,
  type AmbientCommand,
  type AmbientInput,
  type GameSource,
} from "@dreamboard-games/sdk";
import { createTable, useAmbientMusic } from "./index";

describe("useAmbientMusic", () => {
  let container: HTMLDivElement;

  beforeEach(() => {
    GlobalRegistrator.register();
    (
      globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
    ).IS_REACT_ACT_ENVIRONMENT = true;
    container = document.createElement("div");
    document.body.appendChild(container);
  });

  afterEach(() => {
    delete (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean })
      .IS_REACT_ACT_ENVIRONMENT;
    document.body.innerHTML = "";
    void GlobalRegistrator.unregister();
  });

  function createTrackingSource(
    assetMap: Record<string, string> = {},
  ): GameSource & { readonly calls: Array<AmbientCommand | null> } {
    const base = staticSource({
      me: "alice",
      players: [{ playerId: "alice", displayName: "Alice" }],
      frame: {
        players: ["alice"],
        events: [],
        view: {},
        flow: {
          currentPhase: "playing",
          activePlayers: ["alice"],
          simultaneousPhase: null,
        },
        availableInteractions: [],
        zones: {},
      },
      version: 1,
    });
    const reverse = new Map(
      Object.entries(assetMap).map(([path, url]) => [url, path]),
    );
    const calls: Array<AmbientCommand | null> = [];
    return {
      ...base,
      calls,
      resolveAsset: (path) => assetMap[path],
      resolveAssetPath: (url) => reverse.get(url),
      setAmbient: vi.fn((command: AmbientCommand | null) => {
        calls.push(command);
      }),
    };
  }

  it("does not emit ambient commands when ambient is omitted", () => {
    const source = createTrackingSource();
    const { GameProvider } = createTable();
    function SilentTable() {
      useAmbientMusic(undefined);
      return <div>silent</div>;
    }

    const root = createRoot(container);
    act(() => {
      root.render(
        <GameProvider source={source}>
          <SilentTable />
        </GameProvider>,
      );
    });
    expect(source.calls).toEqual([]);

    act(() => root.unmount());
    expect(source.calls).toEqual([]);
  });

  it("switches tracks without intermediate null flicker and supports nested overrides", () => {
    const source = createTrackingSource();
    const { GameProvider } = createTable();

    function Overlay({ track }: { readonly track: AmbientInput }) {
      useAmbientMusic(track);
      return <div>overlay</div>;
    }

    function App({
      base,
      showOverlay,
    }: {
      readonly base: AmbientInput;
      readonly showOverlay: boolean;
    }) {
      useAmbientMusic(base);
      return showOverlay ? <Overlay track="tense-clockwork" /> : null;
    }

    const root = createRoot(container);
    act(() => {
      root.render(
        <GameProvider source={source}>
          <App base="velvet-parlor" showOverlay={false} />
        </GameProvider>,
      );
    });
    expect(source.calls).toEqual([{ source: { track: "velvet-parlor" } }]);

    // Update base track directly: no null flicker in between.
    act(() => {
      root.render(
        <GameProvider source={source}>
          <App
            base={{ source: "lofi-tabletop", volume: 0.7, fadeMs: 1500 }}
            showOverlay={false}
          />
        </GameProvider>,
      );
    });
    expect(source.calls).toEqual([
      { source: { track: "velvet-parlor" } },
      { source: { track: "lofi-tabletop" }, volume: 0.7, fadeMs: 1500 },
    ]);

    // Mount nested override, then unmount to restore base track.
    act(() => {
      root.render(
        <GameProvider source={source}>
          <App
            base={{ source: "lofi-tabletop", volume: 0.7, fadeMs: 1500 }}
            showOverlay={true}
          />
        </GameProvider>,
      );
    });
    expect(source.calls.at(-1)).toEqual({
      source: { track: "tense-clockwork" },
    });

    act(() => {
      root.render(
        <GameProvider source={source}>
          <App
            base={{ source: "lofi-tabletop", volume: 0.7, fadeMs: 1500 }}
            showOverlay={false}
          />
        </GameProvider>,
      );
    });
    expect(source.calls.at(-1)).toEqual({
      source: { track: "lofi-tabletop" },
      volume: 0.7,
      fadeMs: 1500,
    });

    // Unmount everything fades out to null.
    act(() => root.unmount());
    expect(source.calls.at(-1)).toBeNull();
  });

  it("preserves nested child override (including silence) when mounted alongside its parent", () => {
    const source = createTrackingSource();
    const { GameProvider } = createTable();

    function ChildPhase({ track }: { readonly track: AmbientInput }) {
      useAmbientMusic(track);
      return <div>phase</div>;
    }

    function ParentTable({
      childTrack,
      showChild,
    }: {
      readonly childTrack: AmbientInput;
      readonly showChild: boolean;
    }) {
      useAmbientMusic("velvet-parlor");
      return showChild ? <ChildPhase track={childTrack} /> : null;
    }

    const root = createRoot(container);
    act(() => {
      root.render(
        <GameProvider source={source}>
          <ParentTable childTrack="tense-clockwork" showChild={true} />
        </GameProvider>,
      );
    });
    expect(source.calls).toEqual([{ source: { track: "tense-clockwork" } }]);

    // Child requesting silence on initial mount also beats its parent.
    act(() => root.unmount());
    const silentSource = createTrackingSource();
    const silentRoot = createRoot(container);
    act(() => {
      silentRoot.render(
        <GameProvider source={silentSource}>
          <ParentTable childTrack={null} showChild={true} />
        </GameProvider>,
      );
    });
    expect(silentSource.calls).toEqual([null]);

    // Unmounting the silent child restores the parent's track.
    act(() => {
      silentRoot.render(
        <GameProvider source={silentSource}>
          <ParentTable childTrack={null} showChild={false} />
        </GameProvider>,
      );
    });
    expect(silentSource.calls).toEqual([
      null,
      { source: { track: "velvet-parlor" } },
    ]);

    act(() => silentRoot.unmount());
  });

  it("reverse-resolves custom manifest asset blob URLs back to assets/ paths", () => {
    const source = createTrackingSource({
      "assets/audio/theme.ogg": "blob:null/theme-ogg-1",
    });
    const { GameProvider, useGame } = createTable({
      assets: { themeMusic: "assets/audio/theme.ogg" },
    });

    function CustomAudioTable() {
      const game = useGame();
      useAmbientMusic({
        source: { src: game.resolveAsset("assets/audio/theme.ogg") },
        volume: 0.6,
      });
      return <div>custom</div>;
    }

    const root = createRoot(container);
    act(() => {
      root.render(
        <GameProvider source={source}>
          <CustomAudioTable />
        </GameProvider>,
      );
    });
    expect(source.calls).toEqual([
      {
        source: { assetPath: "assets/audio/theme.ogg" },
        volume: 0.6,
      },
    ]);

    act(() => root.unmount());
  });
});
