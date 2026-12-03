# InteractionForm

Use `InteractionForm` from the game’s [table binding](game-provider.md).

`InteractionForm` requires a typed interaction key and renders that interaction's current step, then its [actions](actions.md).

- Labels read as words: `targetPlayerId` becomes "Target player". `labels` replaces any of them by input key.
- Numbers and resource amounts use steppers: − and + around a field that can also be typed, each at least 44 px. A resource shows its icon and label.
- Choices are chips that show whether they are picked.
- A later step shows "Step 2 of 3" and the choices the server saved, in words rather than raw values.
- `renderInput` replaces one input, such as a board field with a board hint; return `undefined` to keep the default.
- `renderSelected` presents a saved selection using game-owned labels, such as a district name for a seat-scoped space reference; return `undefined` to keep the default.

Resource maps keep partial edits; Continue submits only the current step. Cancel clears the server's saved choices; Reset selection clears local ones.
