import { expect, test } from "vitest";
import { compileManifest } from "@dreamboard-games/sdk/reducer";
import { createGameInstance, RuntimeJsonSchema } from "@dreamboard-games/sdk";
import {
  assertScenario,
  replayScenario,
  runBotGame,
} from "@dreamboard-games/sdk/testing";
import manifest from "../manifest";
import game from "../app/game";
import bundle from "../app/index";
import clash from "./scenarios/clash";
import {
  createDevelopmentSource,
  runBotStepForActiveSeat,
} from "../ui/development-source";

test("initializes a 2-player High Card Clash match with 3-card hands", async () => {
  const table = compileManifest(manifest).createInitialTable({
    playerIds: ["player-1", "player-2"],
  });
  expect(table.playerOrder).toEqual(["player-1", "player-2"]);

  const initialized = await bundle.initialize({
    table: RuntimeJsonSchema.parse(table),
    playerIds: ["player-1", "player-2"],
    rngSeed: 1,
  });

  expect(initialized.state.domain.flow.currentPhase).toBe("play");
  expect(initialized.state.domain.flow.activePlayers).toEqual(["player-1"]);
  expect(initialized.state.domain.publicState).toMatchObject({
    round: 1,
    scores: { "player-1": 0, "player-2": 0 },
    tablePlays: [],
    lastClash: null,
    outcome: null,
  });
});

test("submits playCard moves through the local source and resolves a clash", async () => {
  const source = await createDevelopmentSource(new URLSearchParams());
  const instance = createGameInstance<typeof game>()({ source });
  try {
    expect(instance.view?.phase).toBe("play");
    expect(instance.view?.hand).toHaveLength(3);

    const firstCard = instance.view?.hand[0];
    expect(firstCard).toBeDefined();
    expect(
      await instance.interactions
        .get("play.playCard")
        .submit({ cardId: firstCard!.id }),
    ).toMatchObject({ accepted: true });

    expect(instance.view?.hand).toHaveLength(2);
    expect(instance.view?.table).toHaveLength(1);
    expect(instance.view?.activePlayerId).toBe("player-2");

    source.switchSeat("player-2");
    const secondCard = instance.view?.hand[0];
    expect(secondCard).toBeDefined();
    expect(
      await instance.interactions
        .get("play.playCard")
        .submit({ cardId: secondCard!.id }),
    ).toMatchObject({ accepted: true });

    expect(instance.view?.round).toBe(2);
    expect(instance.view?.table).toHaveLength(0);
    expect(instance.view?.lastClash?.round).toBe(1);
    expect(instance.view?.discardCount).toBe(2);
  } finally {
    instance.dispose();
  }
});

test("restores the authored mid-round checkpoint and replays the full clash scenario", async () => {
  const source = await createDevelopmentSource(
    new URLSearchParams("scenario=clash&at=mid-round&as=player-2"),
  );
  const instance = createGameInstance<typeof game>()({ source });
  try {
    expect(instance.view).toMatchObject({
      playerId: "player-2",
      phase: "play",
      round: 1,
      activePlayerId: "player-2",
    });
    expect(instance.view?.table).toHaveLength(1);
    expect(instance.view?.hand).toHaveLength(3);
  } finally {
    instance.dispose();
  }

  const replay = await replayScenario({ game, scenario: clash });
  await assertScenario({ replay, assertion: clash.then });
});

test("plays a complete 3-round bot match with runBotGame", async () => {
  const result = await runBotGame(game, {
    bundle,
    strategies: ["high-card", "high-card"],
    seed: 7,
  });

  expect(result.error).toBeUndefined();
  expect(result.completed).toBe(true);
  expect(result.stalled).toBe(false);
  expect(result.looped).toBe(false);
  expect(result.steps).toBe(6);
  expect(result.terminal?.reason.code).toBe("MATCH_COMPLETE");
  expect(result.terminal?.standings).toHaveLength(2);
  const totalPoints =
    result.terminal?.standings.reduce(
      (sum, standing) => sum + (standing.score ?? 0),
      0,
    ) ?? 0;
  expect(totalPoints).toBe(3);
});

test("runBotStepForActiveSeat answers for player-2 without switching human perspective", async () => {
  const source = await createDevelopmentSource(new URLSearchParams());
  const instance = createGameInstance<typeof game>()({ source });
  try {
    const firstCard = instance.view?.hand[0];
    expect(firstCard).toBeDefined();
    expect(
      await instance.interactions
        .get("play.playCard")
        .submit({ cardId: firstCard!.id }),
    ).toMatchObject({ accepted: true });

    expect(instance.view?.activePlayerId).toBe("player-2");
    expect(instance.view?.playerId).toBe("player-1");

    const versionBeforeBot = source.inspect().version;
    source.reportPresentation?.({ version: versionBeforeBot, busy: true });
    const pendingBot = runBotStepForActiveSeat(source, versionBeforeBot);
    await Promise.resolve();
    expect(source.inspect().version).toBe(versionBeforeBot);

    source.reportPresentation?.({ version: versionBeforeBot, busy: false });
    expect(await pendingBot).toBe(true);

    expect(instance.view?.playerId).toBe("player-1");
    expect(instance.view?.round).toBe(2);
    expect(instance.view?.lastClash?.round).toBe(1);
    expect(await runBotStepForActiveSeat(source, versionBeforeBot)).toBe(false);
  } finally {
    instance.dispose();
  }
});

test("the hosted entry excludes executable game and testing code", async () => {
  const { build } = await import("esbuild");
  const result = await build({
    entryPoints: [new URL("../ui/index.tsx", import.meta.url).pathname],
    bundle: true,
    platform: "browser",
    format: "esm",
    write: false,
    metafile: true,
    // This proof inspects executable imports; Vite and compiler tests compile CSS.
    loader: { ".css": "empty" },
  });
  const inputs = Object.keys(result.metafile.inputs);
  expect(inputs.some((path) => /(?:^|\/)app\//.test(path))).toBe(false);
  expect(
    inputs.some((path) =>
      /sdk\/(src|dist)\/(reducer|testing)(?:[./]|$)/.test(path),
    ),
  ).toBe(false);
});
