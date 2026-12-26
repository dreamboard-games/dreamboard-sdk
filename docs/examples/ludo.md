# Ludo

```sh
pnpm ui dev --game ludo
pnpm ui test --game ludo
pnpm reference ludo
```

Open the local URL to play Red against three bots. Select **vs 3 Bots** to
switch to **Hot-seat**, or open `/?bots=0` to start in that mode. After Red's
opening roll passes the turn, choose **Play as Blue** to continue the same match.

Scenario links disable bots. To try a capture, append
`?scenario=ludo&at=capture-ready&as=player-1` to the URL. Add
`&devtools=1` to show seat selection and JSON save and restore controls.

Read the [rules](../../examples/reference-games/ludo/rule.md),
[board topology](../../examples/reference-games/ludo/app/board-topology.ts),
[game definition](../../examples/reference-games/ludo/app/game.ts),
[bot strategies](../../examples/reference-games/ludo/app/bot-strategies.ts),
[board renderer](../../examples/reference-games/ludo/ui/LudoBoard.tsx),
[typed hook](../../examples/reference-games/ludo/ui/game.ts), and
[local developer entry](../../examples/reference-games/ludo/ui/dev.tsx).
The hosted entry imports game types only; local dev imports executable scenarios.
Named checkpoints (`opening`, `capture-ready`, `mid-game`, `finished`), seat
switching, and JSON save/restore use canonical sources. Desktop and touch
browser tests verify board rendering, capture target clarity, tactile dice
rolls, and zero overflow across desktop, portrait phone, and landscape phone
viewports.

Ludo demonstrates a classic 15x15 cross-track race-and-capture board game:
four home yards, a 52-space circular outer track with 8 safe squares, private
colored home columns, and central finish zones. The reducer owns seeded `d6`
rolls, yard entry on 6, exact finish rolls, non-safe captures returning opponent
tokens to open yard slots, bonus turns, and triple-six turn forfeiture. A
tactical bot strategy is verified with full four-bot matches via `runBotGame`.
The UI uses `@dreamboard-games/table` (`TableStage`, `BoardToken`,
`spreadTokens`, `planPathBeats`, tactile `Die`, `BoardCallout`, and
`MoveHistory`) and pairs each seat color with a distinct geometric emblem for
color-blind accessibility.
