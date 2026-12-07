# Dreamboard SDK

A TypeScript reducer SDK, framework-free gameplay instance, optional React adapter,
and a versioned React table framework. The repository includes complete Hearts and
Hex Network Trading examples.

Start with the [documentation](docs/index.md), [package API](packages/sdk/README.md),
or [reference games](examples/reference-games/README.md).

To make your own local game, [bootstrap the starter with Giget](templates/game/README.md).
It installs published packages and runs without a Dreamboard account.

For a synced Studio project, use the [Dreamboard plugin](plugins/dreamboard/README.md)
with Codex, Claude Code, or Cursor. For a tabletop prototype, try one of the [MCP workflows](plugins/dreamboard/examples.md), from a three-player trick-taking deck to a printable test sheet.

```sh
corepack pnpm install --frozen-lockfile
pnpm check
pnpm ui dev --game hearts
```

Use Node24+ and pnpm10.4.1. `pnpm check` is the browser-free gate;
`pnpm ui test` runs Storybook and both real desktop/touch
browser suites. `pnpm reference [game-id]` tests isolated copies against the packed
SDK and table packages. `pnpm release:verify` verifies an immutable release candidate.

Hosted UIs import their game definition as a type and use `createTable<typeof game>()` to bind components to it. Reducers execute in the server or local testing entry. Install `@dreamboard-games/table` alongside the SDK and import its compiled stylesheet once. See the [table authoring guide](packages/table/README.md) and [publishing workflow](docs/alpha-publish.md).
