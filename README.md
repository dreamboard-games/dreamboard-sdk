<div align="center">

# Dreamboard SDK

**Build deterministic, mobile-first browser board games and card games locally with TypeScript, bots, and Playwright visual checks.**

[![npm @dreamboard-games/sdk](https://img.shields.io/npm/v/@dreamboard-games/sdk)](https://www.npmjs.com/package/@dreamboard-games/sdk)
[![npm @dreamboard-games/table](https://img.shields.io/npm/v/@dreamboard-games/table)](https://www.npmjs.com/package/@dreamboard-games/table)
[![Official MCP Registry](https://img.shields.io/badge/MCP%20Registry-games.dreamboard%2Fstudio-blue)](https://registry.modelcontextprotocol.io/v0.1/servers?search=games.dreamboard/studio)
[![Dreamboard Studio MCP connector](https://glama.ai/mcp/connectors/games.dreamboard/studio/badges/score.svg)](https://glama.ai/mcp/connectors/games.dreamboard/studio)

[Quick start](#quick-start-standalone-no-account-required) · [Agent skill](#standalone-agent-plugin--skill-zero-mcp--oauth) · [Reference games](#reference-games) · [Dreamboard Studio MCP](#dreamboard-studio--mcp-plugin-optional-hosted-workflow) · [Docs](docs/index.md)

<br />

<img src="docs/assets/dreamboard-sdk-demo.gif" width="960" alt="Animated gameplay demo of Dreamboard SDK showing Ludo on desktop on the left (token capture hop across the track and tumbling 3D d6 roll) and High Card Clash on 390x844 mobile on the right (card drag-and-drop onto a glowing drop zone, bot reply flight, and round winner toast)." />
<br />
<sub>Left: <strong>Ludo</strong> reference game on desktop (capture hop and tumbling d6 roll). Right: <strong>High Card Clash</strong> starter on 390x844 mobile (drag-and-drop card play against a local bot).</sub>

</div>

<br />

Use `@dreamboard-games/sdk` and `@dreamboard-games/table` standalone on your machine with no Dreamboard account required, or connect your AI assistant to [Dreamboard Studio](https://dreamboard.games) over [MCP](https://dreamboard.games/mcp) for hosted card templates, duplex print-and-play PDFs, and zero-install multiplayer playtest rooms.

---

## Quick start (standalone, no account required)

Bootstrap a runnable, mobile-first card game (**High Card Clash**) on your machine with [Giget](https://github.com/unjs/giget). Requires Node 24+ and pnpm 10.4.1.

```sh
npx giget@3.3.1 gh:dreamboard-games/dreamboard-sdk/templates/game#main my-game
cd my-game
pnpm install
pnpm check
pnpm exec playwright install chromium
pnpm test:browser
pnpm dev
```

See [templates/game/README.md](templates/game/README.md) for the starter layout and scenario URLs.

### What you get out of the box

- **Deterministic TypeScript reducer + Zod schemas**: typed manifest compilation, atomic `tx.*` mutations, seat-filtered views, and Vitest scenario/replay tests via `@dreamboard-games/sdk`.
- **Mobile-first tabletop UI**: responsive `100dvh` stage, `44x44 px` touch targets, tactile dice and board primitives, and Safari-safe card rendering via `@dreamboard-games/table`.
- **Bots and automated verification**: register bot strategies with `defineBots` and verify full matches with `runBotGame`.
- **Playwright visual preview loop**: checks zero overflow, touch-target sizes, and live play across portrait phone (`390x844`), landscape phone (`844x390`), and desktop (`1280x800`), saving screenshots to `test-results/previews/`.

### Standalone agent plugin & skill (zero MCP / OAuth)

Install the `dreamboard-sdk` skill so your coding agent builds and verifies local games directly in your workspace, with no Dreamboard account or remote MCP server required. See [plugins/dreamboard-sdk/README.md](plugins/dreamboard-sdk/README.md) for full details.

- **Claude Code:**
  ```text
  /plugin install dreamboard-sdk --marketplace dreamboard-games/dreamboard-sdk
  ```
- **Codex:**
  ```sh
  codex plugin marketplace add dreamboard-games/dreamboard-sdk
  codex plugin add dreamboard-sdk@dreamboard-games
  ```
- **Cursor:** Add `dreamboard-games/dreamboard-sdk` as a plugin marketplace and install `dreamboard-sdk`, or copy [SKILL.md](plugins/dreamboard-sdk/skills/dreamboard-sdk/SKILL.md) into your workspace skills directory.
- **Antigravity:** Copy `plugins/dreamboard-sdk/` to `.agents/plugins/dreamboard-sdk/` (or `~/.gemini/config/plugins/dreamboard-sdk/`), or copy [SKILL.md](plugins/dreamboard-sdk/skills/dreamboard-sdk/SKILL.md) to `.agents/skills/dreamboard-sdk/SKILL.md`.
- **Any agent (direct skill copy):** Copy [plugins/dreamboard-sdk/skills/dreamboard-sdk/SKILL.md](plugins/dreamboard-sdk/skills/dreamboard-sdk/SKILL.md) into `.agents/skills/dreamboard-sdk/SKILL.md`.

## Reference games

Explore three complete, tested games in [`examples/reference-games/`](examples/reference-games/README.md):

| Game                                                           | What it teaches                                                                                                                                                       | Local dev & browser tests                                                            |
| -------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------ |
| [**Ludo**](docs/examples/ludo.md)                              | 15x15 cross-track topology, single `d6`, yard entry on 6, captures, safe squares, bonus rolls, `planPathBeats`, tactile `Die`, `BoardCallout`, and 4-bot verification | `pnpm ui dev --game ludo` / `pnpm ui test --game ludo`                               |
| [**Hearts**](docs/examples/hearts.md)                          | Private hands, simultaneous 3-card passing, follow-suit and hearts-broken legality, local hand sorting, shortcuts, and trick-taking bots                              | `pnpm ui dev --game hearts` / `pnpm ui test --game hearts`                           |
| [**Stormtrail** (`hex-network-trading`)](docs/examples/hex.md) | Hex vertex/edge network topology, seeded `2d6` production, multi-player discard barriers, private steals, depot exchanges, and bilateral trades                       | `pnpm ui dev --game hex-network-trading` / `pnpm ui test --game hex-network-trading` |

|                                                 Desktop tabletop (`1280x800`)                                                 |                                                     Mobile board (`390x844`)                                                     |                                            Standalone card starter (`390x844`)                                             |
| :---------------------------------------------------------------------------------------------------------------------------: | :------------------------------------------------------------------------------------------------------------------------------: | :------------------------------------------------------------------------------------------------------------------------: |
| ![Ludo desktop tabletop with 15x15 cross-track board, player badges, move log, and tactile die](docs/assets/ludo-desktop.png) | ![Ludo mobile portrait tabletop with glowing capture target, tactile die, and touch action buttons](docs/assets/ludo-mobile.png) | ![High Card Clash standalone card starter on mobile portrait with fanned Sun and Moon cards](docs/assets/clash-mobile.png) |
|                                              **Ludo** reference game on desktop                                               |                                           **Ludo** capture choice on `390x844` mobile                                            |                                   **High Card Clash** Giget starter on `390x844` mobile                                    |

Read the [SDK documentation](docs/index.md), [`@dreamboard-games/sdk` package README](packages/sdk/README.md), and [`@dreamboard-games/table` authoring guide](packages/table/README.md).

## Dreamboard Studio & MCP Plugin (optional hosted workflow)

When you want hosted visual card editing, duplex print-and-play PDFs, or zero-install multiplayer playtest rooms, connect your AI assistant to the hosted [Dreamboard MCP server](https://dreamboard.games/mcp) (`https://api.dreamboard.games/mcp`). Works with **Claude Code**, **Codex**, **Antigravity**, **ChatGPT**, **Claude**, **Gemini CLI**, and **VS Code**.

| Stage                      | What you get                                                                                         | Surface                                                                      |
| -------------------------- | ---------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------- |
| 1. Cards & templates       | Shared card layouts, linked stat tables, icons, and rendered card proofs editable visually in Studio | Dreamboard Studio + MCP (`create_card_type`, `create_card`, `preview_cards`) |
| 2. Print & Free Play       | Home print-and-play PDFs with bleed and cut marks, plus zero-install browser playtest links          | Studio + MCP (`update_table_setup`, `get_playtest_link`, `get_export_link`)  |
| 3. Rules & automated tests | Deterministic TypeScript reducers, bots, custom boards/dice/tokens, and Vitest regression suites     | Customise + `@dreamboard-games/sdk` + `@dreamboard-games/table`              |

### Connect your AI assistant (MCP)

The remote Dreamboard MCP server uses Streamable HTTP with OAuth 2.0 (PKCE) at `https://api.dreamboard.games/mcp` (Official MCP Registry ID: `games.dreamboard/studio`). See the [full plugin setup guide](plugins/dreamboard/README.md) and [tool reference](plugins/dreamboard/tools.md).

#### Claude Code

```text
/plugin install dreamboard --marketplace dreamboard-games/dreamboard-sdk
```

#### Codex

```sh
codex plugin marketplace add dreamboard-games/dreamboard-sdk
codex plugin add dreamboard@dreamboard-games
```

#### Antigravity, Gemini CLI, and VS Code

For **Antigravity**, add Dreamboard to `~/.gemini/config/mcp_config.json` (or via **Additional Options (...) > MCP Servers**), and complete browser OAuth sign-in when prompted:

```json
{
  "mcpServers": {
    "dreamboard": {
      "url": "https://api.dreamboard.games/mcp"
    }
  }
}
```

You can also load `plugins/dreamboard/` as a native Antigravity plugin under `.agents/plugins/dreamboard/` or `~/.gemini/config/plugins/dreamboard/` (includes `plugin.json`, `mcp_config.json`, and `skills/dreamboard/SKILL.md`), or install only the [Dreamboard agent skill](plugins/dreamboard/skills/dreamboard/SKILL.md) under `.agents/skills/dreamboard/SKILL.md`. For Gemini CLI (`httpUrl`) and VS Code (`.vscode/mcp.json`), see [plugins/dreamboard/README.md](plugins/dreamboard/README.md).

#### ChatGPT and Claude

- **ChatGPT:** Install Dreamboard from the [ChatGPT App Directory](https://chatgpt.com/apps) ([setup guide](https://dreamboard.games/connect/chatgpt)).
- **Claude:** Add `https://api.dreamboard.games/mcp` as a custom connector ([setup guide](https://dreamboard.games/connect/claude)).

### Tabletop AI guides & playable examples

- [MCP server overview](https://dreamboard.games/mcp) and [six prototype workflows](plugins/dreamboard/examples.md)
- [How to make a trading card game (TCG) with AI](https://dreamboard.games/mcp/trading-card-game)
- [How to prototype a deck-building game with AI](https://dreamboard.games/mcp/deck-building-game)
- [How to build a trick-taking card game with AI](https://dreamboard.games/mcp/trick-taking-game)
- [How to make a board game with AI, dice and moving pieces](https://dreamboard.games/mcp/board-game)
- [How to automate board game playtesting with AI and reducer tests](https://dreamboard.games/mcp/automated-playtesting)
- [How to build a board game with Claude Code and Dreamboard MCP](https://dreamboard.games/mcp/claude-code)
- **Playable showcases:** [Overtrick](https://dreamboard.games/games/overtrick) (deck-building trick-taker) and [Wound-Up Critters](https://dreamboard.games/games/wound-up-critters) (board, dice, and item cards)
- **Plans & limits:** Free local card editing, solo playtesting, backups, and home print PDFs ([pricing.md](https://dreamboard.games/pricing.md) / [service terms](https://dreamboard.games/paid-services))

## Repository development & commands

Use Node 26 and pnpm 10.4.1 when contributing to or verifying this monorepo:

```sh
pnpm install --frozen-lockfile
pnpm check
pnpm ui dev --game ludo
```

- `pnpm check`: browser-free verification gate (build, typecheck, lint, format check, API docs check, Vitest, and isolated starter smoke test).
- `pnpm ui dev --game <id>`: opens the local scenario dev server for `ludo`, `hearts`, or `hex-network-trading`.
- `pnpm ui test` (or `pnpm ui test --game <id>`): runs Storybook and real desktop/touch Playwright suites.
- `pnpm reference [game-id]`: tests isolated copies of reference games against the packed SDK and table packages.
- `pnpm release:verify`: verifies an immutable release candidate end to end.

Hosted UIs import their game definition as a type only and use `createTable<typeof game>()` to bind components to it, while reducers execute in the server or local testing entry. Install `@dreamboard-games/table` alongside `@dreamboard-games/sdk` and import its compiled stylesheet once. See the [table authoring guide](packages/table/README.md) and [publishing workflow](docs/alpha-publish.md).

## License

This repository and its published packages are licensed under the **PolyForm Shield License 1.0.0** ([LICENSE.md](LICENSE.md)). It is source-available and free to use for building, modifying, and shipping your own board games and card games (commercial or personal). It includes a non-compete clause that restricts using the software to provide a competing game authoring, publishing, hosting, play, or platform product.
