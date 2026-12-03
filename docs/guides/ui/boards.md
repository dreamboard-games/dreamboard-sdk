# Boards

```ts
import {
  createGameInstance,
  iframeSource,
  boardFeature,
} from "@dreamboard-games/sdk";
export const game = createGameInstance<unknown>()({
  source: iframeSource(),
  features: (core, context) => ({ board: boardFeature(core, context) }),
});
export const boards = game.boards.getAll();
```

Boards exist only with boardFeature enabled. Layout and hit testing use the
current seat's projected topology from the flat `frame.view.boards` map. There is
no separate static-board cache to merge into it. Board controls route through
current canonical inputs, preserving runtime board identity. All boards expose
semantic `spaces`; hex and square boards also have layout support. The table framework
owns SVG rendering, touch areas and converting browser pixels into layout coordinates.

Tiled cells use opaque `SeatSpaceRef` IDs and name their visible tile through
`tileRef: SeatTileRef`. References belong to the issuing seat and frame; an accepted
commit or restore replaces them. Use the current projected cell IDs and do not
derive them from coordinates or authoritative tile IDs. World edge and vertex IDs belong to the
exact runtime board instance. Headless geometry never reads authoritative tile
inventory or infers missing cells from authored definitions.

With your authored game type bound to the instance, board and space IDs are
checked together. Required lookups return values directly and throw when missing;
use `find` for an optional lookup (for example before the first frame arrives).

```ts
const board = game.boards
  .getAll()
  .find(
    (board) =>
      board.data.baseId === "mat" && board.data.playerId === game.me?.id,
  );
if (board) {
  const space = board.spaces.get("slot");
  space.getSelectHandler({ interaction: "play.place" })();
}
```

Each space exposes `id`, typed `data`, its owning `board`, selection state, and
`getTargetProps()` for native controls. No geometry is needed for a generic board.
`board.getLayout({ hexSize: 40 }).getSpaces()` reuses those semantic controls and adds geometry.
Retained spaces capture their state; selection handlers recheck current eligibility
and ignore a replaced source or seat. Pass `input` alongside `interaction` when
more than one input in the interaction accepts the same target.

For `phase.inputs.board.playerSpace({ boardId: "mat" })`, the authored `boardId`
selects a board family. Each eligible value is `{ boardId, spaceId: "slot" }`,
where `boardId` is the canonical runtime instance ID from the board collection.
A single input submits that pair; `many(...)` submits an array of pairs. A scalar
space ID or the old `{ boardId: base, playerId, spaceId }` shape is rejected.
Spaces with the same name on different players' boards remain independently
selectable. The authored `where` predicate decides whether an opponent's space
is eligible.

Ordinary board inputs keep scalar element IDs because their domain already fixes
one runtime board. Retained layout snapshots keep their captured selection state,
while their handlers check current eligibility before selecting.

`game.drag.getDropTargets()` exposes the same distinction through `valueKind`:
`"board-id"` has a scalar `value` and runtime `boardId`; `"board-space"` has a
complete `{ boardId, spaceId }` value. Each target also carries `interactionKey`,
`cardInputKey`, and `inputKey`, so a drop updates the exact card and destination
inputs atomically. Pass the returned target to `setDropTarget` unchanged.

Runtime instance IDs are opaque to UI code. Use IDs from projected boards or
eligible targets, and compare them directly. Do not join a board base and player
string or parse an ID to infer current ownership. A canonical ID can still name
an instance absent from the current session.

This is a hard cut in the interaction wire schema. Producers, UI hosts, custom
source fixtures, and SDK consumers must adopt the same exact published SDK
version together. Remove `"player-board-space"` domains and player-bearing target
values before deployment; publishing the SDK alone does not complete downstream
adoption.

## Tile rendering

`board.getLayout({ hexSize: 40 }).getTiles()` returns the current seat's placed
tile presentations. Each tile exposes its opaque `ref`, discriminated `data`,
`outlines`, `center`, `anchor`, `rotationDegrees`, and visible `spaceIds`.
Outlines are closed boundary loops; disconnected islands and holes are valid.
Render filled paths with `fillRule="evenodd"`. Rotate tile artwork around
`anchor`; outlines already include placement rotation.

Concealed tiles contribute only their independently public footprint to layout
bounds. They have no visible space IDs and do not create cells, edges, vertices,
hit-test targets or drop controls. Their layout data has no selection methods;
use the dedicated tile input for inventory selection.

The table framework’s `BoardTargets` accepts `renderTile` and `tileProps` beneath the
space layer. Both are optional. Use `targetLabel` for game-specific accessible
space, edge and vertex names; defaults use public space names and element
ordinals. Opaque reference strings are never the default spoken label.
