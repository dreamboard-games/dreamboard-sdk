import {
  localSource,
  scenarioSource,
  type LocalSource,
} from "@dreamboard-games/sdk/testing";
import game from "../app/game";
import bundle from "../app/index";
import clash from "../test/scenarios/clash";

type SeatId = "player-1" | "player-2";

function resolveSeat(raw: string | null): SeatId {
  if (!raw || raw === "player-1") return "player-1";
  if (raw === "player-2") return "player-2";
  throw new Error(`Unknown seat '${raw}'. Expected 'player-1' or 'player-2'.`);
}

function resolveCheckpoint(raw: string | null): string | undefined {
  if (!raw) return undefined;
  return raw === "midRound" ? "mid-round" : raw;
}

function resolveSeed(raw: string | null, override?: number): number {
  if (override !== undefined) return override;
  if (!raw) return 1;
  const parsed = Number.parseInt(raw, 10);
  if (!Number.isSafeInteger(parsed)) {
    throw new Error(`Invalid seed '${raw}'. Expected an integer.`);
  }
  return parsed;
}

export function createDevelopmentSource(
  query: URLSearchParams,
  options?: { seed?: number },
): Promise<LocalSource<typeof game>> {
  const scenario = query.get("scenario");
  const as = resolveSeat(query.get("as"));
  const at = resolveCheckpoint(query.get("at"));
  const seed = resolveSeed(query.get("seed"), options?.seed);

  if (scenario && scenario !== "clash") {
    throw new Error(`Unknown scenario '${scenario}'.`);
  }

  return scenario
    ? scenarioSource(game, clash, {
        bundle,
        as,
        ...(at ? { at } : {}),
      })
    : localSource(game, { bundle, players: 2, seed, as });
}

export async function runBotStepForActiveSeat(
  source: LocalSource<typeof game>,
  expectedVersion: number,
  strategyId = "high-card",
): Promise<boolean> {
  const snapshot = source.inspect();
  if (snapshot.version !== expectedVersion) return false;
  if (snapshot.frame.flow.currentPhase === "gameOver") return false;

  const activeSeat = snapshot.frame.flow.activePlayers[0];
  if (!activeSeat || activeSeat === snapshot.me) return false;

  const played = await source.playBotTurn(strategyId, {
    playerId: activeSeat,
  });
  return Boolean(played?.result.accepted);
}
