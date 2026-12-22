import { createReducerBundle } from "../reducer/bundle/create-reducer-bundle.js";
import type { DefinedDevScenarios } from "../reducer/bundle/define-dev-scenarios.js";
import type {
  AnyReducerGameDefinition,
  ReducerGameContractLike,
} from "../reducer/model.js";
import type { ReducerBundleContract } from "../shared/worker-contract.js";
import { createReducerTestingRuntime } from "./reducer-runtime.js";
import { createLocalProvider } from "./sources/local-source.js";
import type { LocalSource } from "./sources/types.js";

/** Start a LocalSource directly at a registered dev scenario (with its state and RNG queue). */
export async function devScenarioSource<
  Contract extends ReducerGameContractLike,
  const Game extends AnyReducerGameDefinition<Contract>,
>(
  game: Game & { readonly contract: Contract },
  devScenarios: DefinedDevScenarios<Game>,
  scenarioId: string,
  options: { bundle?: ReducerBundleContract; as?: string } = {},
): Promise<LocalSource<Game>> {
  const bundle = createReducerBundle(game, { devScenarios });
  if (!bundle.setupDevScenario) {
    throw new Error("No dev scenarios were registered.");
  }
  const setup = await bundle.setupDevScenario({ scenarioId });
  const runtime = createReducerTestingRuntime(game, {}, options.bundle);
  const defaultSeat = setup.playerIds[setup.seat - 1] ?? setup.playerIds[0];
  return createLocalProvider(
    game,
    runtime,
    setup.playerIds,
    { state: setup.state, terminal: setup.terminal ?? null },
    options.as ?? defaultSeat,
  );
}

/** Verify every registered dev scenario initializes, replays, validates, and projects cleanly. */
export async function verifyDevScenarios<
  Contract extends ReducerGameContractLike,
  const Game extends AnyReducerGameDefinition<Contract>,
>(
  game: Game & { readonly contract: Contract },
  devScenarios: DefinedDevScenarios<Game>,
): Promise<void> {
  const bundle = createReducerBundle(game, { devScenarios });
  const scenarios = bundle.devScenarios ?? [];
  if (!bundle.setupDevScenario) return;
  for (const scenario of scenarios) {
    const setup = await bundle.setupDevScenario({ scenarioId: scenario.id });
    bundle.project({
      state: setup.state,
      playerIds: [...setup.playerIds],
      referenceBasis: {
        sessionId: `verify-dev-scenario:${scenario.id}`,
        version: 1,
      },
    });
  }
}
