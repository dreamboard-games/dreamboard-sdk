import { expect, it } from "vitest";
import {
  defineTutorial,
  getTutorialStep,
  matchesTutorialAction,
  resolveTutorialParams,
  resolveTutorialTargetIds,
} from "../shared/tutorial.js";
import { defineDevScenarios } from "../reducer.js";
import { providerGame } from "./sources/__fixtures__/game.js";
import { verifyTutorial } from "./verify-tutorial.js";

const add = { seat: 1, interactionId: "add", params: { amount: 2 } };
const lesson = defineTutorial({
  title: "Counting",
  estimatedSeconds: 45,
  chapters: [
    {
      id: "hook",
      title: "Score immediately",
      setup: { players: 2, learnerSeat: 1, seed: 9, actions: [add] },
      steps: [
        {
          kind: "explain",
          vignette: "intro",
          prompts: [
            { text: "Count the tokens.", cue: "count" },
            { text: "Add two more to finish.", cue: "finish" },
          ],
        },
        {
          kind: "prompt",
          message: "Add two.",
          action: add,
          wrongHint: "Choose two.",
        },
        { kind: "scripted", actions: [add] },
      ],
    },
    {
      id: "practice",
      title: "Fresh table",
      setup: { players: 2, learnerSeat: 1, seed: 11 },
      steps: [
        {
          kind: "prompt",
          message: "Add two on a fresh board.",
          action: add,
          wrongHint: "Choose two.",
        },
      ],
    },
  ],
});

it("plays multi-chapter setups, prompts, and scripted moves through the real reducer", async () => {
  await verifyTutorial(providerGame(), lesson);
  await expect(
    verifyTutorial(providerGame(), {
      ...lesson,
      chapters: [
        {
          ...lesson.chapters[0],
          steps: [{ kind: "scripted", actions: [{ ...add, seat: 2 }] }],
        },
      ],
    }),
  ).rejects.toThrow(/chapter "hook", step 1: seat 2 could not submit add/);
});

it("allows later chapters to continue from the previous chapter setup", async () => {
  const continued = defineTutorial({
    title: "Continued",
    chapters: [
      {
        id: "one",
        title: "One",
        setup: { players: 2, learnerSeat: 1, seed: 9 },
        steps: [
          {
            kind: "prompt",
            message: "Add two.",
            action: add,
            wrongHint: "Choose two.",
          },
        ],
      },
      {
        id: "two",
        title: "Two",
        steps: [
          {
            kind: "prompt",
            message: "Add two again.",
            action: add,
            wrongHint: "Choose two.",
          },
        ],
      },
    ],
  });
  await verifyTutorial(providerGame(), continued);
  expect(getTutorialStep(continued, 1, 0)?.chapter.id).toBe("two");
});

it("starts a chapter from a registered dev scenario", async () => {
  const game = providerGame();
  const devScenarios = defineDevScenarios(game, [
    { id: "late", title: "Late game", players: 2, actions: [add] },
    {
      id: "finished",
      title: "Finished",
      players: 2,
      options: { finishImmediately: true },
    },
  ]);
  function startingFrom(scenario: string) {
    return {
      ...lesson,
      chapters: [
        {
          ...lesson.chapters[0],
          setup: { players: 2, learnerSeat: 1, scenario, actions: [add] },
        },
      ],
    };
  }
  await verifyTutorial(game, startingFrom("late"), { devScenarios });
  // A finished position rejects the move, so the chapter really starts there.
  await expect(
    verifyTutorial(game, startingFrom("finished"), { devScenarios }),
  ).rejects.toThrow(/chapter "hook" setup: seat 1 could not submit add/);
  await expect(
    verifyTutorial(game, startingFrom("missing"), { devScenarios }),
  ).rejects.toThrow(/Unknown dev scenario 'missing'/);
  await expect(verifyTutorial(game, startingFrom("late"))).rejects.toThrow(
    /received no devScenarios/,
  );
});

it("rejects a scenario setup that also declares a seed or options", () => {
  const setup = { players: 2, learnerSeat: 1, scenario: "late" };
  for (const extra of [{ seed: 9 }, { options: {} }]) {
    expect(() =>
      defineTutorial({
        ...lesson,
        chapters: [{ ...lesson.chapters[0], setup: { ...setup, ...extra } }],
      }),
    ).toThrow();
  }
});

it("accepts both wrong-action policies on prompts", async () => {
  const prompt = lesson.chapters[0].steps[1];
  for (const policy of [{}, { onWrong: "block" }, { onWrong: "rewind" }]) {
    const step = { ...prompt, ...policy };
    const parsed = defineTutorial({
      ...lesson,
      chapters: [{ ...lesson.chapters[0], steps: [step] }],
    });
    expect(parsed.chapters[0].steps).toEqual([step]);
    await verifyTutorial(providerGame(), parsed);
  }
});

it("validates prompt lines, banners, focusCard, and estimatedSeconds", () => {
  const banner = {
    title: "Round one",
    subtitle: "You lead",
    tone: "win",
    seatId: "p1",
  } as const;
  const explain = {
    kind: "explain" as const,
    focusCard: "card-1",
    prompts: [{ text: "Play this card.", cue: "zoom", banner }],
  };
  const input = {
    ...lesson,
    estimatedSeconds: 30,
    chapters: [{ ...lesson.chapters[0], steps: [explain] }],
  };
  expect(defineTutorial(input)).toEqual(input);
  for (const estimatedSeconds of [-1, 0, 0.5, "30"]) {
    expect(() => defineTutorial({ ...input, estimatedSeconds })).toThrow();
  }
  expect(() =>
    defineTutorial({
      ...lesson,
      chapters: [
        {
          ...lesson.chapters[0],
          steps: [{ kind: "explain", prompts: [] }],
        },
      ],
    }),
  ).toThrow();
});

it("rejects missing first setup, duplicate chapter ids, unreachable seats, and opponent prompts", () => {
  expect(() =>
    defineTutorial({
      title: "Missing setup",
      chapters: [
        {
          id: "c1",
          title: "One",
          steps: [{ kind: "explain", prompts: [{ text: "Hi" }] }],
        },
      ],
    }),
  ).toThrow(/first tutorial chapter must declare a setup/);
  expect(() =>
    defineTutorial({
      ...lesson,
      chapters: [lesson.chapters[0], { ...lesson.chapters[1], id: "hook" }],
    }),
  ).toThrow(/Duplicate tutorial chapter id/);
  expect(() =>
    defineTutorial({
      ...lesson,
      chapters: [
        {
          ...lesson.chapters[0],
          setup: { ...lesson.chapters[0].setup!, learnerSeat: 3 },
        },
      ],
    }),
  ).toThrow(/exceeds/);
  expect(() =>
    defineTutorial({
      ...lesson,
      chapters: [
        {
          ...lesson.chapters[0],
          steps: [
            { ...lesson.chapters[0].steps[1], action: { ...add, seat: 2 } },
          ],
        },
      ],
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

it("binds targets and extracts resolved targetIds for automatic highlighting", () => {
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
  expect(resolveTutorialTargetIds(action, interactions("first-"))).toEqual([
    "first-1",
  ]);
  expect(
    resolveTutorialTargetIds(
      { seat: 1, interactionId: "pick", params: { card: "literal-card" } },
      interactions("first-"),
    ),
  ).toEqual(["literal-card"]);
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
