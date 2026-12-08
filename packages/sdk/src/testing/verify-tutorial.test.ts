import { expect, it } from "vitest";
import {
  defineTutorial,
  matchesTutorialAction,
  resolveTutorialParams,
} from "../shared/tutorial.js";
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

it("accepts existing prompts and both wrong-action policies", async () => {
  const prompt = lesson.steps[1];
  for (const policy of [{}, { onWrong: "block" }, { onWrong: "rewind" }]) {
    const step = { ...prompt, ...policy };
    const parsed = defineTutorial({ ...lesson, steps: [step] });
    expect(parsed.steps).toEqual([step]);
    await verifyTutorial(providerGame(), parsed);
  }
});

it("validates an optional lesson duration and an explain-step presentation banner", () => {
  const banner = {
    title: "Round one",
    subtitle: "You lead",
    tone: "win",
    seatId: "p1",
  };
  const explain = { ...lesson.steps[0], banner };
  const input = { ...lesson, estimatedSeconds: 30, steps: [explain] };
  expect(defineTutorial(input)).toEqual(input);
  for (const estimatedSeconds of [-1, 0, 0.5, "30"]) {
    expect(() => defineTutorial({ ...input, estimatedSeconds })).toThrow();
  }
  for (const step of [
    { ...explain, banner: { ...banner, tone: "other" } },
    { ...explain, banner: { ...banner, title: " " } },
    { ...lesson.steps[1], banner },
  ]) {
    expect(() => defineTutorial({ ...lesson, steps: [step] })).toThrow();
  }
});

it("rejects unknown policies and policies outside a learner prompt", () => {
  for (const step of [
    { ...lesson.steps[1], onWrong: "skip" },
    { ...lesson.steps[0], onWrong: "rewind" },
    { ...lesson.steps[2], onWrong: "block" },
  ]) {
    expect(() => defineTutorial({ ...lesson, steps: [step] })).toThrow();
  }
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
    matchesTutorialAction(action, "add", { extra: true, value: [2, 1] }, []),
  ).toBe(true);
  expect(
    matchesTutorialAction(action, "add", { extra: true, value: [1, 2] }, []),
  ).toBe(false);
  expect(matchesTutorialAction(action, "remove", action.params, [])).toBe(
    false,
  );
});

it("binds targets to the current seat projection for scripted and learner moves", () => {
  const action = {
    seat: 1,
    interactionId: "pick",
    params: {},
    targetIndices: { card: 1 },
  };
  function interactions(prefix: string) {
    return [
      {
        kind: "action",
        phaseName: "play",
        interactionKey: "play.pick",
        interactionId: "pick",
        label: "Pick",
        commit: { mode: "manual" },
        inputs: [
          {
            key: "card",
            kind: "card",
            domain: {
              type: "cardTarget",
              projection: "resolved",
              targetKind: "card",
              zoneIds: ["deck"],
              eligibleTargets: [prefix + "0", prefix + "1"],
            },
          },
        ],
        availability: { status: "available" },
      },
    ] as const;
  }
  expect(resolveTutorialParams(action, interactions("first-"))).toEqual({
    card: "first-1",
  });
  expect(
    matchesTutorialAction(
      action,
      "pick",
      { card: "first-1" },
      interactions("other-"),
    ),
  ).toBe(false);
  expect(
    matchesTutorialAction(
      action,
      "pick",
      { card: "other-1" },
      interactions("other-"),
    ),
  ).toBe(true);
  expect(() =>
    resolveTutorialParams(
      { ...action, targetIndices: { card: 2 } },
      interactions("current-"),
    ),
  ).toThrow(/unavailable/);
});
