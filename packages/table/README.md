# Dreamboard Table

Use `@dreamboard-games/table` to build a React interface for a Dreamboard game. Bind the table to your game once in `ui/game.ts`. The binding gives components the same zone IDs, player views and interaction keys as your reducer.

```ts
import { createTable } from "@dreamboard-games/table";
import type game from "../app/game";

export const { GameProvider, GameTable, TableZone, Hand, useGame } =
  createTable<typeof game>();
```

Wrap the UI in `<GameProvider source={source}>`. Use the SDK’s `iframeSource()` in the hosted entry or a scenario source in a local entry. Keep executable reducer imports in the local entry.

Import the compiled styles once in `ui/style.css`. If you use Tailwind, place its import first.

```css
@import "@dreamboard-games/table/styles.css";

:root {
  --table: #314e43;
  --table-foreground: #fff9ec;
}

[data-zone-id="discard"][data-host-id="table"] {
  --card-w: 5.5rem;
}
```

For an editor that renders only table regions and slots, import `@dreamboard-games/table/surface.css` to apply their geometry without loading the game controls or Tailwind styles.

## Pending actions

**Show what the player chose to do, never what the rules decided.** Bound dice, actions, card taps and board targets show pending feedback automatically. Keep the confirmed view intact. For a custom board, bind one intent type to the table, then use the hook at the board root.

```tsx
// In the game's shared table binding
type Intent = { tokenId: string; to: string };
const { GameProvider, useActionPreview } = createTable<typeof game, Intent>();

// In the board component, using the existing typed move and params
const preview = useActionPreview();
const play = preview.getSubmitHandler(move, params, { tokenId, to });
// Do highlight preview.active?.to while the command is pending.
// Don't remove a defender, change the score or advance the turn here.
```

Attach `play` to the button's `onClick`. Use `preview.submit(move, params, intent)` instead if the caller handles the result. The provider holds one preview across control unmounts. A new frame, rejection, cleared request, provider change or seat change retires it. A manual submit with no visual owner gets a generic status. Keep dice on a stable `rollKey` until the confirmed roll changes it. Use `silent` when a separate beat owns the sound.

A highlight needs no special animation logic. If a token actually moves before confirmation, keep one keyed `BoardToken` and call `preview.markDisplayed(step, remainingMs)` from its animation frame. On a matching consecutive frame, `preview.handoff` contains the displayed intent and the fourth argument to `usePresentation`'s planner identifies the request and displayed step. Match token and path before skipping started hops. Preserve remaining motion, captures, landing effects and other players' beats. See the [Ludo example](https://github.com/dreamboard-games/dreamboard-sdk/tree/main/examples/reference-games/ludo/ui).

## Choose a layout

**Tier 1: Standard table.** Start with `GameTable`. Choose displays for manifest zones and use its slots to add status, turn controls, actions, a footer, or custom player and zone renderers.

```tsx
import { GameTable } from "./game";

export function App() {
  return (
    <GameTable
      layout={{ deck: { display: "pile" }, hand: { display: "hand" } }}
    />
  );
}
```

When customizing a zone with `TableZone`, use `renderPreview` to draw its inspected face separately from `renderCard`. This lets you show clean artwork during inspection while the table face reflects playability.

**Tier 2: Custom tabletop arrangement.** Use `TableLayout`, `TableBand`, `TableSlot` and `TableDock` for a different seating or lane arrangement. For a tile per player, the existing tile surface can be passed directly to the surface slot.

```tsx
import { TileTableSurface } from "@dreamboard-games/table";
import { GameTable } from "./game";

export function App() {
  return <GameTable surface={TileTableSurface} />;
}
```

**Tier 3: Bespoke screen.** Combine game UI with bound controls such as `Hand`, `CardRow`, `CardPile`, `DrawPile`, `DropArea` and `CardControl`. The controls retain card gestures, touch browsing, keyboard actions and preview focus handling in custom layouts. This example displays the viewer’s own hand.

```tsx
import { Card, CardBack } from "@dreamboard-games/table";
import { Hand, useGame } from "./game";

export function PlayerHand() {
  const me = useGame((game) => game.me);
  if (!me) return null;
  return (
    <Hand
      zoneId="hand"
      hostId={me.id}
      renderCard={(card, state) =>
        card.hidden ? <CardBack /> : <Card state={state}>{card.view.name}</Card>
      }
    />
  );
}
```

Use `[data-phase]` on the table, `[data-zone-id]`, `[data-host-id]` and `[data-display]` on zones, and `[data-card-type]` and `[data-card-state]` on cards. Card states are `idle`, `eligible`, `selected` and `dimmed`. Set theme tokens on `:root` so menus, preview portals and Browse sheets inherit them. Tokens include `--table`, `--table-foreground`, `--table-line`, `--turn`, `--recess`, `--brand`, `--playable`, `--card-w`, `--card-w-hand` and `--card-back`.

The `@dreamboard-games/table/free-play` entrypoint supplies manual tabletop actions and UI slots for games that allow players to move pieces directly. A game can combine manual actions with its own rules in the same phase.

Read the [component reference](https://github.com/dreamboard-games/dreamboard-sdk/tree/main/docs/table) for gesture behavior, props and styling. The [reference games](https://github.com/dreamboard-games/dreamboard-sdk/tree/main/examples/reference-games) show a cross-track Ludo board with tactile dice and tokens, a trick-taking hand, and a hex board with typed placement targets.

## Share the top row with Playtest controls

On hosts that support floating controls, a docked `TableStage` with a `top` header, `TutorialOverlay`, and `RuleSheet` automatically leave room for the host's two 44 × 44 px top corners (Studio/mute in play, mute/close in tutorials and visual rules). Put your headings and buttons in `top`. Full-bleed stages and screens without a header keep the separate host row by default.

If a custom overlay needs either corner, set `:root { --db-host-controls: row; }` in your stylesheet. An explicit `--db-host-controls: corners` declaration means your game handles both corners itself using `--db-host-inset-top`. Test the busiest header and every overlay on a narrow phone.

## Browseable card inspection and directional swipes

Use `CardReaderSheet` to let players tap any card, read it enlarged inside `TableSheet`, step through sibling cards with arrows or keyboard keys, and optionally trigger one action. Use `useCardSwipe` with `CardSwipeGhost` for target-free vertical card swipes (such as staging into a local tray, opening a review tray, or swiping up to play on mobile) while preserving clean taps for inspection; pass `cardId` to `CardSwipeGhost` so `CardFlightLayer` launches directly from the release spot while submitted plays settle.

## Keep controls still during a turn

Keep the same `ActionDock` mounted when an action is pending. Disable the
button or change its contents while the move resolves. For a custom `TableDock`,
reserve space for controls that disappear. By default the controls size to
their contents. Both minimums allow larger content to grow.

```css
.race {
  --db-player-bar-min-height: 4rem; /* controls above the hand */
  --db-turn-controls-min-width: 8rem; /* controls beside the hand */
}
```

When testing a roll or a card play, sample the dock's bounding rectangle on each
animation frame from press through settlement. Check the stationary dock, leaving
the animated pieces free to move. Checking only the two endpoints misses a
collapsed row that returns before the animation ends.

`TutorialOverlay` uses the chapter name by default. Set `labels.heading` for a
custom heading. When a host supplies Close, pass `showSkip={false}`. The host
can reserve its corner with `--db-host-close-inset` on the frame root.

## Localize table controls

Table controls default to English. Wrap your table in `TableLocaleProvider` to display Dreamboard controls, dialogs, and accessible labels in Japanese. Pass the viewer's locale separately to `describeFreePlayMove` when announcing the latest move.

```tsx
import { TableLocaleProvider } from "@dreamboard-games/table";
import { describeFreePlayMove } from "@dreamboard-games/table/free-play";

// Inside your game provider, where the game and viewer locale are available.
<TableLocaleProvider
  locale={locale}
  freePlayActions={{ "playing.take": "draw", "playing.move": "move" }}
  interactionLabels={{ "playing.buy": locale === "ja" ? "購入" : "Buy" }}
>
  <GameTable
    status={describeFreePlayMove(game.view, game.players.getAll(), locale)}
  />
</TableLocaleProvider>;
```

Use `freePlayActions` to match your full interaction keys to the `freePlayTools` methods that built them. The table uses those bindings to translate tool labels and generated seat choices. Use `interactionLabels` for localized labels owned by your game. Provide your own translations for authored content and shortcut descriptions. Set the document language from the same viewer locale when hosting the table on its own page.

## Manual table actions

Import `freePlayTools` from `@dreamboard-games/table/free-play` in the reducer. Each method builds one interaction. The phase owns its name, registration and rules.

```ts
const manual = freePlayTools(playing);
const interactions = {
  play: manual.playCard({ from: "hand", to: "table", where: followSuit }),
  reorder: manual.reorder({ zones: ["hand", "table"] }),
  shuffle: manual.shuffle({ zones: ["deck"] }),
};
```

The SDK applies the `where` predicate to seat choices and submitted plays. A single reorder interaction covers all listed zones. Each card stays in its original zone and host. A sandbox phase can register `manual.move({ zones: ["hand", "table", "deck"] })` for unrestricted moves across those zones. Leaving that action out keeps the play rule authoritative.

To let a sandbox player drop one incoming card between two others, register `place: manual.place({ from: ["hand", "table"], to: ["table"] })` and pass `insert: "sandbox.place"` in the destination's `freePlayZoneProps` bindings. The chosen position must be in a zone the player can access and that accepts the card set. The zone's primary game action takes priority when eligible. Group drops use the whole-zone move binding. The card menu omits the configured drag-only reorder and insert actions.

To deal from a shared pile, register `deal: manual.deal({ from: ["deck"], to: "hand" })` and put `<FreePlayDealButton interaction="playing.deal" source="deck" />` in the deck’s `draw.menu`. The acting player chooses how many cards each seat receives. One action deals complete rounds in seating order and leaves the remaining cards in the pile.

To track +1/+1, loyalty or charge counters on a card, register `addCounter: manual.addCounter({ zones })` and `removeCounter: manual.removeCounter({ zones })`. Each card holds one general count, separate from damage. `increaseCounter` and `decreaseCounter` change player resources instead.

To let players make token copies, add `freePlayCopyCards` to the manifest's `cardSets` and register `createCopy: manual.createCopy({ zones })` and `removeCopy: manual.removeCopy({ zones })`. The set holds 100 blank cards that start outside every zone, so players never see the unused ones. A copy takes a face-up public card's name, text and images, but none of its markers, properties or card slots. A zone with `allowedCardSetIds` must also list `freePlayCopyCards.id`. When all 100 are in use, the table asks the player to remove one. In a typed manifest, replace the set's JSON schema: `{ ...freePlayCopyCards, cardSchema: z.object({}) }`.

To let a player look at the top of a deck in private, register `lookAtTop: manual.lookAtTop({ zones: ["deck"] })`, `placeLookedCard: manual.placeLookedCard({ discard: "discard" })` and `finishLooking: manual.finishLooking()`. Put `<FreePlayLookButton interaction="playing.lookAtTop" source="deck" />` in the deck's `draw.menu` and `<FreePlayLookDialog />` in `GameTable.footer`. These tools need the `freePlay` state and view described next. For searches, register `searchDeck: manual.searchDeck({ zones: ["deck"] })`, `takeSearchedCard: manual.takeSearchedCard({ to: "hand" })` and `finishSearching: manual.finishSearching()`, and add `<FreePlaySearchButton interaction="playing.searchDeck" source="deck" />` to the menu. The same dialog lists the deck by name, and the deck is shuffled afterwards unless the player turns that off. Only the looking player's view carries the faces. Everyone else sees a magnifier on the deck with that player's name and the number of cards. The deck is never locked: drawing a card removes it from the look, and shuffling the deck ends it.

For marker badges and last moves, compose `freePlayStateSchema(contract)` into the hidden state, initialize it with `initialFreePlayState()`, and project `freePlayView` from the game's view. The helpers own `hidden.freePlay`. The same package entry exports `FreePlaySeat`, `FreePlayCardFace`, `FreePlaySelectionBar`, and `freePlayZoneProps` for the table's UI slots. Reducer-only named imports tree-shake the UI. Import `@dreamboard-games/table/free-play.css` in the UI stylesheet and set `className="db-free-play"` on `GameTable` for manual eligibility styling.

Pass the same zone `layout` to `FreePlaySeat` and `GameTable` to count each opponent’s hands. A seat displays its visible resource balances with their authored names and icons. Supply `status={describeFreePlayMove(game.view, game.players.getAll())}` to announce the most recent move visible to the viewer.
A zone built with `freePlayZoneProps` keeps its manual actions available alongside the reason a rule action is blocked. Override `TableZone.isPrimaryCardAction` when your game gives a manual tool a custom action name.

## Card action icon credits

The toolbar icons were redrawn as simplified, single-color outlines on Lucide’s 24-unit grid.

- Draw adapts [Card Draw by Faithtoken](https://game-icons.net/1x1/faithtoken/card-draw.html), Discard adapts [Card Discard by Faithtoken](https://game-icons.net/1x1/faithtoken/card-discard.html), and Deal adapts [Poker Hand by Lorc](https://game-icons.net/1x1/lorc/poker-hand.html). The originals are from Game-icons.net under [CC BY 3.0](https://creativecommons.org/licenses/by/3.0/).
- Shuffle, Flip, Send to back and Return to hand adapt `cards_shuffle`, `card_flip`, `cards_under` and `cards_return` from [Kenney’s Board Game Icons](https://kenney.nl/assets/board-game-icons) under [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/).

## License

`@dreamboard-games/table` is licensed under the **PolyForm Shield License 1.0.0** ([LICENSE.md](https://github.com/dreamboard-games/dreamboard-sdk/blob/main/LICENSE.md)). It is source-available and free to use for building, modifying, and shipping your own board games and card games (commercial or personal), subject to a non-compete clause covering competing game authoring, publishing, hosting, play, or platform products.

### Dice feedback

Give `Dice` a new `rollKey` on a confirmed roll. One unlocked die drives the
pool's tactile contacts alongside the toss. Use `haptics={false}` for another
player's dice to keep the audio. A custom roll button can play a single
`game.feedback.play("button.tap", "tick")` when pressed. Leave the roll
presentation beat's haptic unset so it doesn't duplicate the impacts.
