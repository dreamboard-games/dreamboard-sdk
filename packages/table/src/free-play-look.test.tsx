import { expect, it } from "vitest";
import {
  compileManifest,
  createGame,
  createReducerBundle,
  parseTopologyManifestJson,
  z,
} from "@dreamboard-games/sdk/reducer";
import { localSource } from "@dreamboard-games/sdk/testing";
import { describeFreePlayMove } from "./free-play-ui";
import { freePlaySlotId } from "./free-play-slot";
import {
  freePlayStateSchema,
  freePlayView,
  initialFreePlayState,
  type FreePlayView,
} from "./free-play-state";
import { applyFreePlaySetup } from "./free-play-setup";
import { freePlayTools } from "./free-play-tools";

const names = ["Ash", "Birch", "Cedar", "Date", "Elm", "Fir"];
const set = { cardSchema: { type: "object", properties: {}, required: [] } };
const contract = compileManifest(
  parseTopologyManifestJson({
    players: { minPlayers: 2, maxPlayers: 2 },
    zones: [
      { id: "deck", name: "Deck", scope: "shared", visibility: "hidden" },
      {
        id: "library",
        name: "Library",
        scope: "perPlayer",
        visibility: "hidden",
      },
      { id: "hand", name: "Hand", scope: "perPlayer", visibility: "ownerOnly" },
      { id: "discard", name: "Discard", scope: "shared", visibility: "public" },
    ],
    resources: [],
    boards: [],
    cardSets: [
      {
        ...set,
        id: "cards",
        name: "Cards",
        defaultHome: { type: "zone", zoneId: "deck" },
        cards: names.map((name) => ({
          id: `id-${name}`,
          cardType: "tree",
          name: `Name ${name}`,
          text: `Text ${name}`,
          frontImage: `assets/${name}.png`,
          backImage: "assets/back.png",
          count: 1,
          properties: {},
        })),
      },
      {
        ...set,
        id: "own",
        name: "Own",
        defaultHome: { type: "zone", zoneId: "library" },
        cards: [
          {
            id: "own",
            cardType: "tree",
            name: "Own",
            count: 2,
            scope: "perPlayer",
            properties: {},
          },
        ],
      },
    ],
  }),
);
const model = createGame({
  manifest: contract,
  state: {
    public: z.object({}),
    private: z.object({}),
    hidden: freePlayStateSchema(contract),
  },
  phases: { play: z.object({}) },
});
const play = model.phase("play");
const tools = freePlayTools(play);
const decks = { zones: ["deck", "library"] };
const all = { zones: ["deck", "library", "hand", "discard"] };
const game = model.assemble({
  initial: {
    public: () => ({}),
    private: () => ({}),
    hidden: () => initialFreePlayState(),
  },
  initialPhase: "play",
  phases: {
    play: play.define({
      kind: "player",
      initialState: () => ({}),
      enter({ tx }) {
        applyFreePlaySetup(tx, { shuffle: ["deck"] });
        tx.setActivePlayers(tx.state.table.playerOrder);
      },
      interactions: {
        lookAtTop: tools.lookAtTop(decks),
        placeLookedCard: tools.placeLookedCard({ discard: "discard" }),
        finishLooking: tools.finishLooking(),
        searchDeck: tools.searchDeck(decks),
        takeSearchedCard: tools.takeSearchedCard({ to: "hand" }),
        finishSearching: tools.finishSearching(),
        draw: tools.draw(all),
        move: tools.move({ ...all, piles: ["deck"] }),
        shuffle: tools.shuffle(decks),
      },
    }),
  },
  view: model.view(freePlayView),
});

const bundle = createReducerBundle(game);
type State = Awaited<ReturnType<typeof bundle.initialize>>["state"];
const players = ["player-1", "player-2"];
const deck = freePlaySlotId("deck", "table");
const hand = (player: string) => freePlaySlotId("hand", player);

/** Drives both seats over the bundle hosted rooms run, keeping every state. */
async function room() {
  const initial = await bundle.initialize({
    table: contract.normalSetup.createInitialTable({ playerIds: players }),
    playerIds: players,
    rngSeed: 4,
  });
  const states: State[] = [initial.state];
  const state = () => states.at(-1)!;
  const seat = (playerId: string, at = state()) => {
    const projection = bundle.project({
      state: at,
      playerIds: [playerId],
      referenceBasis: { sessionId: "look", version: states.length },
    });
    return {
      text: JSON.stringify(projection),
      view: JSON.parse(
        JSON.stringify(projection.seats[playerId].view),
      ) as FreePlayView,
    };
  };
  return {
    states,
    state,
    seat,
    deck: () =>
      (state().domain.table as { zones: { deck: { table: string[] } } }).zones
        .deck.table,
    discard: () =>
      (state().domain.table as { zones: { discard: { table: string[] } } })
        .zones.discard.table,
    async act(playerId: string, interactionId: string, params: object = {}) {
      const referenceBasis = { sessionId: "look", version: states.length };
      const result = await bundle.dispatch({
        state: state(),
        input: {
          kind: "interaction",
          basis: {
            ...referenceBasis,
            actionSetVersion: "look",
            perspectivePlayerId: playerId,
          },
          playerId,
          interactionId,
          params: params as Record<string, string | number>,
        },
        referenceBasis,
      });
      if (result.kind === "accept") states.push(result.state);
      return result;
    },
  };
}
const nameOf = (id: string) => id.replace("id-", "Name ");
/** Any trace of a card face: its id, name, text or image. */
const faces = /id-[A-Z]|Name [A-Z]|Text [A-Z]|assets\/[A-Z]/;

it("shows the top cards to the looking player and only a count to everyone else", async () => {
  const table = await room();
  const top = table.deck().slice(0, 3);
  expect(
    await table.act("player-1", "lookAtTop", { source: deck, count: 3 }),
  ).toMatchObject({ kind: "accept", events: [] });
  const mine = table.seat("player-1").view;
  expect(mine.lookedCards?.map((card) => card.name)).toEqual(top.map(nameOf));
  expect(mine.lookedCards?.[0]).toEqual({
    name: nameOf(top[0]),
    text: top[0].replace("id-", "Text "),
    frontImage: `assets/${top[0].slice(3)}.png`,
  });
  const other = table.seat("player-2");
  expect(other.view.looks).toEqual([
    {
      playerId: "player-1",
      kind: "top",
      zoneId: "deck",
      hostId: "table",
      count: 3,
    },
  ]);
  expect(other.view.moves["player-1"]).toEqual({
    number: 1,
    kind: "lookAtTop",
    count: 3,
  });
  expect(other.view).not.toHaveProperty("lookedCards");
  expect(other.text).not.toMatch(faces);
  const people = [{ id: "player-1", name: "Player 1" }];
  expect(describeFreePlayMove(other.view, people)).toBe(
    "Player 1 looked at the top 3 cards of a deck",
  );
  expect(describeFreePlayMove(other.view, people, "ja")).toBe(
    "Player 1さんが山札の上から3枚を見ました。",
  );
});

it("puts each looked-at card on top, on the bottom or in the discard pile", async () => {
  const table = await room();
  const [a, b, c, ...rest] = table.deck();
  await table.act("player-1", "lookAtTop", { source: deck, count: 3 });
  await table.act("player-1", "placeLookedCard", { card: "0", to: "bottom" });
  expect(table.deck()).toEqual([b, c, ...rest, a]);
  // Neither the state another seat receives nor the history names the card.
  expect(table.seat("player-2").text).not.toMatch(faces);
  expect(table.seat("player-2").view.moves["player-1"]).toEqual({
    number: 2,
    kind: "putOnBottom",
    count: 1,
  });
  await table.act("player-1", "placeLookedCard", { card: "1", to: "top" });
  expect(table.deck()).toEqual([c, b, ...rest, a]);
  expect(table.seat("player-2").text).not.toMatch(faces);
  await table.act("player-1", "placeLookedCard", { card: "0", to: "discard" });
  expect(table.discard()).toEqual([b]);
  // The last card ends the look, and the discard is public.
  expect(table.seat("player-1").view).not.toHaveProperty("looks");
  expect(table.seat("player-1").view).not.toHaveProperty("lookedCards");
  expect(table.seat("player-2").text).toContain(b);
  expect(table.seat("player-2").text).not.toContain(c);
});

it("lets only the looking player act on the look, and only inside it", async () => {
  const table = await room();
  await table.act("player-1", "lookAtTop", { source: deck, count: 2 });
  for (const [player, interaction, params] of [
    ["player-2", "placeLookedCard", { card: "0", to: "top" }],
    ["player-2", "finishLooking", {}],
    ["player-1", "placeLookedCard", { card: "2", to: "top" }],
    ["player-1", "lookAtTop", { source: deck, count: 7 }],
    [
      "player-1",
      "lookAtTop",
      { source: freePlaySlotId("library", "player-2"), count: 1 },
    ],
  ] as const) {
    const result = await table.act(player, interaction, params);
    expect(result.kind).toBe("reject");
    expect(JSON.stringify(result)).not.toMatch(faces);
  }
  const before = table.deck();
  expect((await table.act("player-1", "finishLooking")).kind).toBe("accept");
  expect(table.deck()).toEqual(before);
  expect(table.seat("player-2").view).not.toHaveProperty("looks");
});

it("keeps the deck usable when the looking player goes away", async () => {
  const table = await room();
  const [first, second] = table.deck();
  await table.act("player-1", "lookAtTop", { source: deck, count: 2 });
  // Player 1 is gone. Player 2 draws a card player 1 was looking at.
  expect(
    (
      await table.act("player-2", "draw", {
        source: deck,
        destination: hand("player-2"),
      })
    ).kind,
  ).toBe("accept");
  const left = () => table.seat("player-1").view.lookedCards;
  expect(left()?.map((card) => card.name)).toEqual([nameOf(second)]);
  // Returning it does not tell player 1 which card came back.
  const move = await table.act("player-2", "move", {
    cardIds: [first],
    destination: deck,
  });
  expect(move.kind).toBe("accept");
  expect(table.deck()[0]).toBe(first);
  expect(left()?.map((card) => card.name)).toEqual([nameOf(second)]);
  expect(table.seat("player-1").text).not.toContain(nameOf(first));
  // Shuffling ends the look, so an absent player cannot leave it open.
  expect((await table.act("player-2", "shuffle", { slot: deck })).kind).toBe(
    "accept",
  );
  for (const player of players) {
    expect(table.seat(player).view).not.toHaveProperty("looks");
    expect(table.seat(player).text).not.toMatch(faces);
  }
});

it("replays from a saved position and reads saves made before looks existed", async () => {
  const table = await room();
  const saved = JSON.stringify(table.state());
  expect(saved).not.toContain("looks");
  const script = [
    ["lookAtTop", { source: deck, count: 3 }],
    ["placeLookedCard", { card: "2", to: "top" }],
    ["finishLooking", {}],
  ] as const;
  for (const [interaction, params] of script)
    await table.act("player-1", interaction, params);
  const first = table.states.map((state) => JSON.stringify(state));
  expect(first).toHaveLength(4);
  table.states.length = 0;
  table.states.push(JSON.parse(saved) as State);
  for (const [interaction, params] of script)
    await table.act("player-1", interaction, params);
  expect(table.states.map((state) => JSON.stringify(state))).toEqual(first);
});

it("survives a checkpoint taken in the middle of a look", async () => {
  const source = await localSource(game, { players: 2, seed: 4 });
  try {
    await source.submit("lookAtTop", { source: deck, count: 2 });
    const checkpoint = source.checkpoint();
    const cards = (source.inspect().frame.view as FreePlayView).lookedCards;
    await source.submit("finishLooking", {});
    source.restore(checkpoint);
    expect((source.inspect().frame.view as FreePlayView).lookedCards).toEqual(
      cards,
    );
  } finally {
    source.dispose();
  }
});

it("lists a searched deck by name for the searcher and tells others only that it is searched", async () => {
  const table = await room();
  await table.act("player-1", "searchDeck", { source: deck });
  expect(
    table.seat("player-1").view.lookedCards?.map((card) => card.name),
  ).toEqual(names.map((name) => `Name ${name}`));
  const other = table.seat("player-2");
  expect(other.view.looks).toEqual([
    {
      playerId: "player-1",
      kind: "search",
      zoneId: "deck",
      hostId: "table",
      count: names.length,
    },
  ]);
  expect(other.view).not.toHaveProperty("lookedCards");
  expect(other.text).not.toMatch(faces);
  expect(
    describeFreePlayMove(other.view, [{ id: "player-1", name: "Player 1" }]),
  ).toBe("Player 1 searched a deck of 6 cards");
});

it.each(["yes", "no"])(
  "takes a searched card into the hand without naming it, shuffle=%s",
  async (shuffle) => {
    const table = await room();
    const before = table.deck();
    await table.act("player-1", "searchDeck", { source: deck });
    // "2" is Cedar in the sorted list, wherever it sits in the deck.
    const taken = await table.act("player-1", "takeSearchedCard", {
      card: "2",
      shuffle,
    });
    expect(taken.kind).toBe("accept");
    expect(table.seat("player-1").text).toContain("Name Cedar");
    const rest = before.filter((id) => id !== "id-Cedar");
    if (shuffle === "no") expect(table.deck()).toEqual(rest);
    else expect(table.deck()).not.toEqual(rest);
    expect([...table.deck()].sort()).toEqual([...rest].sort());
    const other = table.seat("player-2");
    expect(other.text).not.toMatch(faces);
    expect(other.view).not.toHaveProperty("looks");
    expect(other.view.moves["player-1"]).toEqual({
      number: 2,
      kind: "takeSearchedCard",
      count: 1,
    });
  },
);

it("shuffles by default, ends other looks at that deck, and keeps the two flows apart", async () => {
  const table = await room();
  await table.act("player-2", "lookAtTop", { source: deck, count: 2 });
  await table.act("player-1", "searchDeck", { source: deck });
  // Each player still sees only their own cards.
  expect(table.seat("player-2").view.lookedCards).toHaveLength(2);
  expect(table.seat("player-1").view.lookedCards).toHaveLength(6);
  for (const [player, interaction, params] of [
    ["player-1", "placeLookedCard", { card: "0", to: "top" }],
    ["player-1", "finishLooking", {}],
    ["player-2", "takeSearchedCard", { card: "0", shuffle: "no" }],
    ["player-2", "finishSearching", { shuffle: "no" }],
  ] as const)
    expect((await table.act(player, interaction, params)).kind).toBe("reject");
  const before = table.deck();
  expect(
    (await table.act("player-1", "finishSearching", { shuffle: "yes" })).kind,
  ).toBe("accept");
  expect(table.deck()).not.toEqual(before);
  for (const player of players)
    expect(table.seat(player).view).not.toHaveProperty("looks");
});

it("lets others use a deck while an absent player's search is open", async () => {
  const table = await room();
  await table.act("player-1", "searchDeck", { source: deck });
  const drawn = table.deck()[0];
  const draw = await table.act("player-2", "draw", {
    source: deck,
    destination: hand("player-2"),
  });
  expect(draw.kind).toBe("accept");
  expect(
    table.seat("player-1").view.lookedCards?.map((card) => card.name),
  ).not.toContain(nameOf(drawn));
  await table.act("player-2", "shuffle", { slot: deck });
  expect(table.seat("player-1").view).not.toHaveProperty("looks");
});
