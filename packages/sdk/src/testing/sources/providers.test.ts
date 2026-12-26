import { tileSpaceId } from "../../shared/domain/tile-space.js";
import { projectedSpaceRef } from "../../shared/__fixtures__/reference-basis.js";
import { describe, expect, it, vi } from "vitest";
import hearts from "../../../../../examples/reference-games/hearts/app/game.ts";
import heartsBundle from "../../../../../examples/reference-games/hearts/app/index.ts";
import hex from "../../../../../examples/reference-games/hex-network-trading/app/game.ts";
import completeHearts from "../../../../../examples/reference-games/hearts/test/scenarios/complete-game.scenario.ts";
import bandits from "../../../../../examples/reference-games/hex-network-trading/test/scenarios/bandits.scenario.ts";
import { providerGame } from "./__fixtures__/game.js";
import { localSource } from "./local-source.js";
import { scenarioSource } from "./scenario-source.js";
import { fuzz } from "./fuzz.js";
import { createTestSource } from "./test-source.js";
import { RuntimeJsonSchema } from "../../shared/runtime-json.js";
import type { SourceSnapshot } from "../../headless/sources/types.js";

const snapshot: SourceSnapshot = {
  me: "alice",
  players: [{ playerId: "alice", displayName: "Alice" }],
  version: 1,
  frame: {
    players: ["alice"],
    events: [],
    view: { score: 0 },
    flow: {
      currentPhase: "play",

      activePlayers: ["alice"],
      simultaneousPhase: null,
    },
    availableInteractions: [],
    zones: {},
  },
};

describe("controlled test source", () => {
  it("acknowledges the current test snapshot without exposing wire identities", async () => {
    const source = createTestSource(snapshot);
    const pending = source.submit("move", { target: "a" });
    expect(source.submissions[0]).toMatchObject({
      operation: "submit",
      interactionId: "move",
      params: { target: "a" },
    });
    expect(source.submissions[0]).not.toHaveProperty("basis");
    expect(source.submissions[0]).not.toHaveProperty("clientActionId");
    source.submissions[0].resolve({ accepted: true });
    expect(await pending).toEqual({ accepted: true });
    expect(source.store.get().request).toBeNull();
    source.emit({ ...snapshot, version: 2 });
    expect(source.store.get().request).toBeNull();
    const cancel = source.cancel("move");
    source.emit({ ...snapshot, version: 3 });
    expect(source.store.get().request).not.toBeNull();
    source.submissions[1].resolve({ accepted: true });
    await cancel;
    expect(source.store.get().request).toBeNull();
    source.dispose();
  });
  it("rejects unresolved promises and ignores late test emissions after disposal", async () => {
    const source = createTestSource(snapshot);
    const pending = source.submit("move", {});
    source.dispose();
    await expect(pending).rejects.toThrow("disposed");
    const final = source.store.get();
    source.emit({ ...snapshot, version: 2 });
    expect(source.store.get()).toBe(final);
  });
});
describe("production-backed local sources", () => {
  it("releases waiting and future bot turns when presentation detaches", async () => {
    const source = await localSource(hearts, {
      bundle: heartsBundle,
      players: 4,
      seed: 7,
    });
    try {
      const version = source.inspect().version;
      source.reportPresentation?.({ version, busy: true });
      const waiting = source.playBotTurn("penalty-dodger");
      await Promise.resolve();
      expect(source.store.get().request).toBeNull();

      source.reportPresentation?.(null);
      await expect(waiting).resolves.toMatchObject({
        result: { accepted: true },
      });
      expect(source.inspect().version).toBeGreaterThan(version);
      source.switchSeat("player-2");
      await expect(source.playBotTurn("penalty-dodger")).resolves.toMatchObject(
        {
          result: { accepted: true },
        },
      );
    } finally {
      source.dispose();
    }
  });

  it("plays a bot turn for a non-perspective seat while preserving perspective and awaiting presentation", async () => {
    const source = await localSource(hearts, {
      bundle: heartsBundle,
      players: 4,
      seed: 7,
      as: "player-1",
    });
    try {
      const initialVersion = source.inspect().version;
      expect(source.inspect().me).toBe("player-1");

      // Hold presentation busy and verify playBotTurn with explicit playerId waits to settle.
      source.reportPresentation?.({ version: initialVersion, busy: true });
      const waiting = source.playBotTurn("penalty-dodger", {
        playerId: "player-2",
      });
      await Promise.resolve();
      expect(source.inspect().version).toBe(initialVersion);
      expect(source.inspect().me).toBe("player-1");

      source.reportPresentation?.({ version: initialVersion, busy: false });
      const played = await waiting;
      expect(played).toMatchObject({
        decision: { interactionId: "submit" },
        result: { accepted: true },
      });
      expect(source.inspect().me).toBe("player-1");
      expect(source.inspect().version).toBeGreaterThan(initialVersion);

      await expect(
        source.playBotTurn("penalty-dodger", { playerId: "player-99" }),
      ).rejects.toThrow("Unknown local source seat");
    } finally {
      source.dispose();
    }
  });

  it("drops a queued bot turn when the viewer takes over its seat", async () => {
    const source = await localSource(hearts, {
      bundle: heartsBundle,
      players: 4,
      seed: 7,
    });
    try {
      const version = source.inspect().version;
      source.reportPresentation?.({ version, busy: true });
      const waiting = source.playBotTurn("penalty-dodger", {
        playerId: "player-2",
      });
      source.switchSeat("player-2");
      await expect(waiting).resolves.toBeNull();
      expect(source.inspect()).toMatchObject({ me: "player-2", version });
    } finally {
      source.dispose();
    }
  });

  it("rejects a valid checkpoint from a different session roster without changing the source", async () => {
    const source = await localSource(hex, { players: 3, seed: 2 });
    const other = await localSource(hex, { players: 3, seed: 2 });
    const differentRoster = other.checkpoint();
    (
      differentRoster.state.domain.table as { playerOrder: string[] }
    ).playerOrder.reverse();
    const before = source.checkpoint();
    const snapshot = source.inspect();
    expect(() => source.restore(differentRoster)).toThrow("roster");
    expect(source.checkpoint()).toEqual(before);
    expect(source.inspect()).toBe(snapshot);
    source.dispose();
    other.dispose();
  });

  it("preserves terminal initialization in local and scenario JSON restores without reinitializing", async () => {
    const initialize = vi.fn();
    const game = providerGame(initialize);
    const source = await localSource(game, {
      players: 2,
      seed: 1,
      options: { finishImmediately: true },
    });
    const saved: unknown = JSON.parse(JSON.stringify(source.checkpoint()));
    const terminal = source.checkpoint().terminal;
    expect(terminal?.reason.code).toBe("complete");
    expect(initialize).toHaveBeenCalledTimes(1);
    source.restore(saved);
    source.restore(saved);
    expect(initialize).toHaveBeenCalledTimes(1);
    expect(source.checkpoint().terminal).toEqual(terminal);
    source.dispose();
    const scenario = await scenarioSource(game, {
      id: "terminal",
      setup: { players: 2, seed: 1, options: { finishImmediately: true } },
      given: [],
      when: [],
      then() {},
    });
    expect(initialize).toHaveBeenCalledTimes(2);
    expect(scenario.checkpoint().terminal).toEqual(terminal);
    scenario.restore(JSON.parse(JSON.stringify(scenario.checkpoint())));
    expect(initialize).toHaveBeenCalledTimes(2);
    scenario.dispose();
  });

  // Full-game exploration dispatches every bounded candidate before replaying
  // all commands, so this integration proof needs more time on hosted runners.
  it("deterministically fuzzes a full Hearts game with a bounded solver budget", async () => {
    const result = await fuzz(hearts, {
      seed: 1,
      steps: 200,
      maxEvaluations: 5000,
    });
    expect(result.error).toBeUndefined();
    expect(result.checkpoint.terminal).not.toBeNull();
    expect(result.commands).toHaveLength(56);
    const replay = await localSource(hearts, { players: 4, seed: 1 });
    for (const command of result.commands)
      expect((await replay.apply(command)).accepted).toBe(true);
    expect(replay.checkpoint()).toEqual(result.checkpoint);
    replay.dispose();
  }, 60_000);

  it("plays complete Hearts through typed actor commands while retaining selected view", async () => {
    const source = await localSource(hearts, {
      players: 4,
      seed: 1,
      as: "player-1",
    });
    for (const command of [...completeHearts.given, ...completeHearts.when])
      expect(await source.apply(command)).toEqual({ accepted: true });
    expect(source.inspect().me).toBe("player-1");
    expect(source.inspect().frame.flow.currentPhase).toBe("gameOver");
    expect(source.checkpoint().terminal?.standings[0].playerId).toBe(
      "player-4",
    );
    const terminal = source.checkpoint().terminal;
    const ended: unknown = JSON.parse(JSON.stringify(source.checkpoint()));
    const oldVersion = source.inspect().version;
    source.restore(ended);
    expect(source.inspect().version).toBeGreaterThan(oldVersion);
    expect(source.checkpoint().terminal).toEqual(terminal);
    expect(await source.submit("playCard", { cardId: "clubs-2" })).toEqual({
      accepted: false,
      errorCode: "game-ended",
    });
    source.dispose();
  });
  it("publishes pending causation and preserves it when revisiting a committed seat", async () => {
    const source = await scenarioSource(hex, bandits, {
      at: "ready-to-move",
      as: "player-1",
    });
    const pending = source.submit("moveBandits", {
      hexId: projectedSpaceRef(source.inspect(), "frontier", "northForest"),
    });
    const clientActionId = source.store.get().request!.clientActionId;
    expect(clientActionId).toBeTruthy();
    await expect(pending).resolves.toEqual({ accepted: true });
    const committed = source.inspect();
    expect(committed.causedBy).toBe(clientActionId);
    source.switchSeat("player-2");
    expect(source.inspect().causedBy).toBeUndefined();
    source.switchSeat("player-1");
    expect(source.inspect()).toEqual(committed);
    source.restore(source.checkpoint());
    expect(source.inspect().version).toBeGreaterThan(committed.version);
    expect(source.inspect().causedBy).toBeUndefined();
    source.dispose();
  });
  it("switches selected-seat privacy and invalidates in-flight intent without replay", async () => {
    const source = await localSource(hearts, { players: 4, seed: 1 });
    const first = source.inspect();
    const pending = source.submit(
      "submit",
      RuntimeJsonSchema.parse(completeHearts.given[0].params),
    );
    source.switchSeat("player-2");
    await expect(pending).rejects.toThrow("disposed");
    expect(source.inspect().me).toBe("player-2");
    expect(source.inspect().frame.view).not.toEqual(first.frame.view);
    expect(source.checkpoint().state.runtime.simultaneous.current).toEqual(
      null,
    );
    source.switchSeat("player-1");
    expect(source.inspect().frame.view).toEqual(first.frame.view);
    source.dispose();
  });
  it("restores a Hex committed prefix from JSON without replay, retains rejected final choice, and cancels authoritatively", async () => {
    const source = await scenarioSource(hex, bandits, {
      at: "ready-to-move",
      as: "player-1",
    });
    const untouched = source.checkpoint();
    expect(
      await source.submit("moveBandits", {
        hexId: tileSpaceId("northForest", "cell"),
      }),
    ).toMatchObject({ accepted: false });
    expect(source.checkpoint()).toEqual(untouched);
    expect(
      await source.submit("moveBandits", {
        hexId: projectedSpaceRef(source.inspect(), "frontier", "northForest"),
      }),
    ).toEqual({ accepted: true });
    const saved: unknown = JSON.parse(JSON.stringify(source.checkpoint()));
    const oldVersion = source.inspect().version;
    const step = source
      .inspect()
      .frame.availableInteractions.find(
        (item) => item.interactionId === "moveBandits",
      )!.step;
    expect(step?.selected).toEqual({
      hexId: projectedSpaceRef(source.inspect(), "frontier", "northForest"),
    });
    expect(
      (await source.submit("moveBandits", { targetPlayerId: "player-1" }))
        .accepted,
    ).toBe(false);
    expect(source.checkpoint()).toEqual(saved);
    expect(await source.cancel("moveBandits")).toEqual({ accepted: true });
    source.restore(saved);
    expect(source.inspect().version).toBeGreaterThan(oldVersion);
    expect(source.checkpoint()).toEqual(saved);
    expect(
      source
        .inspect()
        .frame.availableInteractions.find(
          (item) => item.interactionId === "moveBandits",
        )!.step?.selected,
    ).toEqual({
      hexId: projectedSpaceRef(source.inspect(), "frontier", "northForest"),
    });
    expect(await source.cancel("moveBandits")).toEqual({ accepted: true });
    expect(
      await source.submit("moveBandits", {
        hexId: projectedSpaceRef(source.inspect(), "frontier", "southWestClay"),
      }),
    ).toEqual({ accepted: true });
    expect(
      await source.submit("moveBandits", { targetPlayerId: null }),
    ).toEqual({ accepted: true });
    expect(source.inspect().frame.flow.currentPhase).toBe("main");
    source.dispose();
  });
  it("exploration uses bounded authoritative probes without changing pending state or RNG", async () => {
    const source = await scenarioSource(hex, bandits, {
      at: "ready-to-move",
      as: "player-1",
    });
    await source.submit("moveBandits", {
      hexId: projectedSpaceRef(source.inspect(), "frontier", "northForest"),
    });
    const before = source.checkpoint();
    const commands = await source.explore({ maxEvaluations: 100 });
    expect(commands.length).toBeGreaterThan(0);
    expect(source.checkpoint()).toEqual(before);
    for (const command of commands)
      expect(Object.keys(command.params)).toEqual(["targetPlayerId"]);
    expect(await source.apply(commands[0])).toEqual({ accepted: true });
    source.dispose();
  });
});

it("rejects malformed checkpoint JSON without changing state or source version", async () => {
  const source = await localSource(hearts, { players: 4, seed: 1 });
  const before = source.checkpoint();
  const frame = source.inspect();
  for (const value of [null, [], { state: {}, terminal: null }]) {
    expect(() => source.restore(value)).toThrow();
    expect(source.checkpoint()).toEqual(before);
    expect(source.inspect()).toBe(frame);
  }
  source.dispose();
});
