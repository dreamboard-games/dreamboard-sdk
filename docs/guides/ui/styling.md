# Styling

```ts
import type { Card } from "@dreamboard-games/sdk";
export function cardAttributes(card: Card<unknown, {}>) {
  return card.getProps();
}
```

Import `@dreamboard-games/table/styles.css` to style table components. Set theme tokens on `:root` so portalled previews and menus inherit the game theme. Target `[data-phase]`, `[data-zone-id]`, `[data-host-id]`, `[data-display]`, `[data-card-type]` and `[data-card-state]` for game-specific changes. Custom controls can compose the SDK’s native card and target props onto semantic buttons. See the [table styling guide](../../table/tokens.md).
