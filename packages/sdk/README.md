# @dreamboard-games/sdk

[Documentation](https://github.com/dreamboard-games/dreamboard-sdk/blob/main/docs/index.md) · [Table framework](https://github.com/dreamboard-games/dreamboard-sdk/blob/main/packages/table/README.md) · [Standalone starter](https://github.com/dreamboard-games/dreamboard-sdk/blob/main/templates/game/README.md) · [Reference games](https://github.com/dreamboard-games/dreamboard-sdk/blob/main/examples/reference-games/README.md) · [Dreamboard Studio](https://dreamboard.games)

The public TypeScript SDK for authoring, testing, and running deterministic board games and card games. Build standalone mobile-first browser games locally (no account required), run automated Vitest reducer and bot tests, or deploy to [Dreamboard Studio](https://dreamboard.games).

## Install

```sh
pnpm add @dreamboard-games/sdk @dreamboard-games/table zod
```

React applications also install the React peer dependencies:

```sh
pnpm add react@^19 react-dom@^19 @tanstack/react-store@0.11.1
```

Framework-free and server-side consumers can import `@dreamboard-games/sdk`, `@dreamboard-games/sdk/reducer`, and `@dreamboard-games/sdk/testing` without React.

To bootstrap a complete runnable game project (with reducer, mobile-first table UI, bots, and Playwright previews):

```sh
npx giget@3.3.1 gh:dreamboard-games/dreamboard-sdk/templates/game#main my-game
cd my-game
pnpm install
pnpm check
pnpm exec playwright install chromium
pnpm test:browser
pnpm dev
```

## Entry points

| Entry point                     | Purpose                                                                                                                                                                    |
| ------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `@dreamboard-games/sdk`         | Framework-free gameplay instances, sources (`iframeSource`, `hostSource`), optional UI features, and canonical host protocol schemas.                                      |
| `@dreamboard-games/sdk/react`   | Use `createGameHook` to bind `GameProvider`, selectors, `useCardGesture`, and `useDropArea`. The entry point also exports `useMarqueeSelection`.                           |
| `@dreamboard-games/sdk/reducer` | Manifest compilation, deterministic game authoring (`createGame`, `defineTopologyManifest`, `compileManifest`, `defineBots`, `createReducerBundle`), and runner contracts. |
| `@dreamboard-games/sdk/testing` | Browser-safe local execution (`localSource`, `scenarioSource`), replay, inspection, bounded exploration, and automated bot matches (`runBotGame`).                         |

For ready-made mobile-first tabletop UI components and stylesheets, install `@dreamboard-games/table`. The SDK package itself ships no styled components or CSS.

## Author a game

`createGame(model)` binds your compiled manifest, Zod state schemas, per-phase schemas, and error codes once. It returns:

- **Type carriers**: `typeof game.types.State`, `.ErrorCode`, `.PlayerId`, `.Queries`, `.Tx`.
- **Phase & view factories**: `game.phase(name)`, `phase.define`, `phase.interaction`, `phase.inputs.*`, `phase.steps()`, `game.view`.
- **Assembler**: `game.assemble({ initial, initialPhase, phases, view })`.

### 1. Define the model

```ts
// app/game-model.ts
import { z } from "zod";
import { compileManifest, createGame } from "@dreamboard-games/sdk/reducer";
import manifest from "../manifest";

const manifestContract = compileManifest(manifest);
const { ids } = manifestContract;

export const game = createGame({
  manifest: manifestContract,
  state: {
    public: z.object({ currentPlayerId: ids.playerId.nullable() }),
    private: z.object({}),
    hidden: z.object({}),
  },
  phases: {
    setup: z.object({}),
    play: z.object({ leadCardId: ids.cardId.nullable() }),
  },
  errors: { NOT_YOUR_CARD: "Play a card from your own hand." },
});

export type GameState = typeof game.types.State;
```

### 2. Define phases and interactions

Mutation callbacks (`enter`, `reduce`, `resolve`) receive an open transaction `tx`. Call named transaction methods (`tx.moveComponentToZone`, `tx.roll`, `tx.shuffle`, `tx.deal`, `tx.flipCard`, `tx.patchPublicState`, `tx.patchPhaseState`, `tx.emit`, `tx.setActivePlayers`) and finish with a bare `return`, `tx.transition(name)`, `tx.endGame(outcome)`, or `tx.reject(code)`. Use `tx.q` when a query needs to read mutations from earlier in the same callback.

```ts
// app/phases/play.ts
import { game } from "../game-model";

const play = game.phase("play");

const ownCard = play.inputs.card({
  from: ["hand"],
  where: {
    id: "own-card",
    errorCode: "NOT_YOUR_CARD",
    test: ({ q, playerId, targetId }) =>
      q.zone("hand", playerId).includes(targetId),
  },
});

export default play.define({
  kind: "player",
  initialState: () => ({ leadCardId: null }),
  actor: ({ state }) => state.publicState.currentPlayerId,
  interactions: {
    playCard: play.interaction({
      inputs: { cardId: ownCard },
      reduce({ tx, input, q }) {
        tx.moveComponentToZone({
          componentId: input.params.cardId,
          to: { zoneId: "table" },
          playedBy: input.playerId,
        });
        tx.patchPhaseState({ leadCardId: input.params.cardId });
        const next = q.player.nextInOrder(input.playerId);
        if (next) {
          tx.patchPublicState({ currentPlayerId: next });
          tx.setActivePlayers([next]);
        }
        if (tx.q.zone("hand", input.playerId).length === 0) {
          return tx.transition("setup");
        }
      },
    }),
  },
});
```

For dependent multi-step choices where later inputs depend on earlier picks, use `phase.steps()` instead of `inputs`:

```ts
const choose = play.interaction({
  steps: play
    .steps()
    .input(
      "kind",
      play.inputs.form.choice({
        choices: [{ value: "single", label: "Single" }],
        defaultValue: () => undefined,
      }),
    )
    .input("count", ({ selected }) =>
      play.inputs.form.number({
        min: 1,
        max: selected.kind === "single" ? 1 : 3,
        defaultValue: 1,
      }),
    ),
  reduce({ input }) {
    // input.params contains both kind and count.
  },
});
```

### 3. Assemble the game

```ts
// app/game.ts
import { game } from "./game-model";
import play from "./phases/play";
import setup from "./phases/setup";

export default game.assemble({
  initial: {
    public: ({ playerIds }) => ({ currentPlayerId: playerIds[0] ?? null }),
    private: () => ({}),
    hidden: () => ({}),
  },
  initialPhase: "setup",
  phases: { setup, play },
  view: game.view(({ state, playerId, q }) => ({
    me: playerId,
    hand: q.zone("hand", playerId),
    current: state.publicState.currentPlayerId,
  })),
});
```

A missing, extra, or misspelled phase key fails to typecheck at `game.assemble` or `game.phase(name)`. Hosted UIs import `game` only as a type (`import type game from "../app/game"`) so executable reducer code never ships in the hosted client bundle.

## Bots and local testing

The [High Card Clash starter](https://github.com/dreamboard-games/dreamboard-sdk/tree/main/templates/game) exposes each hand card’s rank and suit in its player view. Its bot scores legal plays by rank and breaks ties in favor of Sun.

```ts
import { createReducerBundle, defineBots } from "@dreamboard-games/sdk/reducer";
import game from "./game";

export const botStrategies = defineBots(game, {
  resolve: { card: (view) => view.hand },
  strategies: [
    {
      id: "high-card",
      name: "High Card",
      description:
        "Plays the highest-rank card available, preferring sun on ties.",
      score: {
        "play.playCard": ({ card }) =>
          card.properties.rank * 10 + (card.properties.suit === "sun" ? 1 : 0),
      },
    },
  ],
});

export default createReducerBundle(game, { botStrategies });
```

Play one turn with `localSource` or a complete match with `runBotGame`. Pass `{ playerId }` to `playBotTurn` when acting for another seat without changing the viewer’s perspective, or pass a single strategy ID to `runBotGame` to use the same bot for all seats.

```ts
import assert from "node:assert/strict";
import { localSource, runBotGame } from "@dreamboard-games/sdk/testing";
import game from "../app/game";
import bundle from "../app/index";

const source = await localSource(game, { bundle, players: 2, seed: 7 });
try {
  source.switchSeat("player-1");
  const turn = await source.playBotTurn("high-card");
  assert.equal(turn?.result.accepted, true);
} finally {
  source.dispose();
}

const match = await runBotGame(game, {
  bundle,
  players: 2,
  seed: 11,
  strategies: "high-card",
});
assert.equal(match.completed, true);
assert.equal(match.terminal?.reason.code, "MATCH_COMPLETE");
```

## UI bindings and optional features

- **Ready-made tabletop UI**: Bind `@dreamboard-games/table` with `createTable<typeof game>()` for responsive stages, hands, piles, boards, tokens, dice, and sheets. See [packages/table/README.md](https://github.com/dreamboard-games/dreamboard-sdk/blob/main/packages/table/README.md).
- **Custom React UI**: Use `createGameHook<typeof game>()({ features })` from `@dreamboard-games/sdk/react` with `iframeSource()` in hosted entries or `localSource` / `scenarioSource` in local dev entries.
- **Optional headless features**: Enable `dragFeature`, `handFeature` (local hand sorting), `shortcutsFeature` (keyboard shortcuts), `originsFeature` (card flight origins and shuffle signals), and `cardSelectionFeature` (multi-card groups and marquee selection). See [Optional features](https://github.com/dreamboard-games/dreamboard-sdk/blob/main/docs/api/features.md).

## Further documentation

- [Documentation index](https://github.com/dreamboard-games/dreamboard-sdk/blob/main/docs/index.md)
- [Runtime, manifest, and wire protocol details](https://github.com/dreamboard-games/dreamboard-sdk/blob/main/docs/reference/runtime-and-wire-details.md) (host contracts, `CompactGameplayFrame`, tile/card projection, shortcuts, drag/marquee details, and migration notes)
- [Reference games](https://github.com/dreamboard-games/dreamboard-sdk/blob/main/examples/reference-games/README.md) (Ludo, Hearts, and Stormtrail)
- [Standalone Giget starter](https://github.com/dreamboard-games/dreamboard-sdk/blob/main/templates/game/README.md)

## License

`@dreamboard-games/sdk` is licensed under the **PolyForm Shield License 1.0.0** ([LICENSE.md](https://github.com/dreamboard-games/dreamboard-sdk/blob/main/LICENSE.md)). It is source-available and free to use for building, modifying, and shipping your own board games and card games (commercial or personal), subject to a non-compete clause covering competing game authoring, publishing, hosting, play, or platform products.

### Tactile feedback

Use `game.feedback.play(undefined, "tick")` for input and a presentation
beat's `haptic` for confirmed results. Choose `warning` when the local player
is affected, `success` for a reward, `celebration` for a win, and
`accelerate` or `decelerate` for changes of speed. The table uses `dice`
for first contact. Other supported styles are `light`, `medium`, `heavy`
and `error`. A host can use `createHapticPlayer()` to play these named
patterns at full or subtle strength, and cancel on mute or teardown.
