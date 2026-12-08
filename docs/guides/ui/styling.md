# Styling

```ts
import type { Card } from "@dreamboard-games/sdk";
export function cardAttributes(card: Card<unknown, {}>) {
  return card.getProps();
}
```

Import `@dreamboard-games/table/styles.css` to style table components. Set theme tokens on `:root` so portalled previews and menus inherit the game theme. Target `[data-phase]`, `[data-zone-id]`, `[data-host-id]`, `[data-display]`, `[data-card-type]` and `[data-card-state]` for game-specific changes. Custom controls can compose the SDK’s native card and target props onto semantic buttons. See the [table styling guide](../../table/tokens.md).

## Tabletop viewport contract

Use `TableStage` from `@dreamboard-games/table` for a rules-enforced game. Put compact seats in `top`, phase content in the center, the player's cards in `hand`, and a persistent `ActionDock` in `footer`. Give unavailable actions a disabled state so transitions keep the hand in place. The arena and secondary sheets can scroll within the viewport.

Inside the stage, tapping a card stages its eligible actions in the dock. Use `tapMode="instant"` for single-action toggles and `tapMode="menu"` for free-form card operations. Keep drag, long-press, keyboard activation and the dock's inspection control available. Check the opening and busiest phases at 390 × 844, 844 × 390 and 1280 × 800. Assert the document's scroll dimensions fit its viewport.
