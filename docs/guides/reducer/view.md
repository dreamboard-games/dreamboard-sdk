# Selected-seat view

```ts
import { model } from "./model";
export const view = model.view(({ state }) => ({
  score: state.publicState.score,
}));
```

Author one record-valued view for the selected seat. Private fields belong here only when allowed for that seat. The own key boards is reserved for manifest static geometry and collisions are rejected. Transport permits object/null, not primitive or array views. Ordinary memoize(fn) caches by object identity; it is not resolver injection. tx.emit is public display data only: the latest accepted operation’s batch is persisted, rejection preserves it, and step/cancel operations can replace it with an empty batch.

## Shared screen

Use an optional `tableView` when everyone should see the same board while the
players make private decisions on their phones. The host keeps their regular
player view. A TV consumes no player slot and never takes a turn.

```ts
const definition = model.assemble({
  initial,
  phases,
  view,
  tableView: ({ state, q }) => ({
    score: state.publicState.score,
    players: q.player.order(),
  }),
});
```

The reducer can read all state and zones. Explicitly choose public fields.
There is no selected player or seat reference map. Leave hand contents,
draft moves, hidden card IDs, private events and actions out of the result.
Return a JSON record and keep the reserved `boards` field out of it.

```ts
const source = await localSource(definition, { players: 2, seed: 1 });
const before = source.inspectTable();
source.switchSeat("player-2");
expect(source.inspectTable()).toEqual(before);
expect(Object.keys(before!.view).sort()).toEqual(["players", "score"]);
source.dispose();
```

Spectator scenario inspection uses this projection. If there is no `tableView`,
the spectator view is `null`. A host must never substitute a player's view.
See [shared display delivery](../../api/sources.md#shared-display) for live
updates, versioning and reconnects.
