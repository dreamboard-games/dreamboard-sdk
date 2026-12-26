# Reference games

[Ludo](ludo/rule.md), [Hearts](hearts/rule.md), and
[Stormtrail](hex-network-trading/rule.md) (`hex-network-trading`) are ordinary
workspace packages. Each owns its manifest, reducer, bot strategies, hosted UI,
local scenario entry, and desktop/touch browser tests. `ui/game.ts` binds the
typed hook; `ui/index.tsx` is hosted, while `ui/dev.tsx` imports executable
local tooling. The root lockfile owns dependencies; `reference-game.json`
records teaching and rights metadata.

| Game                                      | Directory                                      | What it teaches                                                                                                                                                            | Commands                                                                             |
| ----------------------------------------- | ---------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------ |
| [Ludo](ludo/rule.md)                      | `examples/reference-games/ludo`                | 15x15 cross-track topology, `d6` rolls, yard entry on 6, safe squares, non-safe captures, bonus rolls, `planPathBeats`, tactile `Die`, and 4-bot `runBotGame` verification | `pnpm ui dev --game ludo` / `pnpm ui test --game ludo`                               |
| [Hearts](hearts/rule.md)                  | `examples/reference-games/hearts`              | Private hands, simultaneous 3-card passing, contextual card legality, local hand sorting, keyboard shortcuts, and trick-taking bots                                        | `pnpm ui dev --game hearts` / `pnpm ui test --game hearts`                           |
| [Stormtrail](hex-network-trading/rule.md) | `examples/reference-games/hex-network-trading` | Fixed hex vertex/edge topology, seeded `2d6` production, multi-player discard barriers, private steals, depot exchanges, and bilateral trades                              | `pnpm ui dev --game hex-network-trading` / `pnpm ui test --game hex-network-trading` |

Run `pnpm reference [game-id]` to verify isolated game copies against the packed
SDK and table artifacts. `pnpm ui dev --game <id>` opens the local scenario UI;
`pnpm ui test` exercises table stories and all three reference games in
desktop and touch browsers.
