import type {
  AnyReducerGameDefinition,
  ReducerGameContractLike,
} from "../reducer/model.js";
import {
  defineTutorial,
  resolveTutorialParams,
  type TutorialAction,
  type TutorialSetup,
} from "../shared/tutorial.js";
import type { LocalSource } from "./sources/types.js";
import { createLocalProvider } from "./sources/local-source.js";
import { createReducerTestingRuntime } from "./reducer-runtime.js";
import { materializeTutorialInitialization } from "../reducer/manifest/tutorial-initialization.js";

/** Replay every chapter's setup, prompts, and scripted moves through the real reducer. */
export async function verifyTutorial<
  Contract extends ReducerGameContractLike,
  const Game extends AnyReducerGameDefinition<Contract>,
>(game: Game & { readonly contract: Contract }, input: unknown): Promise<void> {
  const { chapters } = defineTutorial(input);
  let source: LocalSource<Game> | undefined;

  async function run(
    active: LocalSource<Game>,
    action: TutorialAction,
    where: string,
  ) {
    const players = active.inspect().players;
    active.switchSeat(players[action.seat - 1].playerId);
    const params = resolveTutorialParams(
      action,
      active.inspect().frame.availableInteractions,
    );
    const result = await active.submit(action.interactionId, params);
    if (!result.accepted) {
      throw new Error(
        `Tutorial ${where}: seat ${action.seat} could not submit ${action.interactionId} (${result.message ?? result.errorCode}).`,
      );
    }
  }

  async function startChapter(setup: TutorialSetup, chapterLabel: string) {
    source?.dispose();
    const initialize = materializeTutorialInitialization(
      game.contract.manifest.normalSetup,
      setup,
    );
    const runtime = createReducerTestingRuntime(game);
    const initial = await runtime.initialize(initialize);
    const next = createLocalProvider<Contract, Game>(
      game,
      runtime,
      initialize.playerIds,
      { state: initial.state, terminal: initial.terminal ?? null },
      initialize.playerIds[setup.learnerSeat - 1],
    );
    source = next;
    for (const action of setup.actions ?? []) {
      await run(next, action, `${chapterLabel} setup`);
    }
    return next;
  }

  try {
    for (const chapter of chapters) {
      const chapterLabel = `chapter "${chapter.id}"`;
      if (chapter.setup) {
        await startChapter(chapter.setup, chapterLabel);
      }
      if (!source) {
        throw new Error(`Tutorial ${chapterLabel} has no active setup.`);
      }
      for (const [index, step] of chapter.steps.entries()) {
        const where = `${chapterLabel}, step ${index + 1}`;
        if (step.kind === "prompt") {
          await run(source, step.action, where);
        } else if (step.kind === "scripted") {
          for (const action of step.actions) {
            await run(source, action, where);
          }
        }
      }
    }
  } finally {
    source?.dispose();
  }
}
