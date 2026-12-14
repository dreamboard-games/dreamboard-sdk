import { expect, expectTypeOf, test, vi } from "vitest";
import { z } from "zod";
import { tableSource, type TableViewOf } from "../../index.js";
import {
  compileManifest,
  createGame,
  createReducerBundle,
} from "../../reducer.js";
import { assertReducerBundleContract } from "../../shared/worker-contract.js";
import {
  createScenarioAuthoring,
  inspectScenario,
  localSource,
} from "../index.js";
import { providerGame } from "./__fixtures__/game.js";

const model = createGame({
  manifest: compileManifest({
    players: { minPlayers: 2, maxPlayers: 2 },
    cardSets: [],
    zones: [],
  }),
  phases: { play: z.object({}) },
  state: {
    public: z.object({ score: z.number() }),
    private: z.object({ hand: z.string() }),
    hidden: z.object({ deck: z.string() }),
  },
  errors: {},
});
const play = model.phase("play");
const project = vi.fn();
const game = model.assemble({
  initial: {
    public: () => ({ score: 0 }),
    private: ({ playerId }) => ({ hand: "secret-" + playerId }),
    hidden: () => ({ deck: "secret-deck" }),
  },
  phases: {
    play: play.define({
      kind: "player",
      initialState: () => ({}),
      enter({ tx, q }) {
        tx.setActivePlayers([q.player.order()[0]]);
      },
      interactions: {
        score: play.interaction({
          inputs: {},
          reduce({ tx, state }) {
            tx.patchPublicState({ score: state.publicState.score + 1 });
          },
        }),
      },
    }),
  },
  view: ({ state, playerId }) => ({
    hand: state.privateState[playerId].hand,
  }),
  tableView: (context) => {
    project();
    expectTypeOf(context).not.toHaveProperty("playerId");
    expectTypeOf(context).not.toHaveProperty("references");
    return {
      score: context.state.publicState.score,
      count: context.q.player.order().length,
    };
  },
});
const setup = { players: 2, seed: 11 };
const bundle = createReducerBundle(game);

test("the display is opt-in and never falls back to a player's view", async () => {
  const original = providerGame();
  expect(createReducerBundle(original)).not.toHaveProperty("projectTable");
  const source = await localSource(original, setup);
  expect(source.inspectTable()).toBeNull();
  expectTypeOf<TableViewOf<typeof original>>().toBeNever();
  source.dispose();
  expect(() =>
    assertReducerBundleContract({ ...bundle, projectTable: true }, "test"),
  ).toThrow(/projectTable/);
});

test("a display reads committed public fields without a turn, seat or private frame", async () => {
  expectTypeOf<TableViewOf<typeof game>>().toEqualTypeOf<{
    score: number;
    count: number;
  }>();
  project.mockClear();
  const source = await localSource(game, { ...setup, bundle });
  expect(source.inspect().frame.view).toMatchObject({
    hand: "secret-player-1",
  });
  expect(project).not.toHaveBeenCalled();
  const before = source.checkpoint();
  const first = source.inspectTable()!;
  expectTypeOf(first.view.score).toBeNumber();
  expect(first.basis.sessionId).toBeTruthy();
  expect(first).toEqual({
    basis: { sessionId: first.basis.sessionId, version: 1 },
    view: { score: 0, count: 2 },
  });
  source.switchSeat("player-2");
  expect(source.inspect().frame.view).toMatchObject({
    hand: "secret-player-2",
  });
  expect(source.inspectTable()).toEqual(first);
  expect(source.checkpoint()).toEqual(before);
  expect((await source.submit("score", {})).accepted).toBe(false);
  expect(source.inspectTable()).toEqual(first);
  source.switchSeat("player-1");
  await expect(source.submit("score", {})).resolves.toMatchObject({
    accepted: true,
  });
  const next = source.inspectTable()!;
  expect(next).toEqual({
    basis: { ...first.basis, version: 2 },
    view: { score: 1, count: 2 },
  });
  expect(source.inspect().players).toHaveLength(2);
  source.restore(before);
  expect(source.inspectTable()).toEqual({
    basis: { ...first.basis, version: 3 },
    view: first.view,
  });
  source.dispose();
  expect(() => source.inspectTable()).toThrow(/disposed/i);
});

test("late join and reconnect accept a full public frame and never roll back", () => {
  const display = tableSource<typeof game>("demo");
  const frame = {
    basis: { sessionId: "demo", version: 9 },
    view: { score: 3, count: 2 },
  };
  expect(display.store.get()).toBeNull();
  expect(display).not.toHaveProperty("submit");
  expect(display.store).not.toHaveProperty("setState");
  const listener = vi.fn();
  const sub = display.store.subscribe(listener);
  display.receive(frame);
  const first = display.store.get()!;
  expectTypeOf(first.view.score).toBeNumber();
  expect(first).toEqual(frame);
  expect(Object.isFrozen(first.view)).toBe(true);
  display.receive(frame);
  display.receive({ ...frame, basis: { ...frame.basis, version: 8 } });
  expect(display.store.get()).toBe(first);
  expect(listener).toHaveBeenCalledTimes(1);
  expect(() =>
    display.receive({
      ...frame,
      basis: { ...frame.basis, sessionId: "another" },
    }),
  ).toThrow(/session/);
  expect(() =>
    display.receive({ ...frame, availableInteractions: [] }),
  ).toThrow();
  expect(() =>
    display.receive({
      ...frame,
      basis: { ...frame.basis, actionSetVersion: "seat" },
    }),
  ).toThrow();
  expect(() =>
    display.receive({ ...frame, view: { players: new Set() } }),
  ).toThrow();
  display.receive({
    ...frame,
    basis: { ...frame.basis, version: 12 },
    view: { score: 6, count: 2 },
  });
  expect(display.store.get()?.view.score).toBe(6);
  sub.unsubscribe();
});

test("spectator inspection uses the same table projection with no actions", async () => {
  const scenario = createScenarioAuthoring(game).defineScenario({
    id: "table",
    setup,
    given: [],
    when: [],
    then: () => {},
  });
  const { node } = await inspectScenario({
    game,
    scenario,
    identity: {
      id: "table",
      path: "table.scenario.ts",
      sourceDigest: "sha256:fixture",
    },
    perspective: { kind: "spectator" },
  });
  expect(node.view).toEqual({ score: 0, count: 2 });
  expect(node.actions).toEqual([]);
  expect(node.interactions).toEqual([]);
});
