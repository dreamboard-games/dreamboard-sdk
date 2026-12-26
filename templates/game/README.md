# High Card Clash — Local Game Starter

Create a Dreamboard game on your own machine with [Giget](https://github.com/unjs/giget).
Use Node 24+ and pnpm 10.4.1. No Dreamboard account or backend is required.

```sh
npx giget@3.3.1 gh:dreamboard-games/dreamboard-sdk/templates/game#main my-game
cd my-game
pnpm install
pnpm check
pnpm dev
```

Open the URL printed by Vite to play **High Card Clash**, a 2-player, 3-round card game
using a 12-card Sun/Moon deck (ranks 1–6; higher rank wins, Sun breaks rank ties).
By default, a bot plays the other hand. Select **vs Bot** to switch to
**Hot-seat** during a match, or open `/?bots=0` to start in that mode.
When the other player is up, choose **Play as player-2** or **Play as player-1**
to switch hands. Reloading starts over. Scenario links start with bots off.

You can jump directly to any authored scenario checkpoint and seat:

- `/?scenario=clash&at=opening&as=player-1`
- `/?scenario=clash&at=mid-round&as=player-2`
- `/?scenario=clash&at=finished&as=player-1`

To run the mobile and desktop Playwright preview suite (and save screenshots to
`test-results/previews/`):

```sh
pnpm exec playwright install chromium
pnpm test:browser
```

The template pins its published SDK and table versions and owns its TypeScript settings.
No dependency conversion or parent repository is needed. Keep the generated
`pnpm-lock.yaml` in your project and update `name` in `package.json` for your game.

The command above uses the current starter on `main`. To reproduce a specific version,
replace `#main` with a Git tag or commit containing this starter.

## Project layout

- `manifest.ts` defines the 2-player seat count, 12-card Sun/Moon deck, and zones (`deck`, `hand`, `table`, `discard`).
- `app/game.ts` owns the rules, phases (`setup`, `play`, `gameOver`), and player view.
- `app/index.ts` registers the `high-card` bot strategy and exports the reducer bundle.
- `ui/index.tsx` connects the UI to a host using `iframeSource()` with no executable reducer/testing imports.
- `ui/game.tsx` provides the typed React table binding and the High Card Clash tabletop UI.
- `ui/dev.tsx` starts the local UI with the source owned by `ui/development-source.ts`.
- `test/scenarios/clash.ts` defines the `opening`, `mid-round`, and `finished` checkpoints.
- `test/game.test.ts` runs rule, scenario replay, full bot match (`runBotGame`), and hosted purity tests.
- `test/browser/preview.spec.ts` checks zero overflow, `>= 44px` touch targets, live card play, and screenshots across `390×844`, `844×390`, and `1280×800`.

`pnpm check` runs TypeScript and Vitest. `pnpm test:browser` runs the Playwright preview suite.
`pnpm build` builds the standalone local example with Vite, using `ui/dev.tsx` and its testing source.
View that build with `pnpm exec vite preview`; it also accepts `/?scenario=clash&at=mid-round&as=player-2`.
Its output is not a hosted Dreamboard UI bundle: the hosted entry is `ui/index.tsx` and imports
only erased game types, while a host executes `app/index.ts` separately.

## SDK repository verification

The starter stays here alongside its SDK contract tests. From the SDK checkout,
run `pnpm --dir templates/game check`, `pnpm --dir templates/game build`, or
`pnpm --dir templates/game test:browser` after installing dependencies. `pnpm check`
at the repository root also verifies an isolated starter against packed candidate packages.

## Table components

`ui/game.tsx` binds the table to the reducer definition with `createTable<typeof game>()`.
Import `@dreamboard-games/table/styles.css` after Tailwind in `ui/style.css`.
See `AGENTS.md` for the mobile tabletop contract and the local visual verification loop.
