import { createScenarioAuthoring } from "@dreamboard-games/sdk/testing";
import game from "../../app/game";

const { defineScenario } = createScenarioAuthoring(game);

export default defineScenario({
  id: "clash.match",
  setup: { players: 2, seed: 1 },
  checkpoints: {
    opening: { segment: "setup", completed: 0 },
    "mid-round": { segment: "given", completed: 1 },
    finished: { segment: "when", completed: 1 },
  },
  given: [
    {
      actor: { seat: 0 },
      interactionId: "playCard",
      params: { cardId: "sun-6" },
    },
    {
      actor: { seat: 1 },
      interactionId: "playCard",
      params: { cardId: "moon-3" },
    },
    {
      actor: { seat: 0 },
      interactionId: "playCard",
      params: { cardId: "sun-5" },
    },
    {
      actor: { seat: 1 },
      interactionId: "playCard",
      params: { cardId: "moon-2" },
    },
    {
      actor: { seat: 0 },
      interactionId: "playCard",
      params: { cardId: "moon-5" },
    },
  ],
  when: [
    {
      actor: { seat: 1 },
      interactionId: "playCard",
      params: { cardId: "sun-1" },
    },
  ],
  then: ({ expect, state, view }) => {
    const domain = state();
    expect(domain.flow.currentPhase).toBe("gameOver");
    expect(domain.publicState.scores).toEqual({
      "player-1": 3,
      "player-2": 0,
    });
    expect(domain.publicState.outcome?.standings).toEqual([
      { playerId: "player-1", rank: 1, result: "win", score: 3 },
      { playerId: "player-2", rank: 2, result: "loss", score: 0 },
    ]);
    expect(view({ seat: 0 }).hand).toHaveLength(0);
    expect(view({ seat: 1 }).hand).toHaveLength(0);
  },
});
