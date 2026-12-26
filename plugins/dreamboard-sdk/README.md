# Dreamboard SDK plugin

Standalone agent plugin for building deterministic, mobile-first browser board games and card games locally with `@dreamboard-games/sdk` and `@dreamboard-games/table`.

No Dreamboard Studio account, OAuth sign-in, or MCP server is required. Everything runs locally in your workspace.

If you also want hosted Dreamboard Studio cards, print-and-play PDF exports, or hosted multiplayer playtest rooms over MCP, install the [`dreamboard`](../dreamboard/README.md) plugin instead.

## Install

### Claude Code

In Claude Code v2.1.275 or later:

```text
/plugin install dreamboard-sdk --marketplace dreamboard-games/dreamboard-sdk
```

On older clients, add the marketplace first and then install:

```text
/plugin marketplace add dreamboard-games/dreamboard-sdk
/plugin install dreamboard-sdk@dreamboard-games
```

Claude Code reads `.claude-plugin/marketplace.json` and `plugins/dreamboard-sdk/.claude-plugin/plugin.json`.

### Codex

Add this repository as a marketplace, then install `dreamboard-sdk`:

```sh
codex plugin marketplace add dreamboard-games/dreamboard-sdk
codex plugin add dreamboard-sdk@dreamboard-games
```

Codex reads `.agents/plugins/marketplace.json` and `plugins/dreamboard-sdk/plugin.json`.

### Cursor

Add `dreamboard-games/dreamboard-sdk` as a plugin marketplace and install `dreamboard-sdk` (defined in `.cursor-plugin/marketplace.json` and `plugins/dreamboard-sdk/.cursor-plugin/plugin.json`), or copy [SKILL.md](skills/dreamboard-sdk/SKILL.md) into your workspace skills directory.

### Antigravity

To install as a native plugin, place `plugins/dreamboard-sdk/` at:

- Workspace: `.agents/plugins/dreamboard-sdk/`
- Global: `~/.gemini/config/plugins/dreamboard-sdk/`

Or install only the skill by copying [SKILL.md](skills/dreamboard-sdk/SKILL.md) to `.agents/skills/dreamboard-sdk/SKILL.md` (workspace) or `~/.gemini/config/skills/dreamboard-sdk/SKILL.md` (global).

### Direct skill copy (any agent)

Copy `plugins/dreamboard-sdk/skills/dreamboard-sdk/SKILL.md` directly into `.agents/skills/dreamboard-sdk/SKILL.md` in any repository.

## Quick start

```sh
npx giget@3.3.1 gh:dreamboard-games/dreamboard-sdk/templates/game#main my-game
cd my-game
pnpm install
pnpm check
pnpm exec playwright install chromium
pnpm test:browser
pnpm dev
```

## What the skill covers

- Local starter bootstrap and file layout (`manifest.ts`, `app/game.ts`, `app/index.ts`, `ui/game.tsx`, `ui/development-source.ts`).
- Typed reducer architecture (`defineTopologyManifest`, `createGame`, `inputs`, `steps()`, atomic `tx.*` transactions, seat-specific `view`, and `defineBots` + `runBotGame`).
- Mobile-first tabletop UI with `@dreamboard-games/table` (`TableStage`, persistent `ActionDock`, `OpponentStrip`, `Hand`, `Card`, `CardReaderSheet`, `TableSheet`, `BoardViewport`, `SquareGrid`, `BoardToken`, tactile `Dice`, `BoardCallout`, `MoveHistory`, `usePresentation`, `planPathBeats`, `Results`, and `:root` theme tokens).
- Mobile and iOS Safari rendering and touch rules (`100dvh`, `overscroll-behavior`, avoiding nested CSS `filter` on cards, `44 x 44 px` touch targets, gated hover media queries, reduced motion).
- Deterministic scenario checkpoints and Playwright visual preview loops across portrait phone (`390 x 844`), landscape phone (`844 x 390`), and desktop (`1280 x 800`).

## License

The Dreamboard SDK packages and starter template are licensed under the PolyForm Shield License 1.0.0. See [LICENSE.md](../../LICENSE.md).
