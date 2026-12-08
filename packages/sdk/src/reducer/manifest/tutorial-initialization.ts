import type { ReducerManifestContractLike } from "../model.js";
import type { TutorialDefinition } from "../../shared/tutorial.js";
import type { InitializeRequest } from "../../shared/runtime-types.js";
import { RuntimeJsonSchema } from "../../shared/runtime-json.js";

type NormalSetup = ReducerManifestContractLike["normalSetup"];
export function tutorialRoster(
  normalSetup: NormalSetup,
  count: number,
): string[] {
  if (
    !Number.isSafeInteger(count) ||
    count < normalSetup.minPlayers ||
    count > normalSetup.maxPlayers
  )
    throw new Error("Player count is outside manifest limits.");
  return Array.from({ length: count }, (_, seat) => `player-${seat + 1}`);
}

/** A lesson starts with the manifest's declared inventory order; scripted actions and reducer RNG use its seed. */
export function materializeTutorialInitialization(
  normalSetup: NormalSetup,
  setup: Pick<TutorialDefinition["setup"], "players" | "seed" | "options">,
): InitializeRequest {
  const playerIds = tutorialRoster(normalSetup, setup.players);
  return {
    playerIds,
    table: RuntimeJsonSchema.parse(
      normalSetup.createInitialTable({ playerIds }),
    ),
    rngSeed: setup.seed,
    options: setup.options,
  };
}
