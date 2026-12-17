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

## Mobile & iOS/iPadOS Safari rules

- **Never nest CSS `filter`s on cards:** Do not put a CSS `filter` on both a card wrapper (`.db-card`, `[data-card]`) and its image (`.db-image-card > img`), and do not use `filter: drop-shadow(...)` on `.db-image-card > img`. On iOS/iPadOS Safari, nested card filters mis-composite and shift or slice painted card layers while leaving DOM hit targets behind. Use `box-shadow` with `border-radius` for card shadows, and keep dimming/tinting on a single layer (a single `filter` on `img` or an opacity-transitioned overlay).
- **Avoid `transition: all` and unscoped `transform-style: preserve-3d` on cards:** List explicit transition properties (`transform`, `opacity`) and scope `transform-style: preserve-3d` to active flip states or rules that run a 3D flip animation rather than resting hand cards.
- **Lock viewport height and overscroll:** Use `100dvh` (or `100%` inside `TableStage`), never `100vh`. Set `overscroll-behavior: none` on the root document and `overscroll-behavior: contain` on scrollable sheets or trays so downward swipes never trigger mobile Safari pull-to-refresh or rubber-banding.
- **Gate hover effects and preserve touch feel:** Wrap pointer-only hover lifts/highlights in `@media (hover: hover) and (pointer: fine)` so touch taps do not stick in hover state. Keep interactive targets at least `44 × 44 px`, use `touch-action: none` on fixed-hand swipe targets and `touch-action: manipulation` on tap buttons, disable text selection/callouts (`-webkit-user-select: none; -webkit-touch-callout: none`) on cards, and honor `@media (prefers-reduced-motion: reduce)`.
