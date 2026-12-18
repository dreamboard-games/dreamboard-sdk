# Dice

Import `Die` or `Dice` from `@dreamboard-games/table` (or use the bound `Die` and `Dice` returned by `createTable`).

## Opening the table

Free Play rolls each unset die once during `applyFreePlaySetup` using the game’s seeded random generator. Preset values are preserved. The opening faces appear immediately, with roll counts starting at zero. A player’s first roll starts the animation and sound. Custom games can still pass `null` to show a die waiting for its first result.

## Polyhedral & tactile 3D dice

`Die` supports `d4`, `d6`, `d8`, `d10`, `d12`, and `d20` (`sides`). Pass `rollKey` (for example `view.rollCount`) to trigger the roll animation and automatic `"dice.roll"` audio cue whenever a new roll lands.

Both styles roll numeric dice from the previous face to the supplied result. Each die rotates as one solid shape. The d6 shows pips. The other shapes show numbers on their facets, with the result enlarged as the die settles. Each roll key and die index seed the throw height and diagonal spin axis. Both side faces come into view during the toss. Higher throws take longer and rebound farther. The die makes three progressively smaller rebounds, then rocks onto its result. Rolls stagger slightly across the pool and respect reduced motion. Leave about one and a half die widths above the row for the toss.

- `variant="classic"` (default) gives the outlined die a quick, low toss (about 580–770 ms).
- `variant="tactile"` gives ivory dice a higher toss and a longer landing (about 850–1,110 ms). Custom face renderers retain the classic spin.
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

## Roll audio

Both packs play four hits per unlocked die, timed to its own flight and stagger. Each rebound halves the previous gain. Reduced motion plays a single hit. Set `silent` to let a presentation beat own the sound instead. An authored `sounds["dice.roll"]` override still plays once for the pool.

The default pack is bright and crisp. Wood keeps more of the table resonance and softens the high frequencies. Both use isolated hits from [Joseph SARDIN's recording of dice on a wooden table](https://bigsoundbank.com/two-dice-on-wooden-table-s0581.html) (CC0), embedded for offline playback.

## Wooden tabletop sound pack

Pair tactile dice and wooden board pieces with `feedback: { soundPack: "wood" }` in `createTable` to tune `dice.roll`, `piece.hop`, `piece.slide`, `button.tap`, `card.select`, and `card.invalid` for warm wooden tabletop acoustics:

```ts
export const { GameProvider, useGame, Dice } = createTable<Game>({
  feedback: { soundPack: "wood" },
});
```
