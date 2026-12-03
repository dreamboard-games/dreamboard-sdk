# Card

Import `Card` from `@dreamboard-games/table`.

`Card` is a Motion `div` with `state: idle | eligible | selected | dimmed` and a `shake` counter: change the number to shake the card, as when a dimmed card is tapped. Give the same `layoutId` to a card in each place it can be, and Motion carries it between them; a card in flight is marked `data-moving` and drawn above the others until it settles, or for at most a second when Motion stops an interrupted move without reporting it. `CardBack` labels a face-down card; pass `image`, such as a hidden card's `backImage`, to draw the game's back art instead of the plain back. Compose a Card inside a native button for actions; the visual face itself is not a button. `cardSpring` is the spring every card movement uses.
