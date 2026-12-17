# Dice

Import `Die` or `Dice` from `@dreamboard-games/table` (or use the bound `Die` and `Dice` returned by `createTable`).

## Polyhedral & tactile 3D dice

`Die` supports `d4`, `d6`, `d8`, `d10`, `d12`, and `d20` (`sides`). Pass `rollKey` (for example `view.rollCount`) to trigger the roll animation and automatic `"dice.roll"` audio cue whenever a new roll lands.

- `variant="classic"` (default): clean polyhedral SVG silhouettes with a quick tumble wobble.
- `variant="tactile"`: for `d6`, tumbles as a 6-face 3D CSS-perspective cube during the roll (with staggered timing across multi-die rolls) and settles into a flat, readable carved beveled tabletop die with zero crooked tilt.
- `spent` / `active`: highlight available dice (`data-active="true"`) and dim already-used dice (`data-spent="true"`) in roll-and-move or dice-pool games.
- `interaction`: bind a typed reducer interaction key so clicking the die rolls it directly.

```tsx
<Dice
  variant="tactile"
  rollKey={view.rollCount}
  interaction="roll.rollDice"
  dice={[
    {
      id: "d1",
      value: view.roll[0],
      label: "First die",
      active: !used[0],
      spent: used[0],
    },
    {
      id: "d2",
      value: view.roll[1],
      label: "Second die",
      active: !used[1],
      spent: used[1],
    },
  ]}
/>
```

## Wooden tabletop sound pack

Pair tactile dice and wooden board pieces with `feedback: { soundPack: "wood" }` in `createTable` to tune `dice.roll`, `piece.hop`, `piece.slide`, `button.tap`, `card.select`, and `card.invalid` for warm wooden tabletop acoustics:

```ts
export const { GameProvider, useGame, Dice } = createTable<Game>({
  feedback: { soundPack: "wood" },
});
```
