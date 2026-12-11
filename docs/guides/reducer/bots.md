# Bot strategies

Register bot strategies with `defineBots(game, { resolve, strategies })` from
`@dreamboard-games/sdk/reducer` and pass the result to
`createReducerBundle(game, { botStrategies })`.

The game rules still own eligibility, validation, and state transitions. Each
strategy scores the legal candidates offered on the bot seat's projected frame,
and the SDK submits the highest-scoring move using ordinary interaction
parameters.

## Supported interaction inputs

Each strategy must provide a handler—or literal `"skip"`—for every reachable
interaction key (`"phase.interaction"`, including simultaneous `"phase.submit"`):

| Input shape                                                         | Resolver in `resolve`                      | Scorer argument                                                                                 | `candidates` hook |
| ------------------------------------------------------------------- | ------------------------------------------ | ----------------------------------------------------------------------------------------------- | ----------------- |
| Zero inputs (`inputs: {}`)                                          | none                                       | `{ view }`                                                                                      | no                |
| Single `card` (`*Id`)                                               | required `card: (view) => readonly Card[]` | `{ [alias]: Card, view }`                                                                       | no                |
| `many(card, { distinct: true })` (`*Ids`, fixed or `min..max`)      | required `card`                            | `{ [alias]: readonly Card[], view }`                                                            | yes               |
| `form.choice`                                                       | none (skips `disabled` choices)            | `{ [key]: Value, view }`                                                                        | no                |
| `form.choiceList`                                                   | none (skips `disabled` choices)            | `{ [key]: readonly Value[], view }`                                                             | yes               |
| `form.number` (`boundedNumber`)                                     | none (enumerates `min..max` by `step`)     | `{ [key]: number, view }`                                                                       | yes (`range`)     |
| `board.vertex` / `board.edge` / `board.space` / `board.playerSpace` | optional `vertex` / `edge` / `space`       | With resolver: alias (`*Id`→`*`, `*Ids`→`*s`, or key). Without: raw client value under `[key]`. | yes when `many`   |
| `tile`                                                              | optional `tile` (`{ ref: SeatTileRef }`)   | With resolver: alias or key with resolved tile. Without: raw `SeatTileRef` under `[key]`.       | yes when `many`   |

Unsupported shapes (multi-input interactions, stepped `steps()` interactions,
non-distinct `many(...)`, `form.resourceMap`, or inputs whose alias collides
with `view`) must be marked `"skip"`.

## Resolvers and privacy

`defineBots` only passes the seat's projected `view` to resolvers and scorers.
Every eligible target returned by a card or optional target resolver must match
exactly once:

- `card`, `vertex`, `edge`, and `board-id` `space` resolvers return objects with
  `{ readonly id: string }`.
- `board.playerSpace` (`board-space`) resolvers return objects with
  `{ readonly boardId: string; readonly spaceId: string }`.
- `tile` resolvers return objects with `{ readonly ref: SeatTileRef }`.

Project only cards, tiles, and metadata visible to that seat into `view` so
bots never see hidden opponent hands or sealed choices.

## Example

```ts
import { createReducerBundle, defineBots } from "@dreamboard-games/sdk/reducer";
import game from "./game";

export const botStrategies = defineBots(game, {
  resolve: { card: (view) => view.visibleCards },
  strategies: [
    {
      id: "steady",
      name: "Steady",
      description: "Plays legal cards and confirms bids cleanly.",
      score: {
        "play.playCard": ({ card, view }) => scoreCard(card, view),
        "play.chooseBid": ({ bid, view }) =>
          -Math.abs(bid - expectedTricks(view)),
        "play.pickBuild": {
          *candidates({ eligible, selection, view }) {
            yield {
              cards: bestSubset(eligible.cards, selection.cards.max, view),
            };
          },
          score: ({ cards, view }) => evaluateBuild(cards, view),
        },
      },
    },
  ],
});

export default createReducerBundle(game, { botStrategies });
```

## Comparing offers and avoiding cancel loops

- All non-skipped interactions offered on the same frame compete on the same
  numeric score scale. Finite negative scores compete normally; ties keep the
  first candidate in projected order.
- If a game models a two-step cancelable flow in reducer state (for example,
  picking a wild card, then naming a suit or clicking "Choose another card"),
  never let a bot score the cancel/back action above committing a choice—an
  unbounded `A → B → A` cycle will loop.
- Verify every strategy with `runBotGame` from `@dreamboard-games/sdk/testing`,
  which plays complete local matches across seeds and automatically reports
  stalls and state cycles.
