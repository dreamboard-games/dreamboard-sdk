---
name: dreamboard-sdk
description: Build and polish standalone browser board games and card games locally using @dreamboard-games/sdk and @dreamboard-games/table. Use when scaffolding a new game, authoring deterministic TypeScript reducers and bots, styling mobile-first tabletop UIs, fixing iOS Safari card/viewport bugs, or running Playwright visual preview loops. Requires no Dreamboard Studio account or MCP server.
---

Build deterministic, mobile-first browser board games and card games locally with `@dreamboard-games/sdk` and `@dreamboard-games/table`. Everything runs in your local workspace with no Dreamboard Studio account or MCP connection required.

## Quick bootstrap

Scaffold a standalone starter project directly from the template:

```sh
npx giget@3.3.1 gh:dreamboard-games/dreamboard-sdk/templates/game#main my-game
cd my-game
pnpm install
pnpm check
pnpm exec playwright install chromium
pnpm test:browser
pnpm dev
```

- Runs 100% locally (TypeScript, Vitest, Vite, Playwright).
- The SDK and table packages are source-available under the PolyForm Shield 1.0.0 license (`LICENSE.md`).
- Reference docs and example games (`hearts`, `hex-network-trading`) live at `https://github.com/dreamboard-games/dreamboard-sdk/tree/main/docs`.

## Architecture separation

Keep game rules, bot logic, and React UI strictly separated so state bugs and UI coupling do not pile up into spaghetti.

| File                       | Responsibility                                                                                                                                                            | Key APIs                                                             |
| -------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------- |
| `manifest.ts`              | Static game topology and Zod schemas for cards, zones, boards (named spaces, square grids, hex maps), pieces, dice, and resources.                                        | `defineTopologyManifest` from `@dreamboard-games/sdk/reducer`        |
| `app/game.ts`              | Deterministic reducer: typed `public` / `private` / `hidden` state, phases, `inputs`, dependent `steps()`, atomic `tx.*` mutations, and seat-specific `view` projections. | `createGame`, `compileManifest` from `@dreamboard-games/sdk/reducer` |
| `app/index.ts`             | Headless reducer bundle and optional bot strategies verified by full-match simulations.                                                                                   | `createReducerBundle`, `defineBots`, `runBotGame`                    |
| `ui/game.tsx`              | Typed React table binding and components. Import `game` as `type` only so production UI stays decoupled from executable reducer and test code.                            | `createTable<typeof game>()` from `@dreamboard-games/table`          |
| `ui/development-source.ts` | Local play and deterministic scenario deep-linking (`?scenario=<id>&at=<checkpoint>&as=<seat>`).                                                                          | `localSource`, `scenarioSource` from `@dreamboard-games/sdk/testing` |

### Reducer rules

- Keep independent interaction parameters in `inputs: { ... }`. Use `phase.steps().input(key, collector).input(key, ({ selected }) => collector)` whenever later choices depend on earlier ones.
- Mutate state only through `tx.*` (`tx.patchPublicState`, `tx.moveComponentToZone`, `tx.moveComponentToSpace`, `tx.setActivePlayers`, `tx.transition`, `tx.endGame`, `tx.reject`). Never mutate state objects directly or return handcrafted replacement state.
- Project seat-filtered data in `game.view(...)` so hidden hands, face-down piles, or secret roles never reach other seats.
- Keep reducers atomic. When a piece traverses multiple spaces, project `lastMove: { actorId, path }` in the view and pace the steps in the UI rather than introducing artificial animation phases in the reducer.
- When authoring bots with `defineBots(game, { resolve, strategies })`, never score cancel/back actions higher than committing a valid choice, and verify complete matches end-to-end with `runBotGame` from `@dreamboard-games/sdk/testing`.
- In local preview and dev shells, run non-human AI turns with `source.playBotTurn(strategyId, { playerId })` instead of manually projecting frames or switching seats. It automatically awaits `usePresentation` settlement and acts for the bot seat without switching or flickering the human player's perspective.
- For local custom images under `assets/`, declare them in `manifest.assets` (or `pieceTypes[].frontImage`), pass `assets: manifest.assets` to `createTable`, and resolve URLs via `useGame().assets` or `game.resolveAsset("assets/...")`. Do not statically import binary files under `assets/`.

### UI boundary rule

Always import the game type-only inside `ui/game.tsx` and other production UI modules:

```ts
import { createTable } from "@dreamboard-games/table";
import type game from "../app/game";

export const { GameProvider, GameTable, TableZone, Hand, useGame } =
  createTable<typeof game>();
```

Keep executable imports of `../app/game` and `@dreamboard-games/sdk/testing` strictly inside `ui/development-source.ts`, `ui/dev.tsx`, and `test/`.

## Mobile-first tabletop UI

Import `@dreamboard-games/table/styles.css` once in `ui/style.css` (after `@import "tailwindcss";` if using Tailwind).

### Theme tokens

Set theme tokens on `:root` so portalled card previews, menus, and sheets inherit the game palette:

```css
:root {
  --table: #243b35;
  --table-foreground: #f8f4e8;
  --table-line: rgb(248 244 232 / 0.16);
  --turn: #f2c14e;
  --brand: #d97742;
  --playable: #6ee7b7;
  --card-w: 5.5rem;
  --card-w-hand: 6.25rem;
}
```

Use `[data-phase]`, `[data-zone-id]`, `[data-host-id]`, `[data-display]`, `[data-card-type]`, and `[data-card-state]` (`idle`, `eligible`, `selected`, `dimmed`) for game-specific overrides.

### Layout and components

- **`TableStage`**: pick the layout that fits the game:
  - `layout="docked"` (default): ideal for card games (`top` seat strip, bounded center arena, `hand`, persistent `footer`).
  - `layout="board"`: non-overlapping aspect-bounded board with desktop right `sideRail` + pinned `footer` action hearth, stacking into a mobile top bar, `Details` sheet, board, and bottom hearth.
  - `layout="full-bleed"`: full-viewport arena with floating HUD controls.
- **`ActionDock`**: place in `footer` and keep it mounted across turns and pending moves. Disable buttons or swap labels while an action resolves instead of unmounting the dock, so hands and board geometry never jump.
- **Seats, cards, and drag-and-drop**: use `OpponentStrip` in `top`, `Hand` for the viewer's fanned/scrollable hand, `Card` / `CardBack` for faces, `CardRow` and `CardPile` for table zones, and `CardControl` with `tapMode="inspect"` inside sheets or inspectors. Always wrap every playable table or discard target in `<DropArea binding={{ interaction: "..." }} />` alongside `ActionDock` so players can drag-and-drop directly from `Hand` in addition to tap-to-play.
- **Inspection and sheets**: use `CardReaderSheet` for enlarged browseable card inspection, and `TableSheet` for secondary panels (pass `surface="table"` on dark tables so sheets harmonize with `--table` instead of flashing white). Style rulebooks with `.db-prose`.
- **Boards, tokens, and dice**:
  - Wrap dense SVG boards in `BoardViewport` for touch pinch-to-zoom and pan with automatic post-pinch click suppression.
  - Use `SquareGrid` for grid games, and `BoardToken` + `spreadTokens` for coordinate `{ x, y }` hop/arc/slide motion or FLIP `layoutId` transitions.
  - Use bound `Die` / `Dice` (`variant="tactile"` for sculpted 3D tumble + carved resting `d6` or polyhedral `d4` to `d20` silhouettes, `rollKey`-driven rolls, and `interaction` binding).
- **Feedback, history, and endings**:
  - Show routine outcomes on the board with `BoardCallout` + `useBoardCallouts` (so callouts finish reading even when the next seat or bot acts), without dimming or blocking banners.
  - Render turn-grouped recaps with `MoveHistory`, and end-of-game standings with `Results`.
- **Pending feedback**. Use the following pattern when the installed table binding exposes `useActionPreview`. Older versions can show status from `game.request` by matching operation and interaction ID.

  **Show what the player chose to do, never what the rules decided.** Bound dice, actions, card taps and board targets show pending feedback automatically. Keep the confirmed view intact. For a custom board, bind one intent type to the table, then use the hook at the board root.

  ```tsx
  // In the game's shared table binding
  type Intent = { tokenId: string; to: string };
  const { GameProvider, useActionPreview } = createTable<typeof game, Intent>();

  // In the board component, using the existing typed move and params
  const preview = useActionPreview();
  const play = preview.getSubmitHandler(move, params, { tokenId, to });
  // Do highlight preview.active?.to while the command is pending.
  // Don't remove a defender, change the score or advance the turn here.
  ```

- **Presentation and sound**:
  - Always pace atomic resolutions and no-move rolls with `usePresentation` (from `@dreamboard-games/table`) and `planPathBeats` (from `@dreamboard-games/sdk`, with `subject`, `remaining`, and `settleMs`). When an atomic reducer clears played cards/tricks or skips turns on a no-move dice roll, project `lastClash` or `lastMove` in the view and return `land` + `resolve` (or `pass-roll`) beats from `usePresentation` so players see opponent cards, dice landings, and round outcomes before the next turn starts.
  - Drive screens and viewer turn prompts from `phase`, `activePlayers`, and `isMyTurn` returned by `usePresentation`. Never mix presented `phase` with live `game.turn.isMyTurn` during turn handoffs.
  - Reserve `StageBanner variant="ribbon"` (with dimming scrim) for major round or game endings; use `variant="toast"` (with `scrim="none"`) or `BoardCallout` for routine beats.
  - Wire semantic sound via `createTable({ feedback: { soundPack: "wood", onEvent, sounds } })`, distinguishing viewer wins (`moment.win`) from neutral resolutions (`moment.settle`), and triggering `dice.roll`, `piece.hop`, `piece.slide`, `resource.gain`, and `button.tap`.

## Mobile and iOS Safari anti-slop rules

Follow these rules strictly to prevent broken hit targets, sliced card renders, and janky touch ergonomics on phones and tablets:

- **Viewport height**: always use `100dvh` (or `100%` inside `TableStage`). Never use `100vh`.
- **Overscroll**: set `overscroll-behavior: none` on the root document and `overscroll-behavior: contain` on scrollable sheets or trays so downward swipes never trigger mobile Safari pull-to-refresh or rubber-banding.
- **No nested CSS filters on cards**: never apply CSS `filter` to both a card wrapper (`.db-card`, `[data-card]`) and its image (`.db-image-card > img`), and never use `filter: drop-shadow(...)` on `.db-image-card > img`. On iOS/iPadOS Safari, nested filters mis-composite and shift or slice painted cards away from their DOM hit targets. Use `box-shadow` with `border-radius` for shadows, and keep dimming/tinting on a single layer.
- **No `transition: all` or resting `preserve-3d`**: list explicit transition properties (`transform`, `opacity`) and scope `transform-style: preserve-3d` strictly to active flip animations rather than resting hand cards.
- **Gate hover styles**: wrap pointer hover lifts and highlights inside `@media (hover: hover) and (pointer: fine)` so touch taps never stick in hover state.
- **Touch targets and gestures**: keep every interactive target at least `44 x 44 px`. Set `touch-action: manipulation` on buttons (and `touch-action: none` on fixed-hand swipe targets). Put `-webkit-user-select: none; -webkit-touch-callout: none` on cards.
- **Keep drop targets stationary and avoid `gameOver` sweeps**: style `<DropArea>` hover/over feedback with border, background, and box-shadow rather than `transform: scale(...)` so drop-slot coordinates never shift on release, and omit `departurePlayer` / `data-flight-to-player` when transitioning into `gameOver` so departing cards never fly across the `Results` screen.
- **Reduced motion**: honor `@media (prefers-reduced-motion: reduce)` by disabling shakes, spins, and non-essential transitions.

## Agent test and visual preview loop

Never declare a game UI finished from unit tests or typechecks alone. Run this closed loop after every meaningful rules or UI change:

1. **Author deterministic scenarios with named checkpoints.**
   Use `createScenarioAuthoring(game)` in `test/scenarios/` and expose scenarios in `ui/development-source.ts` so `?scenario=<id>&at=<checkpoint>&as=<seat>` jumps straight to:
   - `opening` (initial deal/setup)
   - busiest mid-game state (full hand, active board choices, contested turn)
   - `finished` (final score and `Results` screen)

2. **Run reducer, type, and bot checks.**

   ```sh
   pnpm check
   ```

   Verify zero TypeScript errors, passing scenario assertions, seat view privacy, and full bot match completion (`runBotGame`).

3. **Run responsive browser checks and capture screenshots.**

   ```sh
   pnpm test:browser
   ```

   Test across three viewports:
   - Portrait phone: `390 x 844`
   - Landscape phone: `844 x 390`
   - Desktop: `1280 x 800`

   Assert on every checkpoint and viewport:
   - Zero document overflow (`scrollWidth <= clientWidth` and `scrollHeight <= clientHeight`)
   - Interactive controls meet the `>= 44 x 44 px` touch target minimum
   - Zero console errors or uncaught page errors
   - Screenshots saved to `test-results/previews/`

4. **Visually inspect every generated screenshot.**
   Open each image in `test-results/previews/` and check:
   - Card titles, icons, costs, and rules text are readable at phone scale
   - No clipped labels, truncated buttons, or overlapping HUD elements
   - Persistent `ActionDock` stays anchored without shifting the hand or board
   - Clear contrast between cards, badges, highlights, and `--table`

   Fix every defect you spot and repeat steps 2 to 4 until all viewports pass cleanly.
