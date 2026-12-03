# Local game starter

Create a Dreamboard game on your own machine with [Giget](https://github.com/unjs/giget).
Use Node 24+ and pnpm 10.4.1. No Dreamboard account or backend is required.

```sh
npx giget@3.3.1 gh:dreamboard-games/dreamboard-sdk/templates/game#main my-game
cd my-game
pnpm install
pnpm check
pnpm dev
```

Open the URL printed by Vite. Click Add one to play the counter and refresh to
start again. Open `/?scenario=increment&at=incremented` to begin at the authored
scenario checkpoint. The local entry runs the reducer and UI in your browser.

The template pins its published SDK and table versions and
owns its TypeScript settings. No dependency conversion or parent repository is
needed. Keep the generated `pnpm-lock.yaml` in your project. Change `name` in
`package.json` to name your game package.

The command uses the current starter on `main`. To reproduce a specific version,
replace `#main` with a Git tag or commit containing this starter.

## Project layout

- `manifest.ts` defines the game components and supported player counts.
- `app/game.ts` owns the rules and player view; `app/index.ts` exports the reducer bundle.
- `ui/index.tsx` connects the UI to the host using `iframeSource()`.
- `ui/game.tsx` provides the typed React binding and the counter component.
- `ui/dev.tsx` starts the local UI with the source owned by `ui/development-source.ts`.
- `test/` contains rule tests and the named increment scenario.

`pnpm check` runs TypeScript and Vitest. `pnpm build` builds the standalone local
example with Vite, using `ui/dev.tsx` and its testing source. View that build with
`pnpm exec vite preview`; it also accepts `/?scenario=increment&at=incremented`.
Its output is not a hosted
Dreamboard UI bundle: the hosted entry is `ui/index.tsx` and imports only erased
game types, while the host executes `app/index.ts` separately.

This starter supports advanced local authoring. It does not upload to Studio or
publish a hosted Playtest.

## SDK repository verification

The starter stays here alongside its SDK contract tests. From the SDK checkout,
run `pnpm --dir templates/game check` or `pnpm --dir templates/game dev` after
installing dependencies. The template consumes the published SDK even in this
checkout. `pnpm check` additionally tests an isolated starter against both packed
candidate packages. CI bootstraps the exact commit
with Giget and runs install, check, and build against the unchanged published pins.

## Table components

`ui/game.tsx` binds the table to the reducer definition with `createTable<typeof game>()`. Import `@dreamboard-games/table/styles.css` after Tailwind in `ui/style.css`. Start with `GameTable` for a card table. Customize its layout slots for a different arrangement or use individual controls on a bespoke screen. See the [table authoring guide](https://github.com/dreamboard-games/dreamboard-sdk/blob/main/packages/table/README.md).
