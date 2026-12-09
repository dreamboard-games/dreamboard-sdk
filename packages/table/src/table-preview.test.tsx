import { GlobalRegistrator } from "@happy-dom/global-registrator";
import { createTestSource } from "@dreamboard-games/sdk/testing";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterAll, beforeAll, expect, test, vi } from "vitest";

beforeAll(() => {
  GlobalRegistrator.register();
  Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
});
afterAll(() => GlobalRegistrator.unregister());

test.each(["hand", "row", "pile", "reference"] as const)(
  "inspects the authored card face in a %s zone",
  async (display) => {
    const { createTable } = await import("./index");
    const { GameProvider, GameTable, TableZone } = createTable<unknown>();
    // The fan measures its clip and probe before making individual cards interactive.
    const styles = document.createElement("style");
    styles.textContent =
      ".db-hand-clip { padding: 0px; } .db-hand-layer > [aria-hidden] { width: 60px !important; height: 80px; }";
    document.head.append(styles);
    vi.spyOn(HTMLElement.prototype, "clientWidth", "get").mockReturnValue(480);
    const source = createTestSource({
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
        zones: {
          cards: {
            alice: {
              metadata: {
                name: "Cards",
                scope: "perPlayer",
                visibility: "public",
              },
              tiles: [],
              cardIds: ["ace"],
              cardViewsById: {
                ace: { id: "ace", cardType: "pip", properties: {} },
              },
              cardBacksById: {},
              playableByCardId: {},
            },
          },
        },
      },
    });
    const host = document.createElement("div");
    document.body.append(host);
    const root = createRoot(host);
    try {
      await act(async () =>
        root.render(
          <GameProvider source={source}>
            <GameTable
              layout={{ cards: { display } }}
              renderZone={(zone, hostId) => (
                <TableZone
                  zone={zone}
                  hostId={hostId}
                  renderCard={(card) => <strong>Table {card.id}</strong>}
                  renderPreview={(card) => <strong>Inspect {card.id}</strong>}
                />
              )}
            />
          </GameProvider>,
        ),
      );
      const button = host.querySelector<HTMLButtonElement>(
        'button[data-card="ace"]',
      )!;
      expect(button.textContent).toBe("Table ace");
      await act(async () => button.click());
      const inspect = Array.from(
        document.querySelectorAll<HTMLElement>('[role="menuitem"]'),
      ).find((item) => item.textContent?.includes("Inspect card"))!;
      await act(async () => inspect.click());
      expect(
        document.querySelector('[role="dialog"] strong')?.textContent,
      ).toBe("Inspect ace");
    } finally {
      await act(async () => root.unmount());
      host.remove();
      styles.remove();
      vi.restoreAllMocks();
    }
  },
);

test("a custom renderer can show a count for an unprojected opponent pile", async () => {
  const { createTable } = await import("./index");
  const { GameProvider, GameTable, TableZone } = createTable<unknown>();
  const source = createTestSource({
    me: "alice",
    players: [
      { playerId: "alice", displayName: "Alice" },
      { playerId: "bob", displayName: "Bob" },
    ],
    version: 1,
    frame: {
      players: ["alice", "bob"],
      events: [],
      view: {},
      availableInteractions: [],
      flow: {
        currentPhase: "play",
        activePlayers: ["alice"],
        simultaneousPhase: null,
      },
      zones: {
        deck: {
          alice: {
            metadata: {
              name: "Deck",
              scope: "perPlayer",
              visibility: "hidden",
            },
            tiles: [],
            cardIds: [],
            cardViewsById: {},
            cardBacksById: {},
            playableByCardId: {},
          },
        },
      },
    },
  });
  const host = document.createElement("div");
  document.body.append(host);
  const root = createRoot(host);
  const opponentPile = () =>
    host.querySelector(
      '.db-card-pile[data-zone-id="deck"][data-host-id="bob"]',
    );
  try {
    await act(async () =>
      root.render(
        <GameProvider source={source}>
          <GameTable />
        </GameProvider>,
      ),
    );
    expect(opponentPile()).toBeNull();
    await act(async () =>
      root.render(
        <GameProvider source={source}>
          <GameTable
            renderZone={(zone, hostId) => (
              <TableZone
                zone={zone}
                hostId={hostId}
                count={hostId === "bob" ? 7 : undefined}
              />
            )}
          />
        </GameProvider>,
      ),
    );
    expect(opponentPile()?.textContent).toContain("7 cards");
    expect(opponentPile()?.querySelector("[data-card]")).toBeNull();
  } finally {
    await act(async () => root.unmount());
    host.remove();
  }
});

test("an empty hand preserves the card aspect ratio measured before it emptied", async () => {
  const { createTable } = await import("./index");
  const { GameProvider, Hand } = createTable<unknown>();
  const styles = document.createElement("style");
  styles.textContent =
    ".db-hand-clip { padding: 0px; } .db-hand-layer > [aria-hidden] { width: 60px !important; height: 96px; }";
  document.head.append(styles);
  vi.spyOn(HTMLElement.prototype, "clientWidth", "get").mockReturnValue(480);
  const frame = (cardIds: string[]) => ({
    players: ["alice"],
    events: [],
    view: {},
    flow: {
      currentPhase: "play",
      activePlayers: ["alice"],
      simultaneousPhase: null,
    },
    availableInteractions: [],
    zones: {
      hand: {
        alice: {
          metadata: {
            name: "Hand",
            scope: "perPlayer" as const,
            visibility: "ownerOnly" as const,
          },
          tiles: [],
          cardIds,
          cardViewsById: Object.fromEntries(
            cardIds.map((id) => [id, { id, cardType: "pip", properties: {} }]),
          ),
          cardBacksById: {},
          playableByCardId: {},
        },
      },
    },
  });
  const source = createTestSource({
    me: "alice",
    players: [{ playerId: "alice", displayName: "Alice" }],
    version: 1,
    frame: frame(["ace"]),
  });
  const host = document.createElement("div");
  document.body.append(host);
  const root = createRoot(host);
  try {
    await act(async () =>
      root.render(
        <GameProvider source={source}>
          <Hand
            zoneId="hand"
            hostId="alice"
            renderCard={(card) => <div>{card.id}</div>}
          />
        </GameProvider>,
      ),
    );
    await act(async () => {
      source.emit({
        me: "alice",
        players: [{ playerId: "alice", displayName: "Alice" }],
        version: 2,
        frame: frame([]),
      });
    });
    const fallback = host.querySelector<HTMLElement>(
      ".db-hand-layer > [aria-hidden] > .db-card",
    );
    expect(fallback).not.toBeNull();
    expect(parseFloat(fallback!.style.aspectRatio)).toBeCloseTo(60 / 96, 3);
  } finally {
    await act(async () => root.unmount());
    host.remove();
    styles.remove();
    vi.restoreAllMocks();
  }
});

test("a shared draw pile opens its authored menu child", async () => {
  const { createTable } = await import("./index");
  const { GameProvider, GameTable, TableZone } = createTable<unknown>();
  const source = createTestSource({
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
      zones: {
        deck: {
          table: {
            metadata: { name: "Deck", scope: "shared", visibility: "hidden" },
            tiles: [],
            cardIds: ["back"],
            cardViewsById: {},
            cardBacksById: {},
            playableByCardId: {},
          },
        },
      },
    },
  });
  const host = document.createElement("div");
  document.body.append(host);
  const root = createRoot(host);
  try {
    await act(async () =>
      root.render(
        <GameProvider source={source}>
          <GameTable
            renderZone={(zone, hostId) => (
              <TableZone
                zone={zone}
                hostId={hostId}
                draw={{
                  interaction: "play.draw",
                  destinationZoneId: "hand",
                  destinationHostId: "alice",
                  menu: <button>Deal to everyone</button>,
                }}
              />
            )}
          />
        </GameProvider>,
      ),
    );
    await act(async () =>
      host.querySelector<HTMLButtonElement>('[data-draw-pile="deck"]')!.click(),
    );
    expect(document.querySelector('[role="dialog"]')?.textContent).toContain(
      "Deal to everyone",
    );
  } finally {
    await act(async () => root.unmount());
    host.remove();
  }
});
