import { expect, it } from "vitest";
import { defineTutorial, matchesTutorialAction } from "../shared/tutorial.js";
import { providerGame } from "./sources/__fixtures__/game.js";
import { verifyTutorial } from "./verify-tutorial.js";

const add = { seat: 1, interactionId: "add", params: { amount: 2 } };
const lesson = defineTutorial({
  title: "Counting",
  setup: { players: 2, learnerSeat: 1, seed: 9, actions: [add] },
  steps: [
    { kind: "explain", message: "Count the tokens." },
    {
      kind: "prompt",
      message: "Add two.",
      action: add,
      wrongHint: "Choose two.",
    },
    { kind: "scripted", actions: [add] },
  ],
});

it("plays setup, accepted prompts and scripted moves through the real reducer", async () => {
  await verifyTutorial(providerGame(), lesson);
  await expect(
    verifyTutorial(providerGame(), {
      ...lesson,
      steps: [{ kind: "scripted", actions: [{ ...add, seat: 2 }] }],
    }),
  ).rejects.toThrow(/step 1: seat 2 could not submit add/);
});

it("rejects unreachable seats and a prompt addressed to an opponent", () => {
  expect(() =>
    defineTutorial({ ...lesson, setup: { ...lesson.setup, learnerSeat: 3 } }),
  ).toThrow(/exceeds/);
  expect(() =>
    defineTutorial({
      ...lesson,
      steps: [{ ...lesson.steps[1], action: { ...add, seat: 2 } }],
    }),
  ).toThrow(/belong to the learner/);
});

it("compares the submitted interaction and complete JSON input independent of object order", () => {
  const action = { ...add, params: { value: [2, 1], extra: true } };
  expect(
    matchesTutorialAction(action, "add", { extra: true, value: [2, 1] }),
  ).toBe(true);
  expect(
    matchesTutorialAction(action, "add", { extra: true, value: [1, 2] }),
  ).toBe(false);
  expect(matchesTutorialAction(action, "remove", action.params)).toBe(false);
});
