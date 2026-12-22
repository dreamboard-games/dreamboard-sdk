# Card action menu

[CardControl](card-control.md) opens a keyboard-navigable Base UI menu above the card with one item per action, in the game’s order. Choosing one selects the card for that interaction, which submits it when the interaction commits on its own; a board or form input then continues the move. A card without an action shows its interaction's unavailable reason, or a plain fallback. `moreActions` follow the card's own actions and Inspect, as when a pile adds its actions under its top card's. Focus moves to the first action and returns to the card when the menu closes; Escape and an outside press close it. On Free Play tables, damage and counter buttons keep the menu open so a player can press them again. [Hand](hand.md) opens it on a tap.

Actions always come from the card's reducer-projected interactions. Use
`onChooseAction(route)` to own selection, such as selecting a batch of cards. The default resolves an eligible `cardTarget` input and calls
its select handler; it checks every target input and prefers one still awaiting
a value. Input names are authored by the game. Menu shortcuts use the same
callback as the action buttons. Each action has a touch target, including Inspect and game-defined items.
