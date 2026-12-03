# TurnBanner

Use `TurnBanner` from the game’s [table binding](game-provider.md).

Render `TurnBanner` once anywhere in the game. When the selected seat gains an available interaction, or the seat changes to one that has one, an ivory banner springs in over the table for about a second and a half and then leaves. Screen readers hear the same text through a status region that stays mounted. `label` replaces "Your turn"; `className` styles the layer. It never blocks the table: it takes no pointer events or focus. With reduced motion it fades without scaling.
