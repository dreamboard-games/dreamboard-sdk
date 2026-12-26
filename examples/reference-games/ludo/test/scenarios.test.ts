import assert from "node:assert/strict";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { build } from "esbuild";
import { asPlayerId, perPlayerInstanceId } from "@dreamboard-games/sdk/reducer";
import {
  assertScenario,
  probeScenarioCommand,
  replayScenario,
  runBotGame,
} from "@dreamboard-games/sdk/testing";
import game from "../app/game.ts";
import bundle from "../app/index.ts";
import {
  FINISH_PROGRESS,
  SAFE_TRACK_INDICES,
  isSafeSpace,
  progressForSpace,
  trackSpaceId,
  yardSpaceId,
} from "../app/board-topology.ts";
import {
  computeLegalMovesFromTokens,
  type TokenSnapshot,
} from "../app/rules.ts";
import {
  createDevelopmentSource,
  runBotStepForActiveSeat,
} from "../ui/development-source.ts";
import ludoScenario, { move, roll } from "./scenarios/ludo.scenario.ts";

test("canonical full-match scenario replays deterministically to four-token victory", async () => {
  const [first, second] = await Promise.all([
    replayScenario({ game, scenario: ludoScenario }),
    replayScenario({ game, scenario: ludoScenario }),
  ]);
  await assertScenario({ replay: first, assertion: ludoScenario.then });
  assert.equal(first.checkpointDigest, second.checkpointDigest);
  assert.deepEqual(first.state().publicState.outcome?.standings, [
    { playerId: asPlayerId("player-1"), rank: 1, result: "win", score: 4 },
    { playerId: asPlayerId("player-4"), rank: 2, result: "loss", score: 3 },
    { playerId: asPlayerId("player-2"), rank: 3, result: "loss", score: 2 },
    { playerId: asPlayerId("player-3"), rank: 4, result: "loss", score: 2 },
  ]);
});

test("setup places all 16 tokens in their yard slots and activates seat 0 in rolling", async () => {
  const opening = await replayScenario({
    game,
    scenario: ludoScenario,
    at: ludoScenario.checkpoints.opening,
  });
  const state = opening.state();
  assert.equal(state.flow.currentPhase, "rolling");
  assert.deepEqual(state.flow.activePlayers, [asPlayerId("player-1")]);

  const view = opening.view({ seat: 0 });
  assert.equal(view.tokens.length, 16);
  for (let seat = 0; seat < 4; seat += 1) {
    const owned = view.tokens.filter((token) => token.seat === seat);
    assert.equal(owned.length, 4);
    assert.deepEqual(
      owned.map((token) => token.spaceId),
      [0, 1, 2, 3].map((slot) => yardSpaceId(seat as 0 | 1 | 2 | 3, slot)),
    );
    assert.equal(
      owned.every((token) => token.progress === -1),
      true,
    );
  }
});

test("rolling a 6 allows entering from the yard onto the start square and grants a bonus roll", async () => {
  const rolledSix = await replayScenario({
    game,
    scenario: ludoScenario,
    at: ludoScenario.checkpoints["rolled-six"],
  });
  const beforeView = rolledSix.view({ seat: 0 });
  assert.equal(rolledSix.state().flow.currentPhase, "moving");
  assert.equal(beforeView.currentRoll, 6);
  assert.equal(beforeView.legalMoves.length, 4);
  assert.equal(
    beforeView.legalMoves.every(
      (candidate) => candidate.entersBoard && candidate.toSpace === "track-0",
    ),
    true,
  );

  // Move token-1 onto Red's start square (track-0)
  const afterEnter = await replayScenario({
    game,
    scenario: ludoScenario,
    at: { segment: "given", completed: 10 },
  });
  const afterView = afterEnter.view({ seat: 0 });
  const token1 = afterView.tokens.find(
    (token) => token.id === perPlayerInstanceId("piece", "token-1", "player-1"),
  );
  assert.equal(token1?.spaceId, "track-0");
  assert.equal(afterEnter.state().flow.currentPhase, "rolling");
  // Bonus roll keeps player-1 active
  assert.equal(afterView.activePlayerId, "player-1");
  assert.equal(afterView.lastMove?.bonusTurn, true);
  assert.deepEqual(afterView.lastMove?.path, ["track-0"]);
});

test("triple six forfeits the turn immediately with no move and resets consecutiveSixes", async () => {
  const afterTripleSix = await replayScenario({
    game,
    scenario: ludoScenario,
    at: ludoScenario.checkpoints["triple-six"],
  });
  const state = afterTripleSix.state();
  assert.equal(state.flow.currentPhase, "rolling");
  assert.equal(state.publicState.consecutiveSixes, 0);
  assert.equal(state.publicState.currentRoll, null);
  assert.equal(state.publicState.lastMove?.kind, "tripleSix");
  assert.equal(state.publicState.lastMove?.actorId, "player-4");
  assert.equal(state.publicState.lastMove?.roll, 6);
  // Turn passed clockwise from player-4 to player-1
  assert.deepEqual(state.flow.activePlayers, [asPlayerId("player-1")]);
});

test("capturing an opponent on a non-safe square sends them back to their yard and grants a bonus roll", async () => {
  const beforeCapture = await replayScenario({
    game,
    scenario: ludoScenario,
    at: ludoScenario.checkpoints["capture-ready"],
  });
  const beforeView = beforeCapture.view({ seat: 0 });
  assert.equal(beforeCapture.state().flow.currentPhase, "moving");
  const captureMove = beforeView.legalMoves.find((m) => m.captureCount > 0);
  assert.ok(captureMove, "expected a legal capture move at capture-ready");

  const afterCapture = await replayScenario({
    game,
    scenario: ludoScenario,
    at: { segment: "given", completed: 64 },
  });
  const afterView = afterCapture.view({ seat: 0 });
  assert.equal(afterView.lastMove?.kind, "move");
  assert.ok(afterView.lastMove?.captured, "expected captured token record");
  assert.equal(afterView.lastMove.bonusTurn, true);
  assert.equal(afterView.activePlayerId, "player-1");

  const victim = afterView.tokens.find(
    (token) => token.id === afterView.lastMove?.captured?.tokenId,
  );
  assert.ok(victim);
  assert.equal(victim.progress, -1);
  assert.equal(victim.spaceId.startsWith("yard-"), true);
});

test("safe squares allow tokens of different players to stack without capture", async () => {
  const redToken = perPlayerInstanceId("piece", "token-1", "player-1");
  const blueToken = perPlayerInstanceId("piece", "token-1", "player-2");

  const tokens: TokenSnapshot[] = [
    {
      id: redToken,
      ownerId: asPlayerId("player-1"),
      seat: 0,
      tokenNumber: 1,
      spaceId: trackSpaceId(4),
      progress: progressForSpace(0, trackSpaceId(4)),
    },
    {
      id: blueToken,
      ownerId: asPlayerId("player-2"),
      seat: 1,
      tokenNumber: 1,
      spaceId: trackSpaceId(8),
      progress: progressForSpace(1, trackSpaceId(8)),
    },
  ];

  assert.equal(SAFE_TRACK_INDICES.length, 8);
  assert.equal(isSafeSpace("track-8"), true);

  const moves = computeLegalMovesFromTokens(tokens, asPlayerId("player-1"), 4);
  const redMove = moves.find((candidate) => candidate.tokenId === redToken);
  assert.ok(redMove);
  assert.equal(redMove.toSpace, "track-8");
  assert.equal(redMove.landsOnSafe, true);
  assert.equal(redMove.captures.length, 0);
});

test("exact roll is required to enter finish and overshooting is illegal", async () => {
  const redToken = perPlayerInstanceId("piece", "token-1", "player-1");
  const tokens: TokenSnapshot[] = [
    {
      id: redToken,
      ownerId: asPlayerId("player-1"),
      seat: 0,
      tokenNumber: 1,
      spaceId: "home-0-3",
      progress: progressForSpace(0, "home-0-3"),
    },
  ];

  // Roll of 3 overshoots -> no legal move for redToken
  const overshootMoves = computeLegalMovesFromTokens(
    tokens,
    asPlayerId("player-1"),
    3,
  );
  assert.equal(
    overshootMoves.some((candidate) => candidate.tokenId === redToken),
    false,
  );

  // Roll of 2 enters finish-0 exactly
  const exactMoves = computeLegalMovesFromTokens(
    tokens,
    asPlayerId("player-1"),
    2,
  );
  const finishMove = exactMoves.find(
    (candidate) => candidate.tokenId === redToken,
  );
  assert.ok(finishMove);
  assert.equal(finishMove.toSpace, "finish-0");
  assert.equal(finishMove.toProgress, FINISH_PROGRESS);
  assert.equal(finishMove.reachesHome, true);
  assert.deepEqual(finishMove.path, ["home-0-4", "finish-0"]);
});

test("illegal token submissions are rejected without mutating state", async () => {
  const rolledSix = await replayScenario({
    game,
    scenario: ludoScenario,
    at: ludoScenario.checkpoints["rolled-six"],
  });
  const beforeDigest = rolledSix.checkpointDigest;
  // Wrong player tries to move
  const wrongPlayer = await probeScenarioCommand({
    replay: rolledSix,
    command: move(1, 1),
  });
  assert.equal(wrongPlayer.kind, "rejected");

  // Active player tries to roll while in moving phase
  const wrongPhase = await probeScenarioCommand({
    replay: rolledSix,
    command: roll(0),
  });
  assert.equal(wrongPhase.kind, "rejected");
  assert.equal(rolledSix.checkpointDigest, beforeDigest);
});

test("four tactical bots complete a full Ludo match via runBotGame", async () => {
  const result = await runBotGame(game, {
    bundle,
    strategies: "tactical",
    seed: 1,
    players: 4,
    maxSteps: 1200,
  });
  assert.equal(result.error, undefined);
  assert.equal(result.stalled, false);
  assert.equal(result.looped, false);
  assert.equal(result.completed, true);
  assert.equal(result.terminal?.reason.code, "ALL_TOKENS_HOME");
  assert.equal(result.terminal?.standings.length, 4);
  assert.equal(result.terminal?.standings[0]?.rank, 1);
  assert.equal(result.terminal?.standings[0]?.score, 4);
});

test("development source resolves checkpoints, runs bot turns via playBotTurn, and defaults to live 4-player match", async () => {
  const live = await createDevelopmentSource(new URLSearchParams());
  try {
    assert.equal(live.inspect().players.length, 4);
    assert.equal(live.inspect().me, "player-1");
    assert.equal(live.inspect().frame.flow.currentPhase, "rolling");

    // Human seat is active: runBotStepForActiveSeat must not act for player-1.
    assert.equal(await runBotStepForActiveSeat(live), false);

    // Advance past Red's opening pass roll so Blue becomes active, then let Blue bot step.
    live.setRngQueue([3, 4]);
    const redRoll = await live.apply(roll(0));
    assert.equal(redRoll.accepted, true);
    assert.deepEqual(live.inspect().frame.flow.activePlayers, ["player-2"]);

    const versionBeforeBot = live.inspect().version;
    assert.equal(await runBotStepForActiveSeat(live, versionBeforeBot), true);
    assert.equal(live.inspect().me, "player-1");
    assert.equal(live.inspect().version, versionBeforeBot + 1);
    assert.deepEqual(live.inspect().frame.flow.activePlayers, ["player-3"]);
  } finally {
    live.dispose();
  }

  const finished = await createDevelopmentSource(
    new URLSearchParams("scenario=ludo&at=finished&as=player-2"),
  );
  try {
    assert.equal(finished.inspect().me, "player-2");
    assert.equal(finished.inspect().frame.flow.currentPhase, "gameOver");
  } finally {
    finished.dispose();
  }
});

test("hosted Ludo UI bundles without executable reducer or testing code", async () => {
  const result = await build({
    entryPoints: [fileURLToPath(new URL("../ui/index.tsx", import.meta.url))],
    bundle: true,
    write: false,
    metafile: true,
    platform: "browser",
    format: "esm",
    packages: "bundle",
    external: ["*.css"],
  });
  const files = Object.keys(result.metafile.inputs);
  assert.equal(
    files.some((path) => /ludo\/(app|test)\//.test(path)),
    false,
  );
  assert.equal(
    files.some((path) =>
      /\/(?:testing|reducer)(?:\/|\.[cm]?js$)|node:/.test(path),
    ),
    false,
  );
  assert.equal(
    files.some((path) => /ui\/game\.ts$/.test(path)),
    true,
  );
});
