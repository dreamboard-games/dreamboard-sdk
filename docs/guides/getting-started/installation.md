# Installation

```sh
pnpm add @dreamboard-games/sdk @dreamboard-games/table zod
# React applications also install the optional renderer peers:
pnpm add react@^19 react-dom@^19 @tanstack/react-store@0.11.1
```

To scaffold a complete standalone browser game without a Dreamboard account, use
the [Giget starter](../../../templates/game/README.md) (Node 24+ and pnpm
10.4.1):

```sh
npx giget@3.3.1 gh:dreamboard-games/dreamboard-sdk/templates/game#main my-game
cd my-game
pnpm install
pnpm check
pnpm exec playwright install chromium
pnpm test:browser
pnpm dev
```

Use `@dreamboard-games/sdk` for instances, sources, and features; `/react` for
React hooks; `/reducer` for authoring and execution; `/testing` for browser-safe
local scenario tooling and `runBotGame`. Pair it with `@dreamboard-games/table`
for responsive tabletop layouts, card interactions, boards, tokens, and dice,
importing `@dreamboard-games/table/styles.css` once in your UI stylesheet. Keep
executable game imports out of the hosted UI entry. Start a local reference game
from this repository with `pnpm ui dev --game ludo` or
`pnpm ui dev --game hearts`.
