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
        const dealt = host.querySelector<HTMLElement>(
          '[data-card="bob-dealt"]',
        );
        expect(dealt?.style.opacity).toBe("0");
        expect(dealt?.style.transition).toBe("none");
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

test("useCardSwipe holds its ghost while a submitted play settles and hands off to CardFlightLayer from the drop spot", async () => {
  const { createTable } = await import("./index");
  const { CardFlightLayer } = await import("./components/card-flight");
  const { CardSwipeGhost, useCardSwipe } =
    await import("./components/card-swipe");
  const { GameProvider, useGame } = createTable<unknown>();
  const players = [{ playerId: "alice", displayName: "Alice" }];
  const makeSnapshot = (version: number, played: boolean): SourceSnapshot => ({
    me: "alice",
    players,
    version,
    frame: {
      players: ["alice"],
      events: [],
      view: { played },
      flow: {
        currentPhase: "play",
        activePlayers: ["alice"],
        simultaneousPhase: null,
      },
      availableInteractions: [],
      zones: {},
    },
  });
  let state: Extract<SourceState, { connection: "ready" }> = {
    connection: "ready",
    snapshot: makeSnapshot(1, false),
    request: null,
    failure: null,
  };
  const listeners = new Set<() => void>();
  const publish = (next: Extract<SourceState, { connection: "ready" }>) => {
    state = next;
    for (const notify of listeners) notify();
  };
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
  const onTap = vi.fn();
  const onCue = vi.fn();
  let feedbackPlayFrameSpy: ReturnType<typeof vi.spyOn> | null = null;

  function HandCard({
    onCommit,
    disabled,
  }: {
    onCommit: () => void;
    disabled: boolean;
  }) {
    const swipe = useCardSwipe({
      direction: disabled ? undefined : "up",
      onCommit,
      onTap,
    });
    return (
      <>
        <button type="button" data-card="c1" {...swipe.props}>
          Card in hand
        </button>
        <CardSwipeGhost ghost={swipe.ghost} cardId="c1" label="Play this card">
          <span>Card preview</span>
        </CardSwipeGhost>
      </>
    );
  }

  function Table() {
    const game = useGame();
    if (!feedbackPlayFrameSpy) {
      feedbackPlayFrameSpy = vi
        .spyOn(game.feedback, "playFrame")
        .mockImplementation(onCue);
    }
    const played = Boolean(
      (game.snapshot?.frame.view as { played?: boolean } | undefined)?.played,
    );
    const pending = game.request !== null;
    return (
      <CardFlightLayer>
        <div data-zone="table" data-zone-host="table">
          {played && <div data-card="c1">Card on table</div>}
        </div>
        <div data-zone="hand" data-zone-host="alice">
          {!played && (
            <HandCard
              disabled={pending}
              onCommit={() => {
                publish({
                  ...state,
                  request: {
                    clientActionId: "req-1",
                    interactionId: "play.play",
                    operation: "submit",
                  },
                });
              }}
            />
          )}
        </div>
      </CardFlightLayer>
    );
  }

  const geometry = vi
    .spyOn(HTMLElement.prototype, "getBoundingClientRect")
    .mockImplementation(function (this: HTMLElement) {
      if (this.dataset.dragCard === "c1") {
        const ghost = this.closest<HTMLElement>(".db-card-swipe-ghost");
        const left = Number.parseFloat(ghost?.style.left || "0");
        const top = Number.parseFloat(ghost?.style.top || "0");
        const width = Number.parseFloat(ghost?.style.width || "100");
        return new DOMRect(left, top, width, 140);
      }
      if (this.dataset.card === "c1" && this.closest('[data-zone="hand"]')) {
        return new DOMRect(100, 600, 100, 140);
      }
      if (this.dataset.card === "c1" && this.closest('[data-zone="table"]')) {
        return new DOMRect(300, 250, 100, 140);
      }
      return new DOMRect(0, 0, 100, 140);
    });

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
    const button = host.querySelector<HTMLButtonElement>(
      '[data-zone="hand"] [data-card="c1"]',
    )!;
    // Drag card up 280px toward the table slot.
    await act(async () => {
      button.dispatchEvent(
        new PointerEvent("pointerdown", {
          bubbles: true,
          isPrimary: true,
          button: 0,
          pointerId: 1,
          clientX: 150,
          clientY: 670,
        }),
      );
      button.dispatchEvent(
        new PointerEvent("pointermove", {
          bubbles: true,
          isPrimary: true,
          button: 0,
          pointerId: 1,
          clientX: 240,
          clientY: 390,
        }),
      );
    });
    const activeGhost = document.querySelector<HTMLElement>(
      ".db-card-swipe-ghost",
    );
    expect(activeGhost?.hasAttribute("data-ready")).toBe(true);
    expect(activeGhost?.querySelector('[data-drag-card="c1"]')).not.toBeNull();
    expect(
      activeGhost?.querySelector(".db-card-swipe-label")?.textContent,
    ).toBe("Play this card");

    // Release and fire lostpointercapture (as real browsers do after pointerup).
    await act(async () => {
      button.dispatchEvent(
        new PointerEvent("pointerup", {
          bubbles: true,
          isPrimary: true,
          button: 0,
          pointerId: 1,
          clientX: 240,
          clientY: 390,
        }),
      );
      button.dispatchEvent(new Event("lostpointercapture", { bubbles: true }));
      button.dispatchEvent(
        new MouseEvent("click", { bubbles: true, detail: 1 }),
      );
    });

    // While the request is in flight (even after direction becomes undefined),
    // the ghost stays at the release spot with data-settling and without the label.
    const settlingGhost = document.querySelector<HTMLElement>(
      ".db-card-swipe-ghost",
    );
    expect(settlingGhost).not.toBeNull();
    expect(settlingGhost?.hasAttribute("data-settling")).toBe(true);
    expect(settlingGhost?.hasAttribute("data-ready")).toBe(false);
    expect(settlingGhost?.style.left).toBe("190px");
    expect(settlingGhost?.style.top).toBe("320px");
    expect(settlingGhost?.querySelector(".db-card-swipe-label")).toBeNull();
    expect(
      settlingGhost?.querySelector('[data-drag-card="c1"]'),
    ).not.toBeNull();
    expect(button.hasAttribute("data-dragging")).toBe(true);
    expect(button.hasAttribute("data-settling")).toBe(true);

    // Tapping again while settling must not open inspection.
    await act(async () => {
      button.dispatchEvent(
        new MouseEvent("click", { bubbles: true, detail: 1 }),
      );
    });
    expect(onTap).toHaveBeenCalledTimes(0);

    // Server/local host snapshot arrives: CardFlightLayer must launch from the
    // drop spot (190, 320), not the hand slot (100, 600), and skip duplicate cue.
    await act(async () => {
      publish({
        ...state,
        snapshot: makeSnapshot(2, true),
        request: null,
      });
    });

    expect(document.querySelector(".db-card-swipe-ghost")).toBeNull();
    const flight = document.querySelector<HTMLElement>(
      '[data-card-flight="arrival"]',
    );
    expect(flight).not.toBeNull();
    expect(flight?.style.left).toBe("190px");
    expect(flight?.style.top).toBe("320px");
    expect(onCue).not.toHaveBeenCalled();
  } finally {
    await act(async () => root.unmount());
    host.remove();
    geometry.mockRestore();
  }
});

test("useCardSwipe clears its settling ghost when a request is rejected or a newer snapshot arrives", async () => {
  const { createTable } = await import("./index");
  const { CardSwipeGhost, useCardSwipe } =
    await import("./components/card-swipe");
  const { GameProvider, useGame } = createTable<unknown>();
  const players = [{ playerId: "alice", displayName: "Alice" }];
  const makeSnapshot = (version: number): SourceSnapshot => ({
    me: "alice",
    players,
    version,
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
  let state: Extract<SourceState, { connection: "ready" }> = {
    connection: "ready",
    snapshot: makeSnapshot(1),
    request: null,
    failure: null,
  };
  const listeners = new Set<() => void>();
  const publish = (next: Extract<SourceState, { connection: "ready" }>) => {
    state = next;
    for (const notify of listeners) notify();
  };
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
  const onTap = vi.fn();

  function Card({ reqId }: { reqId: () => string }) {
    const game = useGame();
    const swipe = useCardSwipe({
      direction: game.request ? undefined : "up",
      onCommit() {
        publish({
          ...state,
          request: {
            clientActionId: reqId(),
            interactionId: "play.play",
            operation: "submit",
          },
        });
      },
      onTap,
    });
    return (
      <>
        <button type="button" data-card="c1" {...swipe.props}>
          Card
        </button>
        <CardSwipeGhost ghost={swipe.ghost} cardId="c1" label="Play">
          <span>Preview</span>
        </CardSwipeGhost>
      </>
    );
  }

  let seq = 0;
  const host = document.body.appendChild(document.createElement("div"));
  const root = createRoot(host);
  try {
    await act(async () => {
      root.render(
        <GameProvider source={source}>
          <Card reqId={() => `req-${++seq}`} />
        </GameProvider>,
      );
    });
    const button = host.querySelector<HTMLButtonElement>('[data-card="c1"]')!;
    const swipeUp = async (pointerId: number) => {
      await act(async () => {
        button.dispatchEvent(
          new PointerEvent("pointerdown", {
            bubbles: true,
            isPrimary: true,
            button: 0,
            pointerId,
            clientX: 100,
            clientY: 200,
          }),
        );
        button.dispatchEvent(
          new PointerEvent("pointermove", {
            bubbles: true,
            isPrimary: true,
            button: 0,
            pointerId,
            clientX: 100,
            clientY: 140,
          }),
        );
        button.dispatchEvent(
          new PointerEvent("pointerup", {
            bubbles: true,
            isPrimary: true,
            button: 0,
            pointerId,
            clientX: 100,
            clientY: 140,
          }),
        );
      });
    };

    // 1) Rejected request clears request without advancing snapshot.
    await swipeUp(1);
    expect(
      document.querySelector(".db-card-swipe-ghost[data-settling]"),
    ).not.toBeNull();
    await act(async () => {
      publish({ ...state, request: null });
    });
    expect(document.querySelector(".db-card-swipe-ghost")).toBeNull();
    expect(button.hasAttribute("data-dragging")).toBe(false);
    expect(button.hasAttribute("data-settling")).toBe(false);

    // Card is interactive again after rejection.
    await act(async () => {
      button.dispatchEvent(
        new PointerEvent("pointerdown", {
          bubbles: true,
          isPrimary: true,
          button: 0,
          pointerId: 2,
          clientX: 100,
          clientY: 200,
        }),
      );
      button.dispatchEvent(
        new PointerEvent("pointerup", {
          bubbles: true,
          isPrimary: true,
          button: 0,
          pointerId: 2,
          clientX: 100,
          clientY: 200,
        }),
      );
      button.dispatchEvent(
        new MouseEvent("click", { bubbles: true, detail: 1 }),
      );
    });
    expect(onTap).toHaveBeenCalledTimes(1);

    // 2) Live SSE snapshot arrives before the HTTP ack clears request.
    await swipeUp(3);
    expect(
      document.querySelector(".db-card-swipe-ghost[data-settling]"),
    ).not.toBeNull();
    await act(async () => {
      publish({ ...state, snapshot: makeSnapshot(2) });
    });
    expect(document.querySelector(".db-card-swipe-ghost")).toBeNull();
    expect(button.hasAttribute("data-settling")).toBe(false);
  } finally {
    await act(async () => root.unmount());
    host.remove();
  }
});
