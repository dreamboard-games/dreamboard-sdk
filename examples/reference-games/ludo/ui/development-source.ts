import { localSource, scenarioSource } from "@dreamboard-games/sdk/testing";
import game from "../app/game";
import bundle from "../app/index";
import ludoScenario from "../test/scenarios/ludo.scenario";

export const SCENARIOS = {
  ludo: ludoScenario,
} as const;

export type LudoDevelopmentSource = Awaited<
  ReturnType<typeof createDevelopmentSource>
>;

export async function createDevelopmentSource(query: URLSearchParams) {
  const name = query.get("scenario");
  const scenario = Object.entries(SCENARIOS).find(
    ([key, value]) => key === name || value.id === name,
  )?.[1];
  if (name && !scenario) {
    throw new Error(`Unknown Ludo scenario '${name}'.`);
  }
  const as = query.get("as") ?? "player-1";
  const at = query.get("at");
  const seedParam = query.get("seed");
  const parsedSeed = seedParam !== null ? Number(seedParam) : Number.NaN;
  const seed = Number.isInteger(parsedSeed) && parsedSeed >= 0 ? parsedSeed : 2;
  return scenario
    ? scenarioSource(game, scenario, {
        bundle,
        as,
        ...(at ? { at } : {}),
      })
    : localSource(game, { bundle, players: 4, seed, as });
}

export async function createFreshLiveSource(
  as = "player-1",
  seed = Math.floor(Math.random() * 1_000_000) + 1,
) {
  return localSource(game, { bundle, players: 4, seed, as });
}

/**
 * Execute one tactical bot decision for the currently active non-human seat
 * without switching the local human player's perspective.
 */
export async function runBotStepForActiveSeat(
  source: LudoDevelopmentSource,
  expectedVersion?: number,
  strategyId = "tactical",
): Promise<boolean> {
  const snapshot = source.inspect();
  if (expectedVersion !== undefined && snapshot.version !== expectedVersion) {
    return false;
  }
  const phase = snapshot.frame.flow.currentPhase;
  if (phase === "gameOver" || phase === "setup") return false;
  const activeId = snapshot.frame.flow.activePlayers[0];
  if (!activeId || activeId === snapshot.me) return false;

  const outcome = await source.playBotTurn(strategyId, {
    playerId: activeId,
  });
  return Boolean(outcome?.result.accepted);
}
