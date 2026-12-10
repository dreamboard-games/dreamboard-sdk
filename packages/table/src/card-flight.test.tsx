import { GlobalRegistrator } from "@happy-dom/global-registrator";
import type {
  GameSource,
  SourceSnapshot,
  SourceState,
} from "@dreamboard-games/sdk";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterAll, beforeAll, expect, test, vi } from "vitest";

vi.mock("motion/react", async (original) => ({
  ...(await original<typeof import("motion/react")>()),
  useReducedMotion: () => false,
  animate: () => Object.assign(new Promise<void>(() => {}), { stop() {} }),
}));

beforeAll(() => {
  GlobalRegistrator.register();
  Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
});
afterAll(() => GlobalRegistrator.unregister());

test.each([false, true])(
  "a seat change creates a deal only when it also advances gameplay (%s)",
  async (advanced) => {
    const { createTable } = await import("./index");
    const { CardFlightLayer } = await import("./components/card-flight");
    const { GameProvider, useGame } = createTable<unknown>();
    const players = [
      { playerId: "alice", displayName: "Alice" },
      { playerId: "bob", displayName: "Bob" },
    ];
    const snapshot = (me: string, version: number): SourceSnapshot => ({
      me,
      players,
      version,
      frame: {
        players: players.map(({ playerId }) => playerId),
        events: [],
        view: {},
        flow: {
          currentPhase: "play",
          activePlayers: [me],
          simultaneousPhase: null,
        },
        availableInteractions: [],
        zones: {},
      },
    });
    let state: Extract<SourceState, { connection: "ready" }> = {
      connection: "ready",
      snapshot: snapshot("alice", 1),
      request: null,
      failure: null,
    };
    const listeners = new Set<() => void>();
    const source: GameSource = {
      store: {
        get: () => state,
        subscribe(listener) {
          const notify = () => {
            if (typeof listener === "function") listener(state);
            else listener.next?.(state);
          };
          listeners.add(notify);
          return { unsubscribe: () => listeners.delete(notify) };
        },
      },
      dispose() {},
    };
    function Table() {
      const { me } = useGame();
      return (
        <CardFlightLayer>
          <div data-zone="deck" data-zone-host="table" />
          <div data-zone="hand" data-zone-host="alice">
            {me?.id === "alice" && (
              <div data-card="alice-only">Alice private card</div>
            )}
          </div>
          {me?.id === "bob" && (
            <>
              <div data-flight-from-zone="deck" data-flight-from-host="table">
                <div data-card="bob-dealt">Bob dealt card</div>
              </div>
              <div data-flight-from-zone="hand" data-flight-from-host="alice">
                <div data-card="untrusted-origin">Private anchor card</div>
              </div>
              <div data-card="bob-unmarked">Unmarked card</div>
            </>
          )}
        </CardFlightLayer>
      );
    }
    const geometry = vi
      .spyOn(HTMLElement.prototype, "getBoundingClientRect")
      .mockImplementation(() => new DOMRect(0, 0, 100, 120));
    const host = document.body.appendChild(document.createElement("div"));
    const root = createRoot(host);
    try {
      await act(async () => {
        root.render(
          <GameProvider source={source}>
            <Table />
          </GameProvider>,
        );
      });
      await act(async () => {
        state = { ...state, snapshot: snapshot("bob", advanced ? 2 : 1) };
        for (const notify of listeners) notify();
      });
      const arrivals = document.querySelectorAll(
        '[data-card-flight="arrival"]',
      );
      expect(arrivals).toHaveLength(advanced ? 1 : 0);
      if (advanced) {
        expect(arrivals[0].classList.contains("db-card-back")).toBe(true);
        expect(arrivals[0].textContent).toBe("");
        expect(
          host.querySelector<HTMLElement>('[data-card="bob-dealt"]')?.style
            .opacity,
        ).toBe("0");
      }
      expect(
        host.querySelector<HTMLElement>('[data-card="untrusted-origin"]')?.style
          .opacity,
      ).toBe("");
      expect(document.body.textContent).not.toContain("Alice private card");
    } finally {
      await act(async () => root.unmount());
      host.remove();
      geometry.mockRestore();
    }
    expect(document.querySelector("[data-card-flight]")).toBeNull();
  },
);
