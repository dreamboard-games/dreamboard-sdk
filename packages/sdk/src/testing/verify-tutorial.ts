import { createReducerBundle } from "../reducer/bundle/create-reducer-bundle.js";
import type { DefinedDevScenarios } from "../reducer/bundle/define-dev-scenarios.js";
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
import { createLocalProvider } from "./sources/local-source.js";
import { createReducerTestingRuntime } from "./reducer-runtime.js";
import { materializeTutorialInitialization } from "../reducer/manifest/tutorial-initialization.js";

/**
 * Replay every chapter's setup, prompts, and scripted moves through the real reducer.
 * Pass `devScenarios` when a chapter starts from `setup.scenario`.
 */
export async function verifyTutorial<
  Contract extends ReducerGameContractLike,
  const Game extends AnyReducerGameDefinition<Contract>,
>(
  game: Game & { readonly contract: Contract },
  input: unknown,
  options: { devScenarios?: DefinedDevScenarios<Game> } = {},
): Promise<void> {
  const { chapters } = defineTutorial(input);
  const bundle = createReducerBundle(game, options);
  const runtime = createReducerTestingRuntime(game, {}, bundle);
  let source: ReturnType<typeof createLocalProvider> | undefined;

  async function run(
    active: ReturnType<typeof createLocalProvider>,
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

  async function openPosition(setup: TutorialSetup, chapterLabel: string) {
    if (setup.scenario === undefined) {
      const initialize = materializeTutorialInitialization(
        game.contract.manifest.normalSetup,
        setup,
      );
      const { state, terminal } = await runtime.initialize(initialize);
      return { playerIds: initialize.playerIds, state, terminal };
    }
    if (!bundle.setupDevScenario) {
      throw new Error(
        `Tutorial ${chapterLabel} starts from scenario "${setup.scenario}", but verifyTutorial received no devScenarios.`,
      );
    }
    const position = await bundle.setupDevScenario({
      scenarioId: setup.scenario,
    });
    if (position.playerIds.length !== setup.players) {
      throw new Error(
        `Tutorial ${chapterLabel} declares ${setup.players} players, but scenario "${setup.scenario}" has ${position.playerIds.length}.`,
      );
    }
    return position;
  }

  async function startChapter(setup: TutorialSetup, chapterLabel: string) {
    source?.dispose();
    const { playerIds, state, terminal } = await openPosition(
      setup,
      chapterLabel,
    );
    const next = createLocalProvider(
      game,
      runtime,
      playerIds,
      { state, terminal: terminal ?? null },
      playerIds[setup.learnerSeat - 1],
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
