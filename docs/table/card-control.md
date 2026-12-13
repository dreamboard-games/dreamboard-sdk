# CardControl

Use `CardControl` from the game’s [table binding](game-provider.md).

`CardControl` owns a card's action-menu opener, hover/hold preview, multi-card selection and menu lifetime. The game owns the face renderer and layout. It uses the canonical types exported by [the game binding](game-provider.md).

```tsx
<CardControl
  cardId={card.id}
  drag={false}
  renderCard={renderCard}
  getCardLabel={cardLabel}
/>
```

A hold, Alt/Option or the menu's Inspect opens `renderPreview(card)`, which defaults to `renderCard(card, "idle")`. Pass a bare face when `renderCard` adds table markers such as damage counters or an exhausted rotation, so the enlarged preview shows only the card.

Use `drag={false}` for table cards that only tap and inspect. Use `drag={{}}` for automatic eligible routes, or `drag={{ interaction: "play.discard" }}` for a specific route. Inspection-only controls allow native scrolling in both directions. `Hand` uses this same control with automatic drag routes and provides the fan/arrival layout through its `children` slot.

On a fixed hand that already fits, add `dragDirection="any"` to let players pull an edge card diagonally into the middle. The default waits for a vertical pull so sideways swipes can scroll or browse. Keep the default on scrolling and scrubbable rows. A card with `drag={false}` still allows native scrolling.

Pass `moreActions` to add actions after the card's own in its menu, such as the
actions of the face-up pile it tops. Use Base UI menu items for these entries.

The opener remains enabled when no action is available, so players can inspect a card and see the reason. It does not spread `card.getProps()` or inherit direct selection activation. Choosing an action calls the eligible card-target input's select handler; a sole multi-card action toggles selection directly. A drag closes the menu, and Escape/outside press dismiss it and restore focus to the card. `disabled` is reserved for a transient arrival animation.

`CardControl` reads the SDK's `useCardPresentation` and pending gesture state. A
provisional landing stays visible and disabled without a preview prop. Concealed
landings use a back and a face-down label.

Without a custom `children` slot, the control owns its Motion `layoutId` and
drag overlay automatically. Its `renderCard` should supply the face without
another `layoutId`. The overlay draws at the size of the place the card would
land, flat on a pile, and as its back over a zone that hides it; on touch,
settling into a pile ticks. A custom slot, such as the hand's fan, owns its
placement and moving overlay.

The opener and menu derive actions from the card's reducer-projected interactions.
`onChooseAction(route)` customizes selection for those actions. `selection={{ selected, active, toggle }}`
adds caller-owned batch selection: Shift-click or an active selection toggles the
card. The game owns which cards the batch can act on.

Concealed cards always allow inspection of their visible reverse. Their preview renders
`CardBack` with the visible back image, and never calls `renderPreview` for a
concealed card.
