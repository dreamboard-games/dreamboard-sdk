# Presentation and pacing

A reducer commits a whole move at once. The UI then shows it as a short
sequence of moments with `usePresentation`, so players see the roll, the hops
and the landing instead of a jump. This guide covers how much feedback to give,
how to keep the right screen up while a moment plays, and how bots wait for it.

## Three levels of feedback

Most events need far less ceremony than it seems. Pick the lowest level that
makes the event clear.

| Level      | Use it for                                                                   | How                                                                                         |
| ---------- | ---------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------- |
| Board      | Rolls, hops, ramps, hazards, card plays, draft picks: anything routine       | Motion on the piece, a `BoardCallout` above it, a sound cue. No banner and no dimming.      |
| HUD        | Whose turn it is, scores, items                                              | Grow or glow the active seat's plate and point the camera at their piece.                   |
| Full stage | The 3–4 moments that end a round or the game, such as a race win or champion | `StageBanner variant="ribbon"` with the default `scrim="dim"`, `blocking`, `minDurationMs`. |

A game that dims the screen for every pick or roll trains players to ignore the
dimming, and the flashing makes it hard to follow what happened. Use
`scrim="soft"` or `scrim="none"` for a ribbon that should stand out without
taking over the table.

Show the motion first and let words confirm it. A callout that appears before
the piece lands reads as a spoiler; `BoardCallout` waits `delayMs` (260 ms by
default) before it pops up.

## Keep the screen and turn prompts synchronized with the moment

The live phase and active players move on as soon as the reducer commits. If the UI picks its screen from `game.phase.current` or gates prompts on `game.turn.isMyTurn` while `usePresentation` holds the previous frame, a turn handoff can briefly flash the next player's prompts against the previous player's phase. Use `phase`, `activePlayers`, and `isMyTurn` from `usePresentation` instead:

```tsx
const { view, phase, activePlayers, isMyTurn, beat, busy } = usePresentation(
  game.view,
  game.snapshot?.version,
  game.me?.id,
  planBeats,
);
const screen = phase === "draft" ? <DraftScreen /> : <RaceScreen />;
```

While the beats of a change play, `phase`, `activePlayers`, and `isMyTurn` stay aligned with the frame before the change. Set `phase` on a beat that introduces the next screen, such as a "Ready, set, go" intro, and the screen switches when that beat starts. After the last beat, `phase`, `activePlayers`, and `isMyTurn` return to the live frame together.

`busy` is true while any beat plays. Disable the viewer's own controls with `beat?.blocking` rather than `busy`, so non-blocking beats never lock input.

For high-stakes blocking banners (`StageBanner variant="ribbon"`), give players enough time to read before auto-dismissing (for example, `minDurationMs: 1200` and `durationMs: 3600` to `4500`).

## Bots wait for the presentation

`usePresentation` reports to the host whether the frame at each version is
still playing. Hosts hold a bot's move until the frame it would answer has
finished presenting, so a bot never acts in the middle of a hop or a banner,
and moves never pile up into a fast replay. The local test source does the
same: `localSource().playBotTurn()` waits until a mounted `usePresentation` is
idle. Games need no code for this beyond using `usePresentation`.

End each move with a short hold so the next turn never starts mid-motion:
`planPathBeats({ settleMs: 380 })` adds a final beat that keeps the landed
view.

## Path moves

`planPathBeats` expands a path into one beat per step. Each beat carries
`step` (its index), `remaining` (steps left after it) and, when you pass
`subject`, who is moving:

```ts
planPathBeats({
  path: next.lastMove.path,
  subject: next.lastMove.actorId,
  idPrefix: `move-${next.lastMove.id}`,
  stepMs: 260,
  settleMs: 380,
  viewAt: (spaceId) => withPiece(next, next.lastMove.actorId, spaceId),
});
```

Show `beat.remaining` as a countdown above `beat.subject`'s piece, and point
the camera at the same piece.

## Board camera and callouts

For an SVG board, wrap the drawing in `BoardCamera` inside the `<svg>`. It
eases toward `focus` at `zoom` and never shows past `bounds`. Pass `null` to
frame the whole board, for example during a race intro:

```tsx
<svg viewBox="0 0 960 540">
  <BoardCamera
    width={960}
    height={540}
    focus={busy || isPlaying ? piecePosition(subject) : null}
    bounds={{ x: 60, y: 20, width: 840, height: 540 }}
    offset={{ y: 30 }}
  >
    <Board />
    {pieces}
    {callout && (
      <BoardCallout key={callout.key} x={at.x} y={at.y} tone="bad">
        Slid back!
      </BoardCallout>
    )}
  </BoardCamera>
</svg>
```

`boardCameraTransform` returns the same translate and scale for boards drawn
some other way. Give each callout a new `key` per event so it plays again.
`BoardCallout` defaults to `durationMs={1800}` so routine outcomes stay readable,
and tones (`neutral`, `good`, `bad`, `accent`) pair light pills with dark ink in
both light and dark themes; set `--db-callout-fill`, `--db-callout-stroke` and
`--db-callout-ink` to restyle them.

When callouts are derived from a `usePresentation` beat, the next player or bot
acting would normally unmount the callout early. Pass the latest callout through
`useBoardCallouts` to decouple its lifetime from the beat queue:

```tsx
const activeCallouts = useBoardCallouts(latestCallout, { ttlMs: 2400 });
// Render each callout independently on top of the board:
{
  activeCallouts.map((c) => (
    <BoardCallout key={c.key} x={c.x} y={c.y} tone={c.tone}>
      {c.label}
    </BoardCallout>
  ));
}
```

## Rulebook typography and table-harmonized sheets

Wrap long-form rules or field guides inside a `TableSheet` or `RuleSheet` with
the `.db-prose` class to apply readable prose measure, line height, and heading
spacing (`--font-prose`, `--text-prose`, `--leading-prose`). Pass
`surface="table"` on `TableSheet` or `RuleSheet` (or `sheetSurface="table"` on
`TableStage`) so sheets on dark tables automatically adopt `--table` and
`--table-foreground` instead of rendering a stark white card. Nested `<header>`
elements inside sheet bodies are left unstyled by `TableSheet` (only the sheet's
own direct title bar uses flex row layout).

## Board game layouts and mobile zoom

`TableStage` supports three layouts:

- `layout="docked"` (default): reserves bands for opponents, hand, and action dock (best for card games).
- `layout="full-bleed"`: gives the entire screen to the arena with floating `top`, `hand`, and `footer` edges.
- `layout="board"`: pairs a bounded, non-overlapping board arena with a desktop right sidebar (`sideRail` + a permanently pinned `footer` action hearth so many seats never push dice or controls off-screen), and stacks cleanly on mobile into a compact `top` strip (with a `Details` sheet for `sideRail`), the board, and the bottom `footer` hearth.

For dense SVG boards, wrap the board artwork in `BoardViewport` for mobile 2-finger pinch-to-zoom, 1-finger pan when zoomed, zero desktop double-click zoom, and automatic post-pinch click suppression, and use `MoveHistory` inside `sideRail` for a turn-grouped history feed.

```tsx
<TableStage
  layout="board"
  sheetSurface="table"
  top={<CompactMobileBar />}
  sideRail={
    <>
      <Standings />
      <MoveHistory groups={historyGroups} />
    </>
  }
  footer={<DiceHearth />}
>
  <BoardViewport width={880} height={880}>
    {({ guardClick }) => <MyBoard guardClick={guardClick} />}
  </BoardViewport>
</TableStage>
```
