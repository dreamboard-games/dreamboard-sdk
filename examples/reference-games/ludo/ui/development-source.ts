import { localSource, scenarioSource } from "@dreamboard-games/sdk/testing";
import game from "../app/game";
import bundle from "../app/index";
import ludoScenario from "../test/scenarios/ludo.scenario";

export const SCENARIOS = {
  ludo: ludoScenario,
} as const;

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
  return scenario
    ? scenarioSource(game, scenario, {
        bundle,
        as,
        ...(at ? { at } : {}),
      })
    : localSource(game, { bundle, players: 4, seed: 2, as });
}
