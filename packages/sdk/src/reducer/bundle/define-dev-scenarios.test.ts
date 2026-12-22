import { describe, expect, test } from "vitest";
import { z } from "zod";
import {
  compileManifest,
  createGame,
  createReducerBundle,
  defineDevScenarios,
} from "../../reducer.js";
import {
  devScenarioSource,
  localSource,
  verifyDevScenarios,
} from "../../testing.js";

function createDiceTestGame() {
  const manifest = compileManifest({
    players: { minPlayers: 2, maxPlayers: 4 },
    cardSets: [],
    zones: [],
    dieTypes: [{ id: "d6", name: "D6", sides: 6 }],
    dieSeeds: [
      {
        id: "die_a",
        name: "Die A",
        typeId: "d6",
        scope: "shared",
        count: 1,
        home: { type: "detached" },
      },
      {
        id: "die_b",
        name: "Die B",
        typeId: "d6",
        scope: "shared",
        count: 1,
        home: { type: "detached" },
      },
    ],
  });

  const authoring = createGame({
    manifest,
    state: {
      public: z.object({
        glory: z.record(z.string(), z.number().int()),
        lastRoll: z.array(z.number().int()),
        trialActive: z.boolean(),
      }),
      private: z.object({ secretBonus: z.number().int() }),
      hidden: z.object({}),
    },
    phases: {
      roll: z.object({}),
      trial: z.object({}),
    },
  });

  const roll = authoring.phase("roll");
  const trial = authoring.phase("trial");

  return authoring.assemble({
    initial: {
      public: ({ playerIds }) => ({
        glory: Object.fromEntries(playerIds.map((id) => [id, 0])),
        lastRoll: [],
        trialActive: false,
      }),
      private: () => ({ secretBonus: 0 }),
      hidden: () => ({}),
    },
    phases: {
      roll: roll.define({
        kind: "player",
        interactions: {
          rollDice: roll.interaction({
            inputs: {},
            reduce({ tx }) {
              const a = tx.roll("die_a");
              const b = tx.roll("die_b");
              tx.patchPublicState({
                lastRoll: [a, b],
                trialActive: a === 6 && b === 6,
              });
              if (a === 6 && b === 6) {
                tx.transition("trial");
              }
            },
          }),
        },
      }),
      trial: trial.define({
        kind: "player",
        interactions: {
          resolveTrial: trial.interaction({
            inputs: {},
            reduce({ tx, input }) {
              const current = tx.state.publicState.glory[input.playerId] ?? 0;
              tx.patchPublicState({
                glory: {
                  ...tx.state.publicState.glory,
                  [input.playerId]: current + 3,
                },
                trialActive: false,
              });
              tx.transition("roll");
            },
          }),
        },
      }),
    },
    view({ state, playerId }) {
      return {
        glory: state.publicState.glory,
        lastRoll: state.publicState.lastRoll,
        trialActive: state.publicState.trialActive,
        mySecretBonus: state.privateState[playerId]?.secretBonus ?? 0,
      };
    },
  });
}

describe("defineDevScenarios & rngQueue", () => {
  test("jumps into a patched state with a queued [6, 6] roll and triggers the edge case", async () => {
    const game = createDiceTestGame();
    const devScenarios = defineDevScenarios(game, [
      {
        id: "double-sixes",
        title: "Double Sixes Trial",
        description: "P1 starts with 5 Glory and rolls [6, 6].",
        players: 2,
        seed: 7,
        seat: 1,
        patchState: ({ publicState }, { playerIds }) => {
          publicState.glory[playerIds[0]] = 5;
          publicState.glory[playerIds[1]] = 8;
        },
        rngQueue: [6, 6],
      },
    ]);

    const bundle = createReducerBundle(game, { devScenarios });
    expect(bundle.devScenarios).toEqual([
      {
        id: "double-sixes",
        title: "Double Sixes Trial",
        description: "P1 starts with 5 Glory and rolls [6, 6].",
        players: 2,
        seed: 7,
        seat: 1,
      },
    ]);

    await verifyDevScenarios(game, devScenarios);

    const src = await devScenarioSource(game, devScenarios, "double-sixes");
    const before = src.inspect().frame.view as {
      glory: Record<string, number>;
      lastRoll: number[];
      trialActive: boolean;
    };
    expect(before.glory).toEqual({ "player-1": 5, "player-2": 8 });
    expect(src.inspect().frame.flow.currentPhase).toBe("roll");

    const rolled = await src.submit("rollDice", {});
    expect(rolled.accepted).toBe(true);
    const after = src.inspect().frame.view as {
      glory: Record<string, number>;
      lastRoll: number[];
      trialActive: boolean;
    };
    expect(after.lastRoll).toEqual([6, 6]);
    expect(after.trialActive).toBe(true);
    expect(src.inspect().frame.flow.currentPhase).toBe("trial");

    // Resolve trial and verify subsequent roll falls back to PRNG cleanly
    expect((await src.submit("resolveTrial", {})).accepted).toBe(true);
    const resolved = src.inspect().frame.view as {
      glory: Record<string, number>;
    };
    expect(resolved.glory["player-1"]).toBe(8);
    expect((await src.submit("rollDice", {})).accepted).toBe(true);
  });

  test("localSource supports rngQueue option and mid-game setRngQueue", async () => {
    const game = createDiceTestGame();
    const src = await localSource(game, {
      players: 2,
      seed: 1,
      rngQueue: [2, 3],
    });
    expect((await src.submit("rollDice", {})).accepted).toBe(true);
    expect(
      (src.inspect().frame.view as { lastRoll: number[] }).lastRoll,
    ).toEqual([2, 3]);

    src.setRngQueue([6, 6]);
    expect((await src.submit("rollDice", {})).accepted).toBe(true);
    expect(
      (src.inspect().frame.view as { lastRoll: number[] }).lastRoll,
    ).toEqual([6, 6]);
    expect(src.inspect().frame.flow.currentPhase).toBe("trial");
  });

  test("rejects duplicate ids and out-of-range player counts", () => {
    const game = createDiceTestGame();
    expect(() =>
      defineDevScenarios(game, [
        { id: "dup", title: "A", players: 2 },
        { id: "dup", title: "B", players: 2 },
      ]),
    ).toThrow(/Duplicate dev scenario id/);

    expect(() =>
      defineDevScenarios(game, [{ id: "bad", title: "Too many", players: 9 }]),
    ).toThrow(/outside manifest limits/i);
  });

  test("applies object patchState.privateState cleanly", async () => {
    const game = createDiceTestGame();
    const devScenarios = defineDevScenarios(game, [
      {
        id: "private-patch",
        title: "Private State Patch",
        players: 2,
        patchState: {
          privateState: {
            "player-1": { secretBonus: 7 },
          },
        },
      },
    ]);

    await verifyDevScenarios(game, devScenarios);
    const src = await devScenarioSource(game, devScenarios, "private-patch");
    expect(
      (src.inspect().frame.view as { mySecretBonus: number }).mySecretBonus,
    ).toBe(7);
  });
});
