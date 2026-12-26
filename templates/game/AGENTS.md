# Game Authoring Guide

This is a standalone Dreamboard SDK game project. Follow the project layout, verification commands, and mobile tabletop rules below when editing rules or UI.

## Project layout

- `manifest.ts`: Declares player counts, card sets, zones, and component schemas.
- `app/game.ts`: Authoritative game rules, phases, interactions, and per-player view projection.
- `app/index.ts`: Registers bot strategies (`defineBots`) and exports `createReducerBundle`.
- `ui/game.tsx`: Typed `@dreamboard-games/table` binding (`createTable<typeof game>()`), tabletop UI, and `coverage` map.
- `ui/app.tsx`: Root `<GameProvider>` shell and error boundary display.
- `ui/index.tsx`: Hosted iframe entry (`iframeSource()`). Never import executable `app/`, `@dreamboard-games/sdk/reducer`, or `@dreamboard-games/sdk/testing` here (type-only imports only).
- `ui/dev.tsx` & `ui/development-source.ts`: Standalone local development entry supporting `?scenario=clash&at=<checkpoint>&as=<player-1|player-2>`.
- `test/scenarios/`: Deterministic scenario scripts with named checkpoints (`opening`, `mid-round`, `finished`) used by both Vitest and Playwright.
- `test/game.test.ts`: Rule initialization, interaction, scenario replay, full bot match (`runBotGame`), and hosted bundle purity tests.
- `test/browser/preview.spec.ts`: Playwright viewport assertions and screenshot capture across mobile portrait, mobile landscape, and desktop.

## Commands

- `pnpm check`: Runs TypeScript (`tsc --noEmit`) and Vitest rule tests (`test/game.test.ts`).
- `pnpm test:browser`: Boots Vite on port `4185`, runs Playwright assertions at `390×844`, `844×390`, and `1280×800`, and saves screenshots to `test-results/previews/<project>-<checkpoint>.png`.
- `pnpm dev`: Starts the local Vite dev server (supports `/?scenario=clash&at=mid-round&as=player-2`).
- `pnpm build`: Produces the standalone Vite bundle.

## Presentation, drag-and-drop, and bot pacing rules

- **Show what the player chose to do, never what the rules decided.** Bound controls show pending feedback automatically. For a custom destination, bind `createTable<typeof game, Intent>()` once and use its `useActionPreview()` at the board root. Keep scores, captures and dice values in the confirmed view.
- **Pace atomic resolutions and no-move rolls with `usePresentation`:** Whenever an atomic reducer clears played cards/tricks or skips turns on a no-move dice roll, project `lastClash` or `lastMove` in the view and return `land` + `resolve` (or `pass-roll`) beats from `usePresentation`. Drive `view`, `phase`, `activePlayers`, and `isMyTurn` from `usePresentation` so players see opponent cards, dice landings, and round outcomes before the next turn starts.
- **Wire `<DropArea>` onto card play zones:** Wrap every playable table or discard target in `<DropArea binding={{ interaction: "..." }} />` alongside `ActionDock` so players can drag-and-drop directly from `Hand` in addition to tap-to-play.
- **Run local AI bot turns via `source.playBotTurn(strategyId, { playerId })`:** Use `source.playBotTurn(strategyId, { playerId })` for non-human seats in local dev/preview loops. It automatically awaits `usePresentation` settlement and acts for the target seat without switching or flickering the human player's perspective.

## Mobile tabletop & iOS Safari anti-slop rules

- **Viewport fit (`100dvh`, zero scroll):** Keep the entire game inside `TableStage` at `100dvh` (never `100vh`) with `overscroll-behavior: none` on the root document. Verify `documentElement.scrollWidth <= innerWidth` and `documentElement.scrollHeight <= innerHeight` across `390×844`, `844×390`, and `1280×800`.
- **No nested CSS `filter` on cards:** Never stack `filter` on both a card wrapper (`.db-card`, `[data-card]`) and its child image, and avoid `filter: drop-shadow(...)` on card images, because iOS/iPadOS Safari mis-composites nested card filters and detaches hit targets. Use `box-shadow` with `border-radius` instead.
- **Touch targets (`>= 44×44 px`):** Keep primary buttons, header triggers, and interactive hand cards at least `44×44 px`.
- **Persistent `ActionDock`:** Render a persistent `ActionDock` in `TableStage`'s `footer` slot with a disabled placeholder when no action is staged so the hand never jumps during phase or selection changes.
- **Touch & hover hygiene:** Gate hover effects inside `@media (hover: hover) and (pointer: fine)`, use `touch-action: manipulation` on buttons and `touch-action: none` on hand fans, disable card text selection (`user-select: none; -webkit-touch-callout: none`), and respect `@media (prefers-reduced-motion: reduce)`.
- **Optional hosted note:** Putting header controls in `TableStage`'s `top` slot keeps them compatible with hosted shells that reserve top corners.

## Agent iteration loop

1. Edit `manifest.ts`, `app/game.ts`, `ui/game.tsx`, or `ui/style.css`.
2. Run `pnpm check` to verify types, rules, bot matches, and hosted entry purity.
3. Run `pnpm test:browser` to verify zero console/page errors, zero viewport overflow, `>= 44px` touch targets, drag-and-drop and tap card-play interactions, round resolution beats, and fresh screenshots in `test-results/previews/`.
4. Visually inspect the generated PNGs (`test-results/previews/mobile-portrait-*.png`, `mobile-landscape-*.png`, `desktop-*.png`) and fix any crowding, contrast, truncation, or layout issues before finishing.
