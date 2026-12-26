import { localSource, scenarioSource } from "@dreamboard-games/sdk/testing";
import game from "../app/game";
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

export function createDevelopmentSource(query: URLSearchParams) {
  const scenario = query.get("scenario");
  const as = resolveSeat(query.get("as"));
  const at = resolveCheckpoint(query.get("at"));

  if (scenario && scenario !== "clash") {
    throw new Error(`Unknown scenario '${scenario}'.`);
  }

  return scenario
    ? scenarioSource(game, clash, {
        as,
        ...(at ? { at } : {}),
      })
    : localSource(game, { players: 2, seed: 1, as });
}
