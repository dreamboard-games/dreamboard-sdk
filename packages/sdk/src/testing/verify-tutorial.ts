import type {
  AnyReducerGameDefinition,
  ReducerGameContractLike,
} from "../reducer/model.js";
import {
  defineTutorial,
  resolveTutorialParams,
  type TutorialAction,
} from "../shared/tutorial.js";
import { createLocalProvider } from "./sources/local-source.js";
import { createReducerTestingRuntime } from "./reducer-runtime.js";
import { materializeTutorialInitialization } from "../reducer/manifest/tutorial-initialization.js";

/** Replay the exact authored commands with the ordinary projected client submission path. */
export async function verifyTutorial<
  Contract extends ReducerGameContractLike,
  const Game extends AnyReducerGameDefinition<Contract>,
>(game: Game & { readonly contract: Contract }, input: unknown): Promise<void> {
  const { setup, steps } = defineTutorial(input);
  const initialize = materializeTutorialInitialization(
    game.contract.manifest.normalSetup,
    setup,
  );
  const runtime = createReducerTestingRuntime(game);
  const initial = await runtime.initialize(initialize);
  const source = createLocalProvider(
    game,
    runtime,
    initialize.playerIds,
    { state: initial.state, terminal: initial.terminal ?? null },
    initialize.playerIds[setup.learnerSeat - 1],
  );
  try {
    const players = source.inspect().players;
    async function run(action: TutorialAction, where: string) {
      source.switchSeat(players[action.seat - 1].playerId);
      const params = resolveTutorialParams(
        action,
        source.inspect().frame.availableInteractions,
      );
      const result = await source.submit(action.interactionId, params);
      if (!result.accepted)
        throw new Error(
          `Tutorial ${where}: seat ${action.seat} could not submit ${action.interactionId} (${result.message ?? result.errorCode}).`,
        );
    }
    for (const action of setup.actions ?? []) await run(action, "setup");
    for (const [index, step] of steps.entries()) {
      if (step.kind === "prompt") await run(step.action, `step ${index + 1}`);
      if (step.kind === "scripted")
        for (const action of step.actions)
          await run(action, `step ${index + 1}`);
    }
  } finally {
    source.dispose();
  }
}
