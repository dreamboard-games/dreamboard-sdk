# Gestures and drop areas

```tsx
import { createPortal } from "react-dom";
import { useCardGesture, useDragOverlay, useDropArea, useGame } from "./game";

function HandCard({ cardId }: { cardId: string }) {
  const card = useGame((game) => game.cards.get(cardId));
  const gesture = useCardGesture(cardId, { drag: {} });
  return (
    <button {...card.getProps()} {...gesture.props}>
      {cardId}
    </button>
  );
}

function DiscardPile() {
  const area = useDropArea({ interaction: "play.discard" });
  return <section {...area.props} aria-label="Discard pile" />;
}

function DraggedCard() {
  const overlay = useDragOverlay();
  return overlay
    ? createPortal(<div ref={overlay.ref}>{overlay.cardId}</div>, document.body)
    : null;
}
```

The SDK provides behavior, not layout. Hooks classify presses, route drops and
report state; the game decides where hands, piles and boards sit and how cards
look and move. Enable `dragFeature` for dragging; tap, hold and Alt/Option inspection work
without it.

## One press, four outcomes

`useCardGesture(cardId, { drag })` returns `props` for the card's own control.
Spread them after the card's selection props. A press becomes:

| Outcome | Mouse                                            | Touch or pen                               |
| ------- | ------------------------------------------------ | ------------------------------------------ |
| Tap     | Release without moving: the native click selects | The same                                   |
| Inspect | Hold Alt/Option over the card (`hover`)          | Hold still for 350 ms (`hold`)             |
| Drag    | Move 8 px in any direction                       | Move 8 px up or down                       |
| Browse  | —                                                | Move sideways; native scrolling takes over |

Cards use `touch-action: pan-x`, so a sideways swipe scrolls their container
natively. A row that fits uses `useCardRow` instead. A card drags only when it
has somewhere to land; otherwise the press browses. The
click the browser fires after a hold, drag or browse is not a selection. Keyboard
activation always clicks. `inspecting` and `data-inspecting` tell the game to
show a preview; haptics and preview presentation are the game's choice.
`GESTURE_THRESHOLDS` holds the timings, and `createGestureRecognizer` is the
framework-free classifier the hook uses.

## Rows that fit

`useCardRow(cardAt)` marks a row of cards that never scrolls, such as a hand.
Spread its `props` on the element holding the cards. `cardAt(point)` names the
card whose resting place is under a viewport point, or `null` off the row. A
finger pressed on one of the row's cards slides along it: the card under the
finger becomes active, as a hovered card does for a mouse; lifting there clicks
it, and turning up or down drags it. Answering from resting places rather than
the raised face keeps each card one strip's travel from the next. A tap clicks the
card the finger pressed, even if the row moves before the browser's own click.
Holds and straight vertical drags work as on any card.

## Where a card lands

`useDropArea(binding)` returns `props` for the element a card can land on, plus
`isEligible` and `isOver`. The browser's own hit testing finds the area under the
pointer, so transformed, rotated and SVG areas need no geometry. A binding is
either a board `DropTarget` from `game.drag.getDropTargets()` or an interaction:

- An interaction with a board input lands only on the board. The table framework’s
  `BoardTargets` binds each space, edge and vertex to its target.
- An interaction without a board input lands on an area bound to it, such as
  `{ interaction: "play.discard" }`. Dropping adds the card to the interaction's
  card input, then submits when the interaction commits automatically. A
  many-card input never toggles a dropped card back out. Name `input` when the
  interaction has two card inputs.
- Binding `params`, such as `{ interaction: "play.move", params: { destination } }`,
  completes the drop and submits it immediately when ready. The card input contains
  only the dragged card or selected group, replacing any earlier draft selection.
  A many-card input receives an array even when only one card is dragged.
- An interaction with a position input lands on an insertion point. Bind the
  area to a function of the dragged point, such as
  `useDropArea(({ x }) => ({ interaction: "play.reorder", position: { zoneId, hostId, index: indexAt(x) } }))`.
  The gesture reads it at every move and at release, so the drop always names
  the point under the card; dropping submits the card and the point together.
  Such an area is eligible and over while the card is over a point it offers.

`data-drop-target` marks eligible areas during a drag and `data-drop-over` marks
the one the card would land on. A release outside every area changes nothing. A
new frame, seat or source cancels the drag.

### Snapping

Rectangular areas also catch a card the pointer has not reached, measured as
far as their scrolling ancestors show them:

- **Piles.** Mark the card-sized box a dropped card shows in with
  `data-drop-landing="slot"`, as the table framework’s `Pile` does with its stack. A
  card whose centre comes near the slot snaps into it, sized to it, and stays
  until pulled well clear; between two piles it passes to the other only when
  clearly closer. A pointer over the pile's label also lands on it.
- **Zones.** Other areas take a card under the pointer, a card that covers a
  third of them, or one the pointer nearly reaches. Pulled out over empty
  table, the card is held inside the zone's edge, giving a little toward the
  pointer, until most of it is clear. Mark an insertion gap with
  `data-drop-landing="gap"` and the card takes that gap's size.

A finger reaches further than a mouse. The innermost covered zone wins over
the zones around it. SVG and transformed board targets keep the browser's own
hit testing. Dragging near the edge of a scroller the pointer has been well
inside scrolls it, so lifting a card out of a hand does not scroll the table
it crosses. The area a card would land on is announced through a polite
status region, by its `aria-label`.

## The dragged card

`useDragOverlay()` returns the dragged `cardId` and a `ref`. Attach the ref to a
copy of the card, usually portalled to `document.body`; it is positioned fixed
and follows the pointer without rendering on each move. It moves into a pile's
slot or holds at a zone's edge by itself, gliding over about 150 ms rather than
jumping; with reduced motion it jumps. `fit` says how to draw the copy where it
would land: `scale` is the landing box's width relative to the picked-up
card's layout width, `snapped` is true in a pile's slot, and `concealed` is
true over a zone that would hide the card, so the copy can show its back.
`fit.scale` is null until the card has been over a landing box, and between
areas it keeps the last one's. After a drop that
submitted a move, `settling` stays true until the authoritative frame arrives,
so the copy can animate into its new place instead of snapping back. `target`
is where the card lands if dropped now, and it stays the dropped target while
settling, so a hand can hold the gap it opened. The original card carries
`data-dragging` meanwhile.

Keyboard players do not drag. They select the card and then its destination,
through the card's own button, the interaction form or the board's target
buttons.

Use `{ drag: false }` for inspection-only controls such as table cards. Use `{ drag: {} }` to discover eligible drop routes, or put `interaction` and `input` inside `drag` to restrict them. Drag support is explicit; hover and hold inspection remain available when dragging is disabled.

## Pending zone landings

A submitted zone drop lands immediately in the SDK's presentation layer. This
behavior is automatic when the destination has a position input or registers
its zone and disclosure policy:

```tsx
const area = useDropArea(
  { interaction: "play.move", params: { destination } },
  { zone: { zoneId, hostId }, visibility: zone.visibility },
);
const { cards, count, arrivingIds } = useZonePresentation(zoneId, hostId);
```

Use the manifest's existing visibility (`public`, `ownerOnly`, or `hidden`).
The default landing index is the end; a pile whose top is first can supply
`index: 0`. A position input supplies its own canonical index and zone. Without
explicit disclosure metadata, a same-zone position drop retains its face;
an incoming card stays concealed until the authoritative frame arrives.

`useZonePresentation` removes departing cards, inserts incoming cards in drag
selection order, and adjusts the displayed count. An optional `{ order }` uses
an authored display order, such as the hand's local sort. `arrivingIds` marks
new authoritative arrivals, excluding confirmed provisional cards and rejected
returns. `useCardPresentation(cardId)` supplies the card, `isPending`, and its
presentation `hidden` state. The card's own location, the snapshot, and
`game.zones` remain authoritative.

`useCardGesture().isPending` blocks another press on a submitted card. The
framework’s `Hand`, `CardControl`, and `DrawPile` consume these hooks by default;
there is no per-card preview flag. Custom renderers use the same hooks and render
a back when the presentation is hidden. The table framework’s `DropArea` accepts the
same `zone`, `visibility`, and `index` metadata as props.

The landing survives unrelated frames. A matching snapshot acknowledgment,
matching `causedBy`, or visible source cards leaving their original zones retires
the overlay and provisional placement without another arrival. Concealed
positional IDs are never used to infer a move. Presentation can therefore retire
before acknowledgment; the request still blocks new actions until acknowledged.
Rejection restores the source.
Seat changes, source replacement, and disposal discard retained pending faces. A
non-zone interaction continues to use its pointer overlay while settling;
`useDragOverlay().landing` is null in that case. Render a moving overlay while
`!overlay.settling || !overlay.landing`; a registered pending zone already
renders the landing itself.

The table binding includes `useZonePresentation` and `useCardPresentation`. Draw flights remain face down until their authoritative
arrival and use the same registered hand geometry and reduced-motion policy.
