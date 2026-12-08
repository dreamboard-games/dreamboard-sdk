import type { AnyReducerGameDefinition } from "../reducer/model.js";
import { defineTutorial, type TutorialAction } from "../shared/tutorial.js";
import { localSource } from "./sources/local-source.js";

/** Replay the exact authored commands with the ordinary projected client submission path. */
export async function verifyTutorial(
  game: AnyReducerGameDefinition,
  input: unknown,
): Promise<void> {
  const { setup, steps } = defineTutorial(input);
  const source = await localSource(game, {
    players: setup.players,
    seed: setup.seed,
    options: setup.options,
  });
  try {
    const players = source.inspect().players;
    async function run(action: TutorialAction, where: string) {
      source.switchSeat(players[action.seat - 1]!.playerId);
      const result = await source.submit(action.interactionId, action.params);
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
