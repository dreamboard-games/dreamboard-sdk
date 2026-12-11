import { describe, expect, test } from "vitest";
import { z } from "zod";
import {
  compileManifest,
  createGame,
  createReducerBundle,
  defineBots,
} from "../../reducer";
import { runBotGame } from "./run-bot-game";

const manifest = compileManifest({
  players: { minPlayers: 2, maxPlayers: 2 },
  cardSets: [],
  zones: [],
});

const authoring = createGame({
  manifest,
  state: {
    public: z.object({
      turnIndex: z.number().int(),
      scores: z.record(z.string(), z.number().int()),
      pendingConfirm: z.boolean(),
    }),
    private: z.object({}),
    hidden: z.object({}),
  },
  phases: { play: z.object({}) },
  errors: {},
});

const play = authoring.phase("play");

const miniGame = authoring.assemble({
  initial: {
    public: () => ({ turnIndex: 0, scores: {}, pendingConfirm: false }),
    private: () => ({}),
    hidden: () => ({}),
  },
  initialPhase: "play",
  view: authoring.view(({ state, playerId }) => ({
    me: playerId,
    pendingConfirm: state.publicState.pendingConfirm,
    myScore: state.publicState.scores[playerId] ?? 0,
  })),
  phases: {
    play: play.define({
      kind: "player",
      initialState: () => ({}),
      actor: ({ state, q }) => {
        const order = q.player.order();
        return order[state.publicState.turnIndex % order.length];
      },
      enter({ tx, q }) {
        tx.setActivePlayers([q.player.order()[0]]);
      },
      interactions: {
        choose: play.interaction({
          inputs: {
            action: play.inputs.form.choice({
              choices: ({ state }) =>
                state.publicState.pendingConfirm
                  ? [
                      { value: "commit", label: "Commit" },
                      { value: "back", label: "Back" },
                    ]
                  : [
                      { value: "stage", label: "Stage" },
                      { value: "score", label: "Score +1" },
                      { value: "roll", label: "Roll" },
                    ],
              defaultValue: ({ choices }) => choices[0]?.value,
            }),
          },
          reduce({ state, tx, q, input, random }) {
            const { action } = input.params;
            if (action === "roll") {
              random.integer({ minInclusive: 1, maxInclusive: 6 });
              return;
            }
            if (action === "stage") {
              tx.patchPublicState({ pendingConfirm: true });
              return;
            }
            if (action === "back") {
              tx.patchPublicState({ pendingConfirm: false });
              return;
            }
            const nextScores = {
              ...state.publicState.scores,
              [input.playerId]:
                (state.publicState.scores[input.playerId] ?? 0) + 1,
            };
            const nextTurn = state.publicState.turnIndex + 1;
            tx.patchPublicState({
              scores: nextScores,
              turnIndex: nextTurn,
              pendingConfirm: false,
            });
            if (nextScores[input.playerId] >= 2) {
              const order = q.player.order();
              return tx.endGame({
                reason: { code: "completed", message: "Reached target" },
                standings: order.map((id) => ({
                  playerId: id,
                  rank: id === input.playerId ? 1 : 2,
                  result: id === input.playerId ? "win" : "loss",
                  score: nextScores[id] ?? 0,
                })),
              });
            }
            const order = q.player.order();
            tx.setActivePlayers([order[nextTurn % order.length]]);
          },
        }),
      },
    }),
  },
});

const bundle = createReducerBundle(miniGame, {
  botStrategies: defineBots(miniGame, {
    strategies: [
      {
        id: "scorer",
        name: "Scorer",
        description: "Scores directly until the match ends.",
        score: {
          "play.choose": ({ action }) => (action === "score" ? 10 : 1),
        },
      },
      {
        id: "looper",
        name: "Looper",
        description: "Bounces between stage and back forever.",
        score: {
          "play.choose": ({ action }) =>
            action === "stage" || action === "back" ? 10 : 1,
        },
      },
      {
        id: "staller",
        name: "Staller",
        description: "Skips every turn.",
        score: {
          "play.choose": "skip",
        },
      },
      {
        id: "roller",
        name: "Roller",
        description: "Advances the RNG each turn.",
        score: { "play.choose": ({ action }) => (action === "roll" ? 10 : 1) },
      },
    ],
  }),
});

describe("runBotGame", () => {
  test("plays a match to completion and reports steps and standings", async () => {
    const trace: string[] = [];
    const result = await runBotGame(miniGame, {
      bundle,
      strategies: ["scorer", "scorer"],
      seed: 7,
      onStep: ({ playerId, decision }) =>
        trace.push(`${playerId}:${decision.interactionId}`),
    });
    expect(result.error).toBeUndefined();
    expect(result.completed).toBe(true);
    expect(result.stalled).toBe(false);
    expect(result.looped).toBe(false);
    expect(result.steps).toBe(3);
    expect(result.terminal?.reason.code).toBe("completed");
    expect(trace).toEqual([
      "player-1:choose",
      "player-2:choose",
      "player-1:choose",
    ]);
  });

  test("detects cancel-stage state cycles", async () => {
    const result = await runBotGame(miniGame, {
      bundle,
      strategies: "looper",
      seed: 1,
    });
    expect(result.completed).toBe(false);
    expect(result.looped).toBe(true);
    expect(result.stalled).toBe(false);
    expect(result.steps).toBe(2);
  });

  test("detects stalled seats when a bot skips all offers", async () => {
    const result = await runBotGame(miniGame, {
      bundle,
      strategies: { "player-1": "staller", "player-2": "scorer" },
      seed: 1,
    });
    expect(result.completed).toBe(false);
    expect(result.stalled).toBe(true);
    expect(result.looped).toBe(false);
    expect(result.steps).toBe(0);
  });

  test("distinguishes otherwise identical states after random draws", async () => {
    const result = await runBotGame(miniGame, {
      bundle,
      strategies: "roller",
      seed: 1,
      maxSteps: 2,
    });
    expect(result.error).toBeUndefined();
    expect(result.steps).toBe(2);
    expect(result.looped).toBe(false);
    expect(result.checkpoint.state.runtime.rng.cursor).toBe(2);
  });

  test.each([true, false])(
    "resolves a simultaneous phase that allows resubmission (detectCycles: %s)",
    async (detectCycles) => {
      const voteAuthoring = createGame({
        manifest,
        state: {
          public: z.object({}),
          private: z.object({}),
          hidden: z.object({}),
        },
        phases: { vote: z.object({}) },
        errors: {},
      });
      const voteGame = voteAuthoring.assemble({
        initial: {
          public: () => ({}),
          private: () => ({}),
          hidden: () => ({}),
        },
        initialPhase: "vote",
        view: voteAuthoring.view(() => ({})),
        phases: {
          vote: voteAuthoring.phase("vote").define({
            kind: "simultaneousPlayer",
            initialState: () => ({}),
            actors: ({ q }) => q.player.order(),
            canResubmit: true,
            submit: { inputs: {} },
            resolve({ q, tx }) {
              tx.endGame({
                reason: { code: "completed", message: "Everyone voted" },
                standings: q.player.order().map((playerId) => ({
                  playerId,
                  rank: 1,
                  result: "draw",
                })),
              });
            },
          }),
        },
      });
      const voteBundle = createReducerBundle(voteGame, {
        botStrategies: defineBots(voteGame, {
          strategies: [
            {
              id: "voter",
              name: "Voter",
              description: "Cast a vote.",
              score: { "vote.submit": () => 1 },
            },
          ],
        }),
      });
      const seats: string[] = [];
      const result = await runBotGame(voteGame, {
        bundle: voteBundle,
        strategies: "voter",
        seed: 1,
        maxSteps: 4,
        detectCycles,
        onStep: ({ playerId }) => seats.push(playerId),
      });
      expect(result.error).toBeUndefined();
      expect(result.completed).toBe(true);
      expect(result.looped).toBe(false);
      expect(seats).toEqual(["player-1", "player-2"]);
    },
  );
});
