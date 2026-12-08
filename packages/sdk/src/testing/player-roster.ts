import type { AnyReducerGameDefinition } from "../reducer/model.js";

import { tutorialRoster } from "../reducer/manifest/tutorial-initialization.js";

/** Local testing convenience creates the explicit roster used by the session. */
export function resolvePlayerRoster(
  game: Pick<AnyReducerGameDefinition, "contract">,
  count: number,
): string[] {
  return tutorialRoster(game.contract.manifest.normalSetup, count);
}
