# GameProvider

Bind the table to the authored game once in `ui/game.ts`. Import the game as a type so executable reducer code stays outside the hosted UI bundle.

```ts
import { createTable } from "@dreamboard-games/table";
import type game from "../app/game";

export const { GameProvider, useGame, GameTable, TableZone, Hand } =
  createTable<typeof game>();
```

Mount `<GameProvider source={source}>` around your UI. Pass the host’s `iframeSource()` in the hosted entry or a local scenario source during development. The binding coordinates the selected seat, card gestures, zone presentation, draw flights, and shortcuts. Components from the same binding share that provider.

For a game with hand sorting or custom board zoom, supply the `hand` or `viewport` options to `createTable`. See [Hearts](../../examples/reference-games/hearts/ui/game.ts) and [Hex Network Trading](../../examples/reference-games/hex-network-trading/ui/game.ts).
