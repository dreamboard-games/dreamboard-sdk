# Dreamboard SDK & MCP Plugin

[![Official MCP Registry](https://img.shields.io/badge/MCP%20Registry-games.dreamboard%2Fstudio-blue)](https://registry.modelcontextprotocol.io/v0.1/servers?search=games.dreamboard/studio)
[![Dreamboard Studio MCP connector](https://glama.ai/mcp/connectors/games.dreamboard/studio/badges/score.svg)](https://glama.ai/mcp/connectors/games.dreamboard/studio)
[![npm @dreamboard-games/sdk](https://img.shields.io/npm/v/@dreamboard-games/sdk)](https://www.npmjs.com/package/@dreamboard-games/sdk)

Build tabletop card games, trading card games (TCGs), deck-builders, trick-taking games, and board games with [Dreamboard Studio](https://dreamboard.games), the hosted [Dreamboard MCP server](https://dreamboard.games/mcp) (`https://api.dreamboard.games/mcp`), and the public TypeScript SDK (`@dreamboard-games/sdk`).

Go from a game idea to editable card templates, duplex print-and-play PDFs, zero-install browser playtests, and deterministic rules-enforced multiplayer games tested with Vitest. Works with **Claude Code**, **Codex**, **Antigravity**, **ChatGPT**, **Claude**, **Gemini CLI**, and **VS Code**.

## End-to-end tabletop workflow

| Stage                      | What you get                                                                                         | Surface                                                                      |
| -------------------------- | ---------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------- |
| 1. Cards & templates       | Shared card layouts, linked stat tables, icons, and rendered card proofs editable visually in Studio | Dreamboard Studio + MCP (`create_card_type`, `create_card`, `preview_cards`) |
| 2. Print & Free Play       | Home print-and-play PDFs with bleed and cut marks, plus zero-install browser playtest links          | Studio + MCP (`update_table_setup`, `get_playtest_link`, `get_export_link`)  |
| 3. Rules & automated tests | Deterministic TypeScript reducers, bots, custom boards/dice/tokens, and Vitest regression suites     | Customise + `@dreamboard-games/sdk` + `@dreamboard-games/table`              |

## Connect your AI assistant (MCP)

The remote Dreamboard MCP server uses Streamable HTTP with OAuth 2.0 (PKCE) at `https://api.dreamboard.games/mcp` (Official MCP Registry ID: `games.dreamboard/studio`). See the [full plugin setup guide](plugins/dreamboard/README.md) and [tool reference](plugins/dreamboard/tools.md).

### Claude Code

```text
/plugin install dreamboard --marketplace dreamboard-games/dreamboard-sdk
```

### Codex

```sh
codex plugin marketplace add dreamboard-games/dreamboard-sdk
codex plugin add dreamboard@dreamboard-games
```

### Antigravity, Gemini CLI, and VS Code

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

### ChatGPT and Claude

- **ChatGPT:** Install Dreamboard from the [ChatGPT App Directory](https://chatgpt.com/apps) ([setup guide](https://dreamboard.games/connect/chatgpt)).
- **Claude:** Add `https://api.dreamboard.games/mcp` as a custom connector ([setup guide](https://dreamboard.games/connect/claude)).

## Tabletop AI guides & playable examples

- [MCP server overview](https://dreamboard.games/mcp) and [six prototype workflows](plugins/dreamboard/examples.md)
- [How to make a trading card game (TCG) with AI](https://dreamboard.games/mcp/trading-card-game)
- [How to prototype a deck-building game with AI](https://dreamboard.games/mcp/deck-building-game)
- [How to build a trick-taking card game with AI](https://dreamboard.games/mcp/trick-taking-game)
- [How to make a board game with AI, dice and moving pieces](https://dreamboard.games/mcp/board-game)
- [How to automate board game playtesting with AI and reducer tests](https://dreamboard.games/mcp/automated-playtesting)
- [How to build a board game with Claude Code and Dreamboard MCP](https://dreamboard.games/mcp/claude-code)
- **Playable showcases:** [Overtrick](https://dreamboard.games/games/overtrick) (deck-building trick-taker) and [Wound-Up Critters](https://dreamboard.games/games/wound-up-critters) (board, dice, and item cards)
- **Plans & limits:** Free local card editing, solo playtesting, backups, and home print PDFs ([pricing.md](https://dreamboard.games/pricing.md) / [service terms](https://dreamboard.games/paid-services))

## TypeScript SDK & reference games

This repository also owns the TypeScript reducer SDK (`@dreamboard-games/sdk`), framework-free gameplay instance, optional React adapter, and versioned React table framework (`@dreamboard-games/table`), along with complete **Hearts** and **Hex Network Trading** reference games.

Start with the [documentation](docs/index.md), [package API](packages/sdk/README.md), [table authoring guide](packages/table/README.md), or [reference games](examples/reference-games/README.md).

To make your own local game, [bootstrap the starter with Giget](templates/game/README.md). It installs published packages and runs without a Dreamboard account.

```sh
corepack pnpm install --frozen-lockfile
pnpm check
pnpm ui dev --game hearts
```

Use Node 24+ and pnpm 10.4.1. `pnpm check` is the browser-free gate; `pnpm ui test` runs Storybook and both real desktop/touch browser suites. `pnpm reference [game-id]` tests isolated copies against the packed SDK and table packages. `pnpm release:verify` verifies an immutable release candidate.

Hosted UIs import their game definition as a type and use `createTable<typeof game>()` to bind components to it. Reducers execute in the server or local testing entry. Install `@dreamboard-games/table` alongside the SDK and import its compiled stylesheet once. See the [table authoring guide](packages/table/README.md) and [publishing workflow](docs/alpha-publish.md).
