import { freePlaySlotId } from "./free-play-slot";
import {
  compileManifest,
  createTableQueries,
  asPlayerId,
  createGame,
  z,
} from "@dreamboard-games/sdk/reducer";
import { TableActionsContext } from "./components/action-surface";
import { zoneDropRoutes } from "./components/zone";
import {
  CardActions,
  ZoneCardActions,
  cardToolIcon,
  cardToolId,
} from "./components/card-actions";
import { localSource } from "@dreamboard-games/sdk/testing";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { GlobalRegistrator } from "@happy-dom/global-registrator";
import {
  createTable,
  TableLocaleProvider,
  TableSurface,
  type TableZoneProps,
} from "./index";
import {
  describeFreePlayMove,
  FreePlayCardFace,
  FreePlaySeat,
  FreePlaySelectionBar,
  freePlayZoneProps,
} from "./free-play-ui";
import { afterAll, describe, expect, it, vi } from "vitest";
import { freePlayTools } from "./free-play-tools";
import {
  freePlayStateSchema,
  initialFreePlayState,
  freePlayView,
  type FreePlayView,
} from "./free-play-state";
import { applyFreePlaySetup } from "./free-play-setup";

// React DOM and the portalled card menus discover the document at import time.
vi.hoisted(async () => {
  const { GlobalRegistrator } = await import("@happy-dom/global-registrator");
  GlobalRegistrator.register();
  Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
});
afterAll(async () => {
  await GlobalRegistrator.unregister();
  Reflect.deleteProperty(globalThis, "IS_REACT_ACT_ENVIRONMENT");
});

const contract = compileManifest({
  players: { minPlayers: 2, maxPlayers: 2 },
  zones: [
    {
      id: "hand",
      name: "Hand",
      scope: "perPlayer",
      visibility: "public",
      allowedCardSetIds: ["cards"],
    },
    {
      id: "deck",
      name: "Deck",
      scope: "shared",
      visibility: "hidden",
      allowedCardSetIds: ["cards"],
    },
    {
      id: "table",
      name: "Trick",
      scope: "shared",
      visibility: "public",
      allowedCardSetIds: ["cards"],
    },
    {
      id: "reserve",
      name: "Reserve",
      scope: "perPlayer",
      visibility: "ownerOnly",
      allowedCardSetIds: ["cards"],
    },
    {
      id: "chips",
      name: "Chips",
      scope: "shared",
      visibility: "public",
      allowedCardSetIds: ["tokens"],
    },
  ],
  resources: [
    { id: "score", name: "Score", icon: "★" },
    { id: "secret", name: "Secret", visibility: "owner" },
  ],
  cardSets: [
    {
      id: "cards",
      name: "Cards",
      cardSchema: z.object({ suit: z.string() }),
      defaultHome: { type: "zone", zoneId: "deck" },
      cards: [
        {
          id: "heart",
          cardType: "pip",
          name: "Heart",
          properties: { suit: "heart" },
          count: 1,
        },
        {
          id: "club",
          cardType: "pip",
          name: "Club",
          properties: { suit: "club" },
          count: 1,
        },
        {
          id: "lead",
          cardType: "pip",
          name: "Lead",
          properties: { suit: "heart" },
          count: 1,
        },
        {
          id: "other",
          cardType: "pip",
          name: "Other",
          properties: { suit: "club" },
          count: 1,
        },
        {
          id: "private",
          cardType: "pip",
          name: "Private",
          properties: { suit: "club" },
          count: 1,
        },
        {
          id: "deck-card",
          cardType: "pip",
          name: "Stock",
          properties: { suit: "club" },
          count: 4,
        },
      ],
    },
    {
      id: "tokens",
      name: "Tokens",
      cardSchema: z.object({}),
      defaultHome: { type: "zone", zoneId: "chips" },
      cards: [],
    },
  ],
} as const);
const model = createGame({
  manifest: contract,
  state: {
    public: z.object({}),
    private: z.object({}),
    hidden: freePlayStateSchema(contract),
  },
  phases: { playing: z.object({}), sandbox: z.object({}) },
  errors: { FOLLOW_SUIT: "Follow suit." },
});
const playing = model.phase("playing");
const sandbox = model.phase("sandbox");
const manual = freePlayTools(playing);
const unrestricted = freePlayTools(sandbox);
function verifyManualTypes() {
  // @ts-expect-error Manual inputs retain this manifest's zone ids.
  manual.shuffle({ zones: ["typo"] });
  // @ts-expect-error All reorder zones belong to this manifest.
  manual.reorder({ zones: ["hand", "typo"] });
  // @ts-expect-error The position destination must be in this manifest.
  manual.place({ from: ["hand"], to: ["typo"] });
  // @ts-expect-error The source zone must be in this manifest.
  manual.place({ from: ["typo"], to: ["hand"] });
  // @ts-expect-error Manual counters retain the manifest resource names.
  manual.increaseCounter({ counters: ["undeclared"] });
  manual.playCard({
    from: "hand",
    to: "table",
    // @ts-expect-error Predicate error codes come from the game.
    where: { id: "bad", errorCode: "MISSING", test: () => true },
  });
}
void verifyManualTypes;
const game = model.assemble({
  initial: {
    public: () => ({}),
    private: () => ({}),
    hidden: () => initialFreePlayState(),
  },
  initialPhase: "playing",
  phases: {
    playing: playing.define({
      kind: "player",
      initialState: () => ({}),
      enter({ tx }) {
        applyFreePlaySetup(tx, {
          counters: { score: 2, secret: 3 },
          shuffle: ["deck"],
          placements: [
            { cardId: "lead", zone: "table", host: "table" },
            { cardId: "heart", zone: "hand", host: { playerSlot: 0 } },
            { cardId: "club", zone: "hand", host: { playerSlot: 0 } },
            { cardId: "other", zone: "hand", host: { playerSlot: 1 } },
            { cardId: "private", zone: "reserve", host: { playerSlot: 0 } },
          ],
        });
        tx.setActivePlayers([tx.state.table.playerOrder[0]]);
      },
      interactions: {
        play: manual.playCard({
          from: "hand",
          to: "table",
          where: {
            id: "follow-suit",
            errorCode: "FOLLOW_SUIT",
            test: ({ q, playerId, targetId }) => {
              const lead = q.zone("table")[0];
              const suit = lead && q.card.get(lead).properties.suit;
              return (
                !suit ||
                q.card.get(targetId).properties.suit === suit ||
                !q
                  .zone("hand", playerId)
                  .some((id) => q.card.get(id).properties.suit === suit)
              );
            },
          },
        }),
        placeAt: manual.place({
          from: ["hand", "reserve"],
          to: ["table", "reserve", "chips"],
        }),
        order: manual.reorder({ zones: ["hand", "reserve", "table"] }),
        deal: manual.deal({ from: ["deck", "table"], to: "hand" }),
        shuffle: manual.shuffle({ zones: ["deck", "hand"] }),
        exhaust: manual.exhaust({ zones: ["hand"] }),
        flip: manual.flip({ zones: ["hand"] }),
        relocate: manual.move({ zones: ["hand", "table"] }),
        mark: manual.addDamage({ zones: ["reserve"] }),
        increase: manual.increaseCounter({ counters: ["secret", "score"] }),
        finish: playing.interaction({
          inputs: {},
          reduce({ tx }) {
            return tx.transition("sandbox");
          },
        }),
      },
    }),
    sandbox: sandbox.define({
      kind: "player",
      initialState: () => ({}),
      interactions: {
        move: unrestricted.move({
          zones: ["hand", "deck", "table"],
          piles: ["deck"],
        }),
        draw: unrestricted.draw({
          zones: ["hand", "deck", "table", "reserve"],
        }),
        refill: unrestricted.refill({ zones: ["hand", "deck", "table"] }),
        flip: unrestricted.flip({ zones: ["hand"] }),
        rotateLeft: unrestricted.rotateLeft({ zones: ["hand", "table"] }),
        rotateRight: unrestricted.rotateRight({ zones: ["hand", "table"] }),
        addDamage: unrestricted.addDamage({ zones: ["table"] }),
        removeDamage: unrestricted.removeDamage({ zones: ["table"] }),
        exhaust: unrestricted.exhaust({ zones: ["hand", "table"] }),
        addCounter: unrestricted.addCounter({ zones: ["hand", "table"] }),
        removeCounter: unrestricted.removeCounter({ zones: ["hand", "table"] }),
        sendToBack: unrestricted.sendToBack({
          zones: ["hand", "deck", "table"],
        }),
      },
    }),
  },
  view: model.view(freePlayView),
});

describe("composable manual actions", () => {
  it("routes a legal play to its primary drop and a blocked play to its insertion slot without a whole-zone fallback", async () => {
    const source = await localSource(game, { players: 2, seed: 5 });
    const { GameProvider, useGame } = createTable<unknown>();
    const host = document.createElement("div");
    const root = createRoot(host);
    function Route({ id }: { id: string }) {
      const card = useGame().cards.get(id);
      const zone = {
        id: "table",
        name: "Trick",
        scope: "shared",
        visibility: "public",
        layout: { display: "row" },
      } as const;
      const { binding, positionReorder } = zoneDropRoutes(
        zone,
        "table",
        [card],
        {
          drop: { interaction: "playing.play" },
          insert: { interaction: "playing.placeAt" },
        },
      );
      return (
        <output data-card={id}>
          {[binding?.interaction, positionReorder?.interaction]
            .filter(Boolean)
            .join(",")}
        </output>
      );
    }
    try {
      await act(async () =>
        root.render(
          <GameProvider source={source}>
            <Route id="heart" />
            <Route id="club" />
          </GameProvider>,
        ),
      );
      expect(host.querySelector('[data-card="heart"]')?.textContent).toBe(
        "playing.play",
      );
      expect(host.querySelector('[data-card="club"]')?.textContent).toBe(
        "playing.placeAt",
      );
    } finally {
      await act(async () => root.unmount());
      source.dispose();
    }
  });
  it("rejects partial rounds and deals only from the chosen shared pile", async () => {
    const source = await localSource(game, { players: 2, seed: 5 });
    const deal = (pile: string, cardsPerPlayer: number) =>
      source.submit("deal", { source: pile, cardsPerPlayer });
    const table = () =>
      source.checkpoint().state.domain
        .table as (typeof playing.types.State)["table"];
    try {
      const before = table();
      for (const [pile, count] of [
        ["deck", 0],
        ["deck", 1 + Number.EPSILON],
        ["deck", 3],
        ["table", 1],
        ["reserve", 1],
      ] as const)
        expect(await deal(pile, count)).toMatchObject({ accepted: false });
      expect(source.checkpoint().state.domain.table).toEqual(before);
      expect(await deal("deck", 2)).toEqual({ accepted: true });
      const after = table();
      expect(after.zones.deck.table).toEqual([]);
      for (const [seat, id] of before.playerOrder.entries())
        expect(after.zones.hand[id]).toEqual([
          ...before.zones.hand[id],
          before.zones.deck.table[seat],
          before.zones.deck.table[seat + 2],
        ]);
    } finally {
      source.dispose();
    }
  });
  it("inserts one card at a precise position in an accessible, compatible destination", async () => {
    const source = await localSource(game, { players: 2, seed: 5 });
    const place = (
      cardId: "club" | "lead",
      zoneId: "table" | "chips" | "reserve",
      hostId: string,
      index: number,
    ) =>
      source.apply({
        actor: { seat: 0 },
        interactionId: "placeAt",
        params: { cardId, to: { zoneId, hostId, index } },
      });
    try {
      const before = source.inspect();
      expect(await place("club", "reserve", "player-2", 0)).toMatchObject({
        accepted: false,
      });
      expect(await place("club", "chips", "table", 0)).toMatchObject({
        accepted: false,
        errorCode: "INVALID_PARAMS",
      });
      expect(await place("lead", "table", "table", 0)).toMatchObject({
        accepted: false,
      });
      expect(await place("club", "table", "table", 3)).toMatchObject({
        accepted: false,
      });
      expect(source.inspect()).toBe(before);
      expect(await place("club", "table", "table", 0)).toEqual({
        accepted: true,
      });
      expect(source.inspect().frame.zones.table.table.cardIds).toEqual([
        "club",
        "lead",
      ]);
    } finally {
      source.dispose();
    }
  });
  it("uses the same follow-suit predicate for the visible choices and server submissions", async () => {
    const source = await localSource(game, { players: 2, seed: 5 });
    const actor = { seat: 0 };
    const play = source
      .inspect()
      .frame.availableInteractions.find(
        (action) => action.interactionId === "play",
      );
    expect(play?.inputs[0].domain).toMatchObject({
      type: "cardTarget",
      eligibleTargets: ["heart"],
    });
    expect(
      await source.apply({
        actor,
        interactionId: "play",
        params: { cardId: "club" },
      }),
    ).toMatchObject({ accepted: false, errorCode: "FOLLOW_SUIT" });
    expect(
      await source.apply({
        actor,
        interactionId: "play",
        params: { cardId: "other" },
      }),
    ).toMatchObject({ accepted: false });
    expect(
      await source.apply({
        actor,
        interactionId: "order",
        params: {
          cardId: "club",
          to: { zoneId: "reserve", hostId: "player-1", index: 0 },
        },
      }),
    ).toMatchObject({ accepted: false, errorCode: "INVALID_PARAMS" });
    expect(
      await source.apply({
        actor,
        interactionId: "order",
        params: {
          cardId: "lead",
          to: { zoneId: "table", hostId: "table", index: 0 },
        },
      }),
    ).toEqual({ accepted: true });
    expect(
      await source.apply({
        actor,
        interactionId: "shuffle",
        params: { slot: freePlaySlotId("hand", "player-1") },
      }),
    ).toEqual({ accepted: true });
    expect(
      await source.apply({
        actor,
        interactionId: "shuffle",
        params: { slot: freePlaySlotId("deck", "table") },
      }),
    ).toEqual({ accepted: true });
    expect(
      await source.apply({
        actor,
        interactionId: "order",
        params: {
          cardId: "club",
          to: { zoneId: "hand", hostId: "player-2", index: 0 },
        },
      }),
    ).toMatchObject({ accepted: false });
    expect(
      await source.apply({
        actor,
        interactionId: "order",
        params: {
          cardId: "club",
          to: { zoneId: "hand", hostId: "player-1", index: 0 },
        },
      }),
    ).toEqual({ accepted: true });
    expect(
      await source.apply({
        actor,
        interactionId: "move",
        params: {
          cardIds: ["club"],
          destination: freePlaySlotId("table", "table"),
        },
      }),
    ).toMatchObject({ accepted: false });
    expect(
      await source.apply({
        actor,
        interactionId: "play",
        params: { cardId: "heart" },
      }),
    ).toEqual({ accepted: true });
    expect(
      await source.apply({ actor, interactionId: "finish", params: {} }),
    ).toEqual({ accepted: true });
    expect(
      await source.apply({
        actor,
        interactionId: "move",
        params: {
          cardIds: ["club"],
          destination: freePlaySlotId("table", "table"),
        },
      }),
    ).toEqual({ accepted: true });
    source.dispose();
  });
  it("projects manual markers by slot and keeps private balances and moves with their holder", async () => {
    const source = await localSource(game, { players: 2, seed: 5 });
    const actor = { seat: 0 };
    expect(
      await source.apply({
        actor,
        interactionId: "mark",
        params: { cardIds: ["private"] },
      }),
    ).toEqual({ accepted: true });
    expect(
      await source.apply({
        actor,
        interactionId: "increase",
        params: { counterId: "secret", playerId: "player-2" },
      }),
    ).toMatchObject({ accepted: false });
    expect(
      await source.apply({
        actor,
        interactionId: "increase",
        params: { counterId: "secret", playerId: "player-1" },
      }),
    ).toEqual({ accepted: true });
    const view = source.inspect().frame.view;
    expect(view).toMatchObject({
      markers: { [freePlaySlotId("reserve", "player-1")]: [{ damage: 1 }] },
      balances: { "player-1": { secret: 4, score: 2 } },
    });
    source.switchSeat("player-2");
    const other = source.inspect().frame.view;
    expect(other).not.toHaveProperty([
      "markers",
      freePlaySlotId("reserve", "player-1"),
    ]);
    expect(other).not.toHaveProperty(["balances", "player-1", "secret"]);
    expect(other).not.toHaveProperty(["moves", "player-1"]);
    expect(other).toHaveProperty(["balances", "player-1", "score"], 2);
    source.dispose();
  });
});

it("uses manual UI slots with a phase that omits move and renames damage", async () => {
  const host = document.createElement("div");
  document.body.append(host);
  const root = createRoot(host);
  const source = await localSource(game, { players: 2, seed: 8 });
  const { GameProvider, useGame } = createTable<typeof game>();
  function App() {
    const game = useGame();
    const card = game.cards.get("private");
    return (
      <>
        <FreePlaySeat
          player={game.me!.player}
          view={game.view}
          handZones={["hand"]}
          increaseCounter="increase"
        />
        <FreePlaySeat
          player={game.players.getAll()[1]}
          view={game.view}
          layout={{ hand: { display: "hand" }, reserve: { display: "row" } }}
        />
        <p role="status">
          {describeFreePlayMove(game.view, game.players.getAll())}
        </p>
        <button onClick={() => game.cardSelection.toggle(card.id)}>
          Select card
        </button>
        <FreePlayCardFace card={card} state="selected" view={game.view} />
        <FreePlaySelectionBar actions={{ move: "move", addDamage: "mark" }} />
      </>
    );
  }
  try {
    await act(async () =>
      root.render(
        <GameProvider source={source}>
          <App />
        </GameProvider>,
      ),
    );
    expect(host.querySelector(".db-seat-cards")?.textContent).toBe("1 card");
    expect(
      host
        .querySelector(".db-free-play-counter [aria-hidden]")
        ?.textContent?.trim(),
    ).toBe("★");
    expect(
      host.querySelector('.db-free-play-counters[data-layout="viewer"]'),
    ).not.toBeNull();
    expect(
      host.querySelector('.db-free-play-counters[data-layout="opponent"]'),
    ).not.toBeNull();
    expect(
      host.querySelector('button[aria-label="Increase Score"]'),
    ).not.toBeNull();
    expect(host.querySelector('[role="status"]')?.textContent).toBe("");
    const select = Array.from(host.querySelectorAll("button")).find(
      (b) => b.textContent === "Select card",
    )!;
    await act(async () => select.click());
    expect(host.querySelector("select")).toBeNull();
    const damage = host.querySelector<HTMLButtonElement>(
      'button[aria-label="+1 damage"]',
    )!;
    await act(async () => damage.click());
    expect(host.textContent).toContain("1 damage");
    expect(host.querySelector('[role="status"]')?.textContent).toBe(
      "player-1 added damage",
    );
    expect(host.textContent).toContain("Secret 3");
    const bindings = freePlayZoneProps({ id: "hand" }, "player-1", {
      reorder: "playing.order",
    }) satisfies Pick<TableZoneProps<typeof game>, "reorder" | "fallbackDrop">;
    expect(bindings).toMatchObject({
      reorder: { interaction: "playing.order" },
    });
    const full = freePlayZoneProps({ id: "deck" }, "table", {
      move: "sandbox.move",
      shuffle: "playing.shuffle",
    }) satisfies Pick<
      TableZoneProps<typeof game>,
      "batchDrag" | "shuffle" | "fallbackDrop"
    >;
    expect(full.shuffle?.params.slot).toBe(freePlaySlotId("deck", "table"));
  } finally {
    await act(async () => root.unmount());
    host.remove();
  }
});

it("explains a blocked play alongside manual tools and exhausts an unselected opponent card", async () => {
  const host = document.createElement("div");
  document.body.append(host);
  const root = createRoot(host);
  const source = await localSource(game, { players: 2, seed: 8 });
  const { GameProvider, TableZone } = createTable<typeof game>();
  const zone = {
    id: "hand",
    name: "Cards",
    scope: "perPlayer",
    visibility: "public",
    layout: { display: "reference" },
  } as const;
  try {
    await act(async () =>
      root.render(
        <GameProvider source={source}>
          <TableActionsContext.Provider value={{ layout: "toolbar" }}>
            {(["player-1", "player-2"] as const).map((hostId) => (
              <TableZone
                key={hostId}
                zone={zone}
                hostId={asPlayerId(hostId)}
                {...freePlayZoneProps(zone, hostId, {
                  move: "playing.relocate",
                  reorder: "playing.order",
                  insert: "playing.placeAt",
                })}
              />
            ))}
          </TableActionsContext.Provider>
        </GameProvider>,
      ),
    );
    const card = (id: string) =>
      host.querySelector<HTMLButtonElement>(`button[data-card="${id}"]`)!;
    const command = (label: string) =>
      [...document.querySelectorAll<HTMLElement>('[role="menuitem"]')].find(
        (item) => item.textContent?.includes(label),
      );
    await act(async () => card("club").click());
    expect(
      document.querySelector('[role="menu"] [role="status"]')?.textContent,
    ).toBe("You can't play card this card now.");
    expect(command("Choose position")).toBeUndefined();
    expect(command("Place at position")).toBeUndefined();
    expect(command("Move")).toBeDefined();
    expect(command("Flip")).toBeDefined();
    await act(async () => command("Exhaust")!.click());
    expect(source.inspect().frame.view).toHaveProperty(
      ["markers", freePlaySlotId("hand", "player-1"), 1, "exhausted"],
      true,
    );

    await act(async () => card("club").click());
    expect(command("Ready")?.getAttribute("aria-label")).toBe("Ready");
    await act(async () => command("Ready")!.click());
    await act(async () => card("other").click());
    expect(document.querySelector('[role="menu"] [role="status"]')).toBeNull();
    await act(async () => command("Exhaust")!.click());
    expect(source.inspect().frame.view).toHaveProperty(
      ["markers", freePlaySlotId("hand", "player-2"), 0, "exhausted"],
      true,
    );
  } finally {
    await act(async () => root.unmount());
    source.dispose();
    host.remove();
  }
});

it("composes into an author's unrelated hidden state without recording manual moves", async () => {
  const state = { moves: "opening", markers: 42 };
  const custom = createGame({
    manifest: contract,
    state: {
      public: z.object({}),
      private: z.object({}),
      hidden: z.object({ moves: z.string(), markers: z.number() }),
    },
    phases: { draft: z.object({}) },
  });
  const draft = custom.phase("draft");
  const manual = freePlayTools(draft);
  const game = custom.assemble({
    initial: { public: () => ({}), private: () => ({}), hidden: () => state },
    initialPhase: "draft",
    phases: {
      draft: draft.define({
        kind: "player",
        initialState: () => ({}),
        interactions: { shuffle: manual.shuffle({ zones: ["deck"] }) },
      }),
    },
    view: custom.view(({ state }) => ({ ...state.hiddenState })),
  });
  const source = await localSource(game, { players: 2, seed: 2 });
  expect(
    await source.apply({
      actor: { seat: 0 },
      interactionId: "shuffle",
      params: { slot: freePlaySlotId("deck", "table") },
    }),
  ).toEqual({ accepted: true });
  expect(source.inspect().frame.view).toMatchObject(state);
  source.dispose();
});

it("distinguishes a shared host from a player whose id is table", () => {
  const table = contract.createInitialTable({ playerIds: ["actor", "table"] });
  const id = asPlayerId("table");
  for (const card of ["heart", "club"] as const) {
    table.zones.deck.table.splice(table.zones.deck.table.indexOf(card), 1);
    table.zones.hand[id].push(card);
    table.componentLocations[card] = {
      type: "InZone",
      zoneId: "hand",
      hostId: "table",
      playedBy: null,
    };
  }
  const state = { table, flow: { currentPhase: "playing" } };
  const q = createTableQueries(table, contract);
  const place = manual.place({
    from: ["reserve", "hand"],
    to: ["reserve", "hand"],
  }).inputs;
  const publicHands = Object.keys(table.zones.hand);
  const targetSlots = place.to.domain(state, "actor", q).zones;
  expect(
    targetSlots
      .filter((slot) => slot.zoneId === "hand")
      .map((slot) => slot.hostId),
  ).toEqual(publicHands);
  expect(
    targetSlots
      .filter((slot) => slot.zoneId === "reserve")
      .map((slot) => slot.hostId),
  ).toEqual(["actor"]);
  const reorder = manual.reorder({ zones: ["hand"] }).inputs;
  expect(reorder.cardId.eligibleTargets!(state, "actor", q)).not.toContain(
    "heart",
  );
  expect(
    reorder.to.domain(state, "actor", q).zones.map((slot) => slot.hostId),
  ).toEqual(["actor"]);
  expect(
    reorder.to.domain(state, "table", q).zones.map((slot) => slot.hostId),
  ).toEqual(["table"]);
  const emptyOrder = manual.reorder({ zones: [] }).inputs;
  expect(emptyOrder.cardId.eligibleTargets!(state, "actor", q)).toEqual([]);
  expect(emptyOrder.to.domain(state, "actor", q).zones).toEqual([]);
  expect(
    manual.shuffle({ zones: [] }).inputs.slot.domain(state, "actor", q).choices,
  ).toEqual([]);
  const shuffle = manual.shuffle({ zones: ["hand"] }).inputs.slot;
  expect(shuffle.domain(state, "actor", q).choices).toHaveLength(0);
  expect(
    shuffle.domain(state, "table", q).choices.map((slot) => slot.value),
  ).toEqual([freePlaySlotId("hand", "table")]);
  table.zones.hand[id].pop();
  table.zones.reserve[id].push("club");
  table.componentLocations.club = {
    type: "InZone",
    zoneId: "reserve",
    hostId: "table",
    playedBy: null,
  };
  expect(place.cardId.eligibleTargets!(state, "actor", q)).not.toContain(
    "club",
  );
  expect(place.cardId.eligibleTargets!(state, "table", q)).toContain("club");
});

it("shows opponent counters as compact chips and edits them in a popover", async () => {
  const host = document.createElement("div");
  document.body.append(host);
  const root = createRoot(host);
  const source = await localSource(game, { players: 2, seed: 8 });
  const { GameProvider, useGame } = createTable<typeof game>();
  function App() {
    const table = useGame();
    return (
      <FreePlaySeat
        player={table.players.getAll()[1]}
        view={table.view}
        layout={{ hand: { display: "hand" } }}
        increaseCounter="increase"
      />
    );
  }
  try {
    await act(async () =>
      root.render(
        <GameProvider source={source}>
          <App />
        </GameProvider>,
      ),
    );
    expect(
      document.querySelector('button[aria-label="Increase Score"]'),
    ).toBeNull();
    const chip = host.querySelector<HTMLButtonElement>(
      'button.db-free-play-counter-chip[aria-label="Edit player-2\'s Score 2"]',
    );
    expect(chip).not.toBeNull();
    expect(chip?.textContent).toContain("Score");
    expect(chip?.textContent).toContain("2");
    await act(async () => chip!.click());
    const plus = document.querySelector<HTMLButtonElement>(
      'button[aria-label="Increase Score"]',
    );
    expect(plus).not.toBeNull();
    await act(async () => plus!.click());
    expect(chip!.getAttribute("aria-label")).toBe("Edit player-2's Score 3");
    expect(source.inspect().frame.view).toHaveProperty(
      ["balances", "player-2", "score"],
      3,
    );
  } finally {
    await act(async () => root.unmount());
    source.dispose();
    host.remove();
  }
});

it("applies opening shared and per-player deals in applyFreePlaySetup", async () => {
  const dealModel = createGame({
    manifest: contract,
    state: {
      public: z.object({}),
      private: z.object({}),
      hidden: freePlayStateSchema(contract),
    },
    phases: { setup: z.object({}) },
  });
  const setupPhase = dealModel.phase("setup");
  const dealGame = dealModel.assemble({
    initial: {
      public: () => ({}),
      private: () => ({}),
      hidden: () => initialFreePlayState(),
    },
    initialPhase: "setup",
    phases: {
      setup: setupPhase.define({
        kind: "player",
        initialState: () => ({}),
        enter({ tx }) {
          applyFreePlaySetup(tx, {
            shuffle: ["deck"],
            deals: [
              { from: "deck", to: "table", count: 2 },
              { from: "deck", to: "hand", count: 2 },
            ],
          });
          tx.setActivePlayers([tx.state.table.playerOrder[0]]);
        },
        interactions: {},
      }),
    },
    view: dealModel.view((ctx) => freePlayView(ctx)),
  });
  const source = await localSource(dealGame, { players: 2, seed: 4 });
  const slots = (source.inspect().frame.view as FreePlayView).slots;
  const countOf = (zoneId: string, hostId: string) =>
    slots.find((slot) => slot.zoneId === zoneId && slot.hostId === hostId)
      ?.count;
  expect(countOf("table", "table")).toBe(2);
  expect(countOf("hand", "player-1")).toBe(2);
  expect(countOf("hand", "player-2")).toBe(2);
  expect(countOf("deck", "table")).toBe(3);
  source.dispose();
});

it("moves selected cards when tapping a valid destination zone", async () => {
  const host = document.createElement("div");
  document.body.append(host);
  const root = createRoot(host);
  const source = await localSource(game, { players: 2, seed: 8 });
  const { GameProvider, TableZone, useGame } = createTable<typeof game>();
  const handZone = {
    id: "hand",
    name: "Hand",
    scope: "perPlayer",
    visibility: "public",
    layout: { display: "row" },
  } as const;
  const tableZone = {
    id: "table",
    name: "Trick",
    scope: "shared",
    visibility: "public",
    layout: { display: "row" },
  } as const;
  function App() {
    const table = useGame();
    return (
      <>
        <button
          type="button"
          onClick={() => table.cardSelection.set(["heart"])}
        >
          Select heart
        </button>
        <TableZone
          zone={handZone}
          hostId={asPlayerId("player-1")}
          {...freePlayZoneProps(handZone, "player-1", {
            move: "playing.relocate",
          })}
        />
        <TableZone
          zone={tableZone}
          hostId="table"
          {...freePlayZoneProps(tableZone, "table", {
            move: "playing.relocate",
          })}
        />
      </>
    );
  }
  try {
    await act(async () =>
      root.render(
        <GameProvider source={source}>
          <App />
        </GameProvider>,
      ),
    );
    const dest = host.querySelector<HTMLElement>('[data-zone-id="table"]')!;
    expect(dest.getAttribute("data-tap-destination")).toBeNull();
    const selectBtn = host.querySelector<HTMLButtonElement>("button")!;
    await act(async () => selectBtn.click());
    expect(dest.getAttribute("data-tap-destination")).toBe("true");
    expect(
      host
        .querySelector('[data-zone-id="hand"]')
        ?.getAttribute("data-tap-destination"),
    ).toBeNull();
    const row = dest.querySelector<HTMLElement>("[data-selectable]")!;
    for (const type of ["pointerdown", "pointerup"]) {
      await act(async () =>
        row.dispatchEvent(
          new PointerEvent(type, {
            bubbles: true,
            pointerId: 1,
            pointerType: "mouse",
          }),
        ),
      );
    }
    await act(async () => row.click());
    const tableSlot = (source.inspect().frame.view as FreePlayView).slots.find(
      (slot) => slot.zoneId === "table" && slot.hostId === "table",
    );
    expect(tableSlot?.count).toBe(2);
  } finally {
    await act(async () => root.unmount());
    source.dispose();
    host.remove();
  }
});

it.each([
  {
    target: "wrapped row",
    selector: ".db-table-zone",
    zoneId: "table",
    hostId: "table",
  },
  {
    target: "standalone row",
    selector: ".db-card-row",
    zoneId: "table",
    hostId: "table",
  },
  {
    target: "standalone pile",
    selector: ".db-card-pile",
    zoneId: "table",
    hostId: "table",
  },
  {
    target: "standalone hand",
    selector: ".db-hand",
    zoneId: "hand",
    hostId: "player-1",
  },
  {
    target: "inactive hand tab",
    selector: ".db-table-tab",
    zoneId: "reserve",
    hostId: "player-1",
  },
] as const)(
  "draws a top card onto the $target with resolveDropParams",
  async ({ target, selector, zoneId, hostId }) => {
    const host = document.createElement("div");
    document.body.append(host);
    const root = createRoot(host);
    const source = await localSource(game, { players: 2, seed: 8 });
    const { GameProvider, DrawPile, TableZone, Hand, CardRow, CardPile } =
      createTable<typeof game>();
    const player = asPlayerId("player-1");
    const resolveDropParams = vi.fn(
      ({ zoneId, hostId }: { zoneId: string; hostId: string }) => ({
        source: freePlaySlotId("deck", "table"),
        destination: freePlaySlotId(zoneId, hostId),
      }),
    );
    await source.apply({
      actor: { seat: 0 },
      interactionId: "finish",
      params: {},
    });
    const tableZone = {
      id: "table",
      name: "Market",
      scope: "shared",
      visibility: "public",
      layout: { display: "row" },
    } as const;
    try {
      await act(async () =>
        root.render(
          <GameProvider source={source}>
            <DrawPile
              zoneId="deck"
              hostId="table"
              interaction="sandbox.draw"
              destinationZoneId="table"
              destinationHostId="table"
              params={{
                source: freePlaySlotId("deck", "table"),
                destination: freePlaySlotId("table", "table"),
              }}
              resolveDropParams={resolveDropParams}
            />
            {target === "wrapped row" ? (
              <TableZone zone={tableZone} hostId="table" />
            ) : target === "standalone row" ? (
              <CardRow zoneId="table" hostId="table" renderCard={() => null} />
            ) : target === "standalone pile" ? (
              <CardPile
                zoneId="table"
                hostId="table"
                label="Market"
                renderCard={() => null}
                renderFace={() => null}
              />
            ) : target === "standalone hand" ? (
              <Hand zoneId="hand" hostId={player} renderCard={() => null} />
            ) : (
              <TableSurface<typeof game>
                players={[{ id: player, name: "Player 1" }]}
                viewerId={player}
                zones={[
                  {
                    id: "hand",
                    name: "Hand",
                    scope: "perPlayer",
                    visibility: "public",
                    layout: { display: "hand" },
                  },
                  {
                    id: "reserve",
                    name: "Reserve",
                    scope: "perPlayer",
                    visibility: "ownerOnly",
                    layout: { display: "hand" },
                  },
                ]}
                renderZone={(zone) => <TableZone zone={zone} hostId={player} />}
                renderPlayer={() => null}
                controls={null}
              />
            )}
          </GameProvider>,
        ),
      );
      const pileButton = host.querySelector<HTMLButtonElement>(
        'button[data-draw-pile="deck"]',
      )!;
      const dropTarget = host.querySelector<HTMLElement>(
        `${selector}[data-zone-id="${zoneId}"]`,
      )!;
      pileButton.getBoundingClientRect = () => ({
        x: 0,
        y: 0,
        left: 0,
        top: 0,
        right: 80,
        bottom: 112,
        width: 80,
        height: 112,
        toJSON: () => ({}),
      });
      pileButton.setPointerCapture = () => {};
      dropTarget.getBoundingClientRect = () => ({
        x: 200,
        y: 0,
        left: 200,
        top: 0,
        right: 420,
        bottom: 120,
        width: 220,
        height: 120,
        toJSON: () => ({}),
      });

      const count = () =>
        (source.inspect().frame.view as FreePlayView).slots.find(
          (slot) => slot.zoneId === zoneId && slot.hostId === hostId,
        )?.count ?? 0;
      const before = count();
      await act(async () => {
        pileButton.dispatchEvent(
          new PointerEvent("pointerdown", {
            bubbles: true,
            button: 0,
            pointerId: 1,
            clientX: 40,
            clientY: 50,
          }),
        );
        window.dispatchEvent(
          new PointerEvent("pointermove", {
            bubbles: true,
            pointerId: 1,
            clientX: 260,
            clientY: 60,
          }),
        );
      });
      expect(
        resolveDropParams.mock.calls.filter(
          ([address]) => address.zoneId === zoneId && address.hostId === hostId,
        ),
      ).toHaveLength(1);
      expect(dropTarget.getAttribute("data-drop-target")).toBe("true");
      expect(dropTarget.getAttribute("data-drop-over")).toBe("true");
      await act(async () => {
        window.dispatchEvent(
          new PointerEvent("pointerup", {
            bubbles: true,
            pointerId: 1,
            clientX: 260,
            clientY: 60,
          }),
        );
      });
      expect(count()).toBe(before + 1);
      expect(dropTarget.hasAttribute("data-drop-target")).toBe(false);
      expect(dropTarget.hasAttribute("data-drop-over")).toBe(false);
    } finally {
      await act(async () => root.unmount());
      source.dispose();
      host.remove();
    }
  },
);

it("refills a market row up to its target count with a single button click", async () => {
  const host = document.createElement("div");
  document.body.append(host);
  const root = createRoot(host);
  const source = await localSource(game, { players: 2, seed: 8 });
  const { GameProvider, TableZone } = createTable<typeof game>();
  await source.apply({
    actor: { seat: 0 },
    interactionId: "finish",
    params: {},
  });
  const marketZone = {
    id: "table",
    name: "Market",
    scope: "shared",
    visibility: "public",
    layout: { display: "row", refill: { from: "deck", count: 4 } },
  } as const;
  try {
    await act(async () =>
      root.render(
        <GameProvider source={source}>
          <TableZone
            zone={marketZone}
            hostId="table"
            {...freePlayZoneProps(marketZone, "table", {
              move: "sandbox.move",
              refill: "sandbox.refill",
            })}
          />
        </GameProvider>,
      ),
    );
    const refillBtn = host.querySelector<HTMLButtonElement>(
      'button.db-zone-refill[aria-label="Refill Market to 4"]',
    );
    expect(refillBtn).not.toBeNull();
    await act(async () => refillBtn!.click());
    const slots = (source.inspect().frame.view as FreePlayView).slots;
    expect(
      slots.find((slot) => slot.zoneId === "table" && slot.hostId === "table")
        ?.count,
    ).toBe(4);
    expect(
      slots.find((slot) => slot.zoneId === "deck" && slot.hostId === "table")
        ?.count,
    ).toBe(1);
    expect(host.querySelector("button.db-zone-refill")).toBeNull();
  } finally {
    await act(async () => root.unmount());
    source.dispose();
    host.remove();
  }
});

it("rotates cards in 90-degree increments (cumulative CCW/CW) and sends cards to the back of their zone", async () => {
  const host = document.createElement("div");
  document.body.append(host);
  const root = createRoot(host);
  const source = await localSource(game, { players: 2, seed: 8 });
  const { GameProvider, useGame } = createTable<typeof game>();
  await source.apply({
    actor: { seat: 0 },
    interactionId: "finish",
    params: {},
  });
  const handSlot = freePlaySlotId("hand", "player-1");
  const initialOrder = [
    ...(source.inspect().frame.zones.hand["player-1"]?.cardIds ?? []),
  ];
  expect(initialOrder.length).toBeGreaterThanOrEqual(2);
  const [firstCardId, secondCardId] = initialOrder;

  function Probe() {
    const g = useGame();
    const cards = g.zones.get("hand", g.me!.id).getCards();
    const card = cards.find((entry) => entry.id === firstCardId)!;
    return (
      <>
        <button onClick={() => g.cardSelection.toggle(card.id)}>
          Select first
        </button>
        <button
          data-testid="select-reverse"
          onClick={() =>
            cards.length >= 2 && g.cardSelection.set([cards[1].id, cards[0].id])
          }
        >
          Select reverse
        </button>
        <FreePlayCardFace card={card} view={g.view} />
        <FreePlaySelectionBar />
      </>
    );
  }

  try {
    await act(async () =>
      root.render(
        <GameProvider source={source}>
          <Probe />
        </GameProvider>,
      ),
    );
    await act(async () =>
      host.querySelector<HTMLButtonElement>("button")!.click(),
    );
    const rotateLeftBtn = host.querySelector<HTMLButtonElement>(
      'button[aria-label="Rotate left"]',
    );
    const rotateRightBtn = host.querySelector<HTMLButtonElement>(
      'button[aria-label="Rotate right"]',
    );
    const sendToBackBtn = Array.from(
      host.querySelectorAll<HTMLButtonElement>("button"),
    ).find((btn) => btn.textContent === "Send to back");
    expect(rotateLeftBtn!.title).toBe("Rotate left");
    expect(rotateLeftBtn!.hasAttribute("aria-keyshortcuts")).toBe(false);
    expect(rotateRightBtn).not.toBeNull();
    expect(sendToBackBtn).not.toBeNull();

    // Rotate CCW from 0 -> -90 (normalized 270)
    await act(async () => rotateLeftBtn!.click());
    expect(
      (source.inspect().frame.view as FreePlayView).markers[handSlot][0],
    ).toMatchObject({ exhausted: false, rotation: -90 });
    const cardEl = host.querySelector<HTMLElement>(".db-free-play-card")!;
    expect(cardEl.dataset.cardRotation).toBe("270");
    expect(cardEl.style.getPropertyValue("--db-card-rotation")).toBe("-90deg");

    // Re-select and rotate CW twice: -90 -> 0 -> 90 (normalized 90)
    await act(async () =>
      host.querySelector<HTMLButtonElement>("button")!.click(),
    );
    await act(async () =>
      host
        .querySelector<HTMLButtonElement>('button[aria-label="Rotate right"]')!
        .click(),
    );
    expect(
      (source.inspect().frame.view as FreePlayView).markers[handSlot][0],
    ).toMatchObject({ exhausted: false, rotation: 0 });
    await act(async () =>
      host.querySelector<HTMLButtonElement>("button")!.click(),
    );
    await act(async () =>
      host
        .querySelector<HTMLButtonElement>('button[aria-label="Rotate right"]')!
        .click(),
    );
    expect(
      (source.inspect().frame.view as FreePlayView).markers[handSlot][0],
    ).toMatchObject({ exhausted: false, rotation: 90 });
    expect(cardEl.dataset.cardRotation).toBe("90");

    // Re-select and send first card to the back of the hand
    await act(async () =>
      host.querySelector<HTMLButtonElement>("button")!.click(),
    );
    const sendBtn = Array.from(
      host.querySelectorAll<HTMLButtonElement>("button"),
    ).find((btn) => btn.textContent === "Send to back");
    await act(async () => sendBtn!.click());
    const afterOrder =
      source.inspect().frame.zones.hand["player-1"]?.cardIds ?? [];
    expect(afterOrder[0]).toBe(secondCardId);
    expect(afterOrder[afterOrder.length - 1]).toBe(firstCardId);

    // Draw one more card so hand has >= 3 cards, select [b, a] in reverse order via UI,
    // and verify their original zone order [a, b] is preserved at the back.
    await act(async () => {
      await source.apply({
        actor: { seat: 0 },
        interactionId: "draw",
        params: {
          source: freePlaySlotId("deck", "table"),
          destination: handSlot,
        },
      });
    });
    const beforeMulti =
      source.inspect().frame.zones.hand["player-1"]?.cardIds ?? [];
    expect(beforeMulti.length).toBeGreaterThanOrEqual(3);
    const [a, b, c] = beforeMulti;
    await act(async () =>
      host
        .querySelector<HTMLButtonElement>('[data-testid="select-reverse"]')!
        .click(),
    );
    const multiSendBtn = Array.from(
      host.querySelectorAll<HTMLButtonElement>("button"),
    ).find((btn) => btn.textContent === "Send to back");
    await act(async () => multiSendBtn!.click());
    const multiOrder =
      source.inspect().frame.zones.hand["player-1"]?.cardIds ?? [];
    expect(multiOrder[0]).toBe(c);
    expect(multiOrder.slice(-2)).toEqual([a, b]);
  } finally {
    await act(async () => root.unmount());
    source.dispose();
    host.remove();
  }
});

it("keeps Battler commands on the manual tools and gives Discard its own icon", () => {
  const bindings = freePlayZoneProps({ id: "battlefield" }, "player-1");
  for (const [id, tool] of [
    ["toggleExhaustion", "exhaust"],
    ["damageCard", "addDamage"],
    ["healCard", "removeDamage"],
  ] as const) {
    expect(cardToolId(id)).toBe(tool);
    expect(bindings.isPrimaryCardAction({ id, key: `play.${id}` })).toBe(false);
  }
  expect(cardToolIcon("discard")).not.toBe(cardToolIcon("trash"));
  expect(cardToolIcon("exhaust")).not.toBe(cardToolIcon("exhaust", true));
});

it("renders Free Play CardActions as a floating toolbar with paired Rotate, Damage stepper, and More overflow", async () => {
  const host = document.createElement("div");
  document.body.append(host);
  const root = createRoot(host);
  const source = await localSource(game, { players: 2, seed: 8 });
  const { GameProvider } = createTable<typeof game>();
  await source.apply({
    actor: { seat: 0 },
    interactionId: "finish",
    params: {},
  });
  const tableCardId = "lead";
  const anchor = document.createElement("button");
  anchor.style.setProperty("--table", "#5c4334");
  host.append(anchor);

  const onInspect = vi.fn();
  const onClose = vi.fn();
  const bindings = freePlayZoneProps(
    { id: "table", layout: { display: "row" } },
    "table",
    { move: "sandbox.move" },
  );

  try {
    await act(async () =>
      root.render(
        <GameProvider source={source}>
          <TableActionsContext.Provider value={{ layout: "toolbar" }}>
            <ZoneCardActions.Provider value={bindings}>
              <CardActions
                cardId={tableCardId}
                anchor={anchor}
                onInspect={onInspect}
                onClose={onClose}
              />
            </ZoneCardActions.Provider>
          </TableActionsContext.Provider>
        </GameProvider>,
      ),
    );
    const toolbar = document.body.querySelector<HTMLElement>(
      '.db-card-toolbar[data-layout="toolbar"]',
    );
    expect(toolbar).not.toBeNull();
    expect(toolbar!.querySelector(".db-card-action-arrow")).toBeNull();

    const rotateGroup = toolbar!.querySelector(
      '[role="group"][aria-label="Rotate"]',
    );
    expect(rotateGroup).not.toBeNull();
    expect(
      rotateGroup!.querySelector('[role="menuitem"][aria-label="Rotate left"]'),
    ).not.toBeNull();
    expect(
      rotateGroup!.querySelector(
        '[role="menuitem"][aria-label="Rotate right"]',
      ),
    ).not.toBeNull();

    const damageGroup = toolbar!.querySelector(
      '[role="group"][aria-label="Damage"]',
    );
    expect(damageGroup).not.toBeNull();
    expect(damageGroup!.querySelector(".db-toolbar-count")?.textContent).toBe(
      "0",
    );
    const decItem = damageGroup!.querySelector(
      '[role="menuitem"][aria-label="−1 damage"]',
    );
    expect(decItem).not.toBeNull();
    expect(decItem!.getAttribute("aria-disabled")).toBe("true");
    expect(
      damageGroup!.querySelector('[role="menuitem"][aria-label="+1 damage"]'),
    ).not.toBeNull();
    const counterGroup = toolbar!.querySelector(
      '[role="group"][aria-label="Counters"]',
    );
    expect(counterGroup!.querySelector(".db-toolbar-count")?.textContent).toBe(
      "0",
    );
    expect(
      counterGroup!
        .querySelector('[role="menuitem"][aria-label="Remove counter"]')!
        .getAttribute("aria-disabled"),
    ).toBe("true");

    const inspectItem = toolbar!.querySelector(
      '[role="menuitem"][aria-label="Inspect card"]',
    );
    expect(inspectItem).not.toBeNull();
    expect(inspectItem!.textContent).toBe("Inspect");

    // Send to back is tucked into the Base UI More submenu trigger (registered as a menuitem for keyboard navigation)
    expect(document.body.querySelector(".db-toolbar-overflow")).toBeNull();
    const moreTrigger = toolbar!.querySelector<HTMLElement>(
      '[role="menuitem"][aria-label="More actions"]',
    );
    expect(moreTrigger).not.toBeNull();
    expect(moreTrigger!.getAttribute("aria-haspopup")).toBe("menu");
    await act(async () => moreTrigger!.click());
    const overflow = document.body.querySelector(".db-toolbar-overflow");
    expect(overflow).not.toBeNull();
    expect(overflow!.textContent).toContain("Send to back");
  } finally {
    await act(async () => root.unmount());
    source.dispose();
    host.remove();
  }
});

it("keeps the card toolbar open while damage and counters change", async () => {
  const host = document.createElement("div");
  document.body.append(host);
  const root = createRoot(host);
  const source = await localSource(game, { players: 2, seed: 8 });
  const { GameProvider, useGame } = createTable<typeof game>();
  await source.apply({
    actor: { seat: 0 },
    interactionId: "finish",
    params: {},
  });
  const anchor = document.createElement("button");
  host.append(anchor);
  const onAction = vi.fn();
  const onClose = vi.fn();
  const item = (name: string) =>
    document.body.querySelector<HTMLElement>(
      `.db-card-toolbar [role="menuitem"][aria-label="${name}"]`,
    )!;
  const count = (id: string) =>
    document.body.querySelector(`[data-count="${id}"]`)?.textContent;
  function Toolbar() {
    const game = useGame();
    return (
      <CardActions
        cardId="lead"
        anchor={anchor}
        onChooseAction={(route) =>
          game.interactions
            .get(route.key as "sandbox.addDamage")
            .getSubmitProps({ cardIds: ["lead"] })
            .onClick()
        }
        onAction={onAction}
        onClose={onClose}
      />
    );
  }
  try {
    await act(async () =>
      root.render(
        <GameProvider source={source}>
          <TableActionsContext.Provider value={{ layout: "toolbar" }}>
            <Toolbar />
          </TableActionsContext.Provider>
        </GameProvider>,
      ),
    );
    const damage = item("+1 damage");
    await act(async () => damage.click());
    await act(async () => damage.click());
    await act(async () => item("Add counter").click());
    expect([count("damage"), count("counters")]).toEqual(["2", "1"]);
    // The same button stays in place, so focus and a second tap still land.
    expect(item("+1 damage")).toBe(damage);
    const remove = item("Remove counter");
    await act(async () => remove.click());
    expect(count("counters")).toBe("0");
    expect(item("Remove counter")).toBe(remove);
    expect(onAction).not.toHaveBeenCalled();
    expect(onClose).not.toHaveBeenCalled();
    await act(async () => item("Rotate right").click());
    expect(onAction).toHaveBeenCalledOnce();
    expect(onClose).toHaveBeenCalled();
  } finally {
    await act(async () => root.unmount());
    source.dispose();
    host.remove();
  }
});

it("keeps cards selected while damage and counters change", async () => {
  const host = document.createElement("div");
  document.body.append(host);
  const root = createRoot(host);
  const source = await localSource(game, { players: 2, seed: 8 });
  const { GameProvider, useGame } = createTable<typeof game>();
  await source.apply({
    actor: { seat: 0 },
    interactionId: "finish",
    params: {},
  });
  let selected: readonly string[] = [];
  function App() {
    const game = useGame();
    selected = game.cardSelection.cardIds;
    return (
      <>
        <button
          data-select
          onClick={() => game.cardSelection.set(["lead", "heart"])}
        />
        <FreePlaySelectionBar />
      </>
    );
  }
  const button = (name: string) =>
    host.querySelector<HTMLButtonElement>(`button[aria-label="${name}"]`)!;
  try {
    await act(async () =>
      root.render(
        <GameProvider source={source}>
          <App />
        </GameProvider>,
      ),
    );
    await act(async () =>
      host.querySelector<HTMLButtonElement>("[data-select]")!.click(),
    );
    const damage = button("+1 damage");
    await act(async () => damage.click());
    await act(async () => damage.click());
    await act(async () => button("Add counter").click());
    expect(button("+1 damage")).toBe(damage);
    expect(selected).toEqual(["lead", "heart"]);
    // Any other update still clears the selection.
    await act(async () => button("Rotate right").click());
    expect(selected).toEqual([]);
    expect(host.querySelector('[role="toolbar"]')).toBeNull();
  } finally {
    await act(async () => root.unmount());
    source.dispose();
    host.remove();
  }
});

it("reads markers saved before card counters existed", () => {
  const saved = {
    freePlay: {
      moves: { "player-1": { number: 1, kind: "addDamage", cardId: "lead" } },
      markers: { lead: { exhausted: true, damage: 2 } },
    },
  };
  expect(freePlayStateSchema(contract).parse(saved)).toEqual(saved);
});

it("adds and removes card counters without disturbing the other markers", async () => {
  const source = await localSource(game, { players: 2, seed: 8 });
  const apply = (interactionId: string, cardIds: string[]) =>
    source.apply({
      actor: { seat: 0 },
      interactionId,
      params: { cardIds },
    } as Parameters<typeof source.apply>[0]);
  const lead = () =>
    (source.inspect().frame.view as FreePlayView).markers[
      freePlaySlotId("table", "table")
    ][0];
  try {
    await source.apply({
      actor: { seat: 0 },
      interactionId: "finish",
      params: {},
    });
    expect(await apply("removeCounter", ["lead"])).toMatchObject({
      accepted: false,
    });
    await apply("addDamage", ["lead"]);
    await apply("addCounter", ["lead", "heart"]);
    await apply("addCounter", ["lead"]);
    expect(lead()).toEqual({ exhausted: false, damage: 1, counters: 2 });
    // A group removal needs a counter on every selected card.
    expect(await apply("removeCounter", ["lead", "club"])).toMatchObject({
      accepted: false,
    });
    await apply("rotateRight", ["lead"]);
    expect(lead()).toMatchObject({ rotation: 90, damage: 1, counters: 2 });
    await apply("exhaust", ["lead"]);
    expect(lead()).toEqual({ exhausted: true, damage: 1, counters: 2 });
    await apply("removeCounter", ["lead"]);
    expect(lead()).toEqual({ exhausted: true, damage: 1, counters: 1 });
  } finally {
    source.dispose();
  }
});

it("adjusts counters from the selection bar and shows them on the card in both languages", async () => {
  for (const locale of ["en", "ja"] as const) {
    const host = document.createElement("div");
    document.body.append(host);
    const root = createRoot(host);
    const source = await localSource(game, { players: 2, seed: 8 });
    await source.apply({
      actor: { seat: 0 },
      interactionId: "finish",
      params: {},
    });
    const { GameProvider, useGame } = createTable<typeof game>();
    function App() {
      const game = useGame();
      const card = game.cards.get("lead");
      return (
        <>
          <button onClick={() => game.cardSelection.set([card.id])}>
            Pick
          </button>
          <p role="status">
            {describeFreePlayMove(game.view, game.players.getAll(), locale)}
          </p>
          <FreePlayCardFace card={card} view={game.view} />
          <FreePlaySelectionBar />
        </>
      );
    }
    try {
      await act(async () =>
        root.render(
          <TableLocaleProvider
            locale={locale}
            freePlayActions={{ "sandbox.addCounter": "addCounter" }}
          >
            <GameProvider source={source}>
              <App />
            </GameProvider>
          </TableLocaleProvider>,
        ),
      );
      await act(async () => host.querySelector("button")!.click());
      const add = host.querySelector<HTMLButtonElement>(
        locale === "ja"
          ? 'button[aria-label="カードにカウンターを置く"]'
          : 'button[aria-label="Add counter"]',
      )!;
      await act(async () => add.click());
      expect(host.querySelector(".db-free-play-markers")?.textContent).toBe(
        locale === "ja" ? "カウンター1" : "1 counter",
      );
      expect(host.querySelector('[role="status"]')?.textContent).toBe(
        locale === "ja"
          ? "player-1さんがカードにカウンターを置きました。"
          : "player-1 added counters to cards",
      );
    } finally {
      await act(async () => root.unmount());
      source.dispose();
      host.remove();
    }
  }
});
