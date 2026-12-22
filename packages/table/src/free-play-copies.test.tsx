import { afterAll, expect, it, vi } from "vitest";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { GlobalRegistrator } from "@happy-dom/global-registrator";
import {
  compileManifest,
  createGame,
  createReducerBundle,
  parseTopologyManifestJson,
  z,
} from "@dreamboard-games/sdk/reducer";
import { localSource } from "@dreamboard-games/sdk/testing";
import { CardActions } from "./components/card-actions";
import { freePlayCopyCards } from "./free-play-copies";
import { freePlaySlotId } from "./free-play-slot";
import {
  freePlayStateSchema,
  freePlayView,
  initialFreePlayState,
  type FreePlayView,
} from "./free-play-state";
import { freePlayTools } from "./free-play-tools";
import { applyFreePlaySetup } from "./free-play-setup";
import { TableActionsContext } from "./components/action-surface";
import { createTable } from "./index";
import { TableLocaleProvider } from "./table-locale";

vi.hoisted(async () => {
  const { GlobalRegistrator } = await import("@happy-dom/global-registrator");
  GlobalRegistrator.register();
  Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
});
afterAll(async () => {
  await GlobalRegistrator.unregister();
  Reflect.deleteProperty(globalThis, "IS_REACT_ACT_ENVIRONMENT");
});

/** Studio builds its Free Play manifest from JSON, so the test does too. */
function tableGame(copies = true) {
  const contract = compileManifest(
    parseTopologyManifestJson({
      players: { minPlayers: 2, maxPlayers: 2 },
      zones: [
        {
          id: "hand",
          name: "Hand",
          scope: "perPlayer",
          visibility: "ownerOnly",
        },
        { id: "deck", name: "Deck", scope: "shared", visibility: "hidden" },
        { id: "table", name: "Table", scope: "shared", visibility: "public" },
      ],
      resources: [],
      boards: [],
      cardSets: [
        {
          id: "cards",
          name: "Cards",
          cardSchema: { type: "object", properties: {}, required: [] },
          defaultHome: { type: "zone", zoneId: "deck" },
          cards: [
            {
              id: "goblin",
              cardType: "creature",
              name: "Goblin",
              text: "Haste",
              frontImage: "assets/goblin.png",
              backImage: "assets/back.png",
              count: 1,
              properties: {},
              home: { type: "zone", zoneId: "table" },
            },
            {
              id: "knight",
              cardType: "creature",
              name: "Knight",
              count: 1,
              properties: {},
              home: { type: "zone", zoneId: "table" },
            },
            {
              id: "stock",
              cardType: "creature",
              name: "Stock",
              count: 3,
              properties: {},
            },
          ],
        },
        ...(copies ? [freePlayCopyCards] : []),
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
  const zones = ["hand", "deck", "table"];
  return model.assemble({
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
          createCopy: tools.createCopy({ zones }),
          removeCopy: tools.removeCopy({ zones }),
          addDamage: tools.addDamage({ zones }),
          flip: tools.flip({ zones }),
          move: tools.move({ zones, piles: ["deck"] }),
        },
      }),
    },
    view: model.view(freePlayView),
  });
}

type Source = Awaited<ReturnType<typeof start>>;
const start = (copies = true) =>
  localSource(tableGame(copies), { players: 2, seed: 3 });
const createCopy = (source: Source, cardId: string) =>
  source.submit("createCopy", { cardId });
const removeCopy = (source: Source, cardId: string) =>
  source.submit("removeCopy", { cardId });
const view = (source: Source) => source.inspect().frame.view as FreePlayView;
const onTable = (source: Source) => source.inspect().frame.zones.table.table;
const targets = (source: Source, id: string) =>
  source
    .inspect()
    .frame.availableInteractions.find((entry) => entry.interactionId === id)
    ?.inputs[0].domain;

it("puts a copy with the same face beside the original and leaves markers behind", async () => {
  const source = await start();
  try {
    expect(await source.submit("addDamage", { cardIds: ["goblin"] })).toEqual({
      accepted: true,
    });
    expect(await createCopy(source, "goblin")).toEqual({ accepted: true });
    const { cardIds, cardViewsById } = onTable(source);
    expect(cardIds).toEqual(["goblin", "free-play-copy-1", "knight"]);
    expect(cardViewsById["free-play-copy-1"]).toMatchObject({
      name: "Goblin",
      text: "Haste",
      frontImage: "assets/goblin.png",
      backImage: "assets/back.png",
    });
    expect(view(source).markers[freePlaySlotId("table", "table")]).toEqual([
      { exhausted: false, damage: 1 },
      { exhausted: false, damage: 0 },
      { exhausted: false, damage: 0 },
    ]);
    expect(view(source).moves["player-1"]).toMatchObject({
      kind: "createCopy",
      cardId: "goblin",
    });
    // A copy can be copied, and a face without images clears the old ones.
    await createCopy(source, "free-play-copy-1");
    const again = onTable(source).cardIds[2];
    expect(onTable(source).cardViewsById[again]).toMatchObject({
      name: "Goblin",
      frontImage: "assets/goblin.png",
    });
    await removeCopy(source, "free-play-copy-1");
    await createCopy(source, "knight");
    const reused = onTable(source).cardViewsById["free-play-copy-1"];
    expect(reused.name).toBe("Knight");
    expect(reused.frontImage).toBeUndefined();
  } finally {
    source.dispose();
  }
});

it("keeps unused and removed copies out of everything players receive", async () => {
  const source = await start();
  try {
    expect(JSON.stringify(source.inspect().frame)).not.toContain(
      "free-play-copy",
    );
    const slots = view(source).slots;
    await createCopy(source, "goblin");
    await source.submit("addDamage", { cardIds: ["free-play-copy-1"] });
    expect(await removeCopy(source, "free-play-copy-1")).toEqual({
      accepted: true,
    });
    expect(view(source).slots).toEqual(slots);
    expect(JSON.stringify(source.inspect().frame)).not.toContain(
      "free-play-copy",
    );
    // The next copy starts without the removed one's damage.
    await createCopy(source, "goblin");
    expect(view(source).markers[freePlaySlotId("table", "table")]).toEqual(
      Array.from({ length: 3 }, () => ({ exhausted: false, damage: 0 })),
    );
  } finally {
    source.dispose();
  }
});

it("copies only face-up public cards and removes only copies", async () => {
  const source = await start();
  try {
    expect(targets(source, "createCopy")).toMatchObject({
      eligibleTargets: ["goblin", "knight"],
    });
    expect(await removeCopy(source, "goblin")).toMatchObject({
      accepted: false,
    });
    await createCopy(source, "goblin");
    expect(targets(source, "removeCopy")).toMatchObject({
      eligibleTargets: ["free-play-copy-1"],
    });
    await source.submit("flip", { cardIds: ["free-play-copy-1"] });
    // A face-down copy looks like any other face-down card.
    expect(JSON.stringify(source.inspect().frame)).not.toContain(
      "free-play-copy",
    );
    expect(targets(source, "createCopy")).toMatchObject({
      eligibleTargets: ["goblin", "knight"],
    });
  } finally {
    source.dispose();
  }
});

it("leaves games without copy cards as they were", async () => {
  const source = await start(false);
  try {
    expect(view(source)).not.toHaveProperty("copiesLeft");
    expect(targets(source, "createCopy")).toMatchObject({
      eligibleTargets: [],
    });
    expect(await createCopy(source, "goblin")).toMatchObject({
      accepted: false,
    });
  } finally {
    source.dispose();
  }
});

/** Studio's undo replays accepted inputs from a saved position. */
it("replays copying and removing from a saved position without changing it", async () => {
  const game = tableGame();
  const bundle = createReducerBundle(game);
  const playerIds = ["player-1", "player-2"];
  const initial = await bundle.initialize({
    table: game.contract.manifest.normalSetup.createInitialTable({ playerIds }),
    playerIds,
    rngSeed: 3,
  });
  type State = typeof initial.state;
  const basis = { sessionId: "undo", version: 1 };
  const inputs = [
    ["createCopy", "goblin"],
    ["createCopy", "knight"],
    ["removeCopy", "free-play-copy-1"],
    ["createCopy", "knight"],
  ] as const;
  const play = async (state: State) => {
    const states = [state];
    for (const [interactionId, cardId] of inputs) {
      const result = await bundle.dispatch({
        state: states.at(-1)!,
        input: {
          kind: "interaction",
          basis: {
            ...basis,
            actionSetVersion: "undo",
            perspectivePlayerId: "player-1",
          },
          playerId: "player-1",
          interactionId,
          params: { cardId },
        },
        referenceBasis: basis,
      });
      if (result.kind === "reject")
        throw new Error(result.message ?? result.errorCode);
      states.push(result.state);
    }
    return states;
  };
  const saved = JSON.stringify(initial.state);
  const first = await play(initial.state);
  const snapshots = first.map((state) => JSON.stringify(state));
  expect(JSON.stringify(initial.state)).toBe(saved);
  const replayed = await play(JSON.parse(saved) as State);
  expect(replayed.map((state) => JSON.stringify(state))).toEqual(snapshots);
});

it("says when every copy is in use, and copies again after one is removed", async () => {
  const source = await start();
  try {
    for (let made = 0; made < 100; made += 1)
      expect(await createCopy(source, "goblin")).toEqual({ accepted: true });
    expect(view(source).copiesLeft).toBe(0);
    expect(onTable(source).cardIds).toHaveLength(102);
    expect(await createCopy(source, "goblin")).toMatchObject({
      accepted: false,
      message: "All copies are in use. Remove one to make another.",
    });
    const host = document.createElement("div");
    document.body.append(host);
    const root = createRoot(host);
    const { GameProvider } = createTable<unknown>();
    for (const [locale, message] of [
      ["en", "All copies are in use. Remove one to make another."],
      [
        "ja",
        "コピーはすべて使用中です。新しく作るには、どれかを取り除いてください。",
      ],
    ] as const) {
      await act(async () =>
        root.render(
          <GameProvider source={source}>
            <TableLocaleProvider locale={locale}>
              <TableActionsContext value={{ layout: "toolbar" }}>
                <CardActions cardId="goblin" anchor={host} onClose={() => {}} />
              </TableActionsContext>
            </TableLocaleProvider>
          </GameProvider>,
        ),
      );
      expect(document.body.textContent).toContain(message);
    }
    await removeCopy(source, "free-play-copy-7");
    expect(await createCopy(source, "goblin")).toEqual({ accepted: true });
    expect(onTable(source).cardIds).toContain("free-play-copy-7");
    await act(async () => root.unmount());
    host.remove();
  } finally {
    source.dispose();
  }
}, 60_000);
