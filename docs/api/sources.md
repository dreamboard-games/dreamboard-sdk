# Sources

<!-- api: root iframeSource -->
<!-- api: root hostSource -->
<!-- api: root staticSource -->
<!-- api: root tableSource -->
<!-- api: root TableFrame -->
<!-- api: root TableFrameSchema -->
<!-- api: root TableSnapshot -->
<!-- api: root TableViewOf -->
<!-- api: root SourceState -->
<!-- api: root SourceRequest -->
<!-- api: root SourceSnapshot -->
<!-- api: root SubmitResult -->
<!-- api: testing localSource -->
<!-- api: testing runBotGame -->
<!-- api: testing scenarioSource -->
<!-- api: testing createTestSource -->
<!-- api: testing LocalCheckpoint -->

| Entry   | Source                                                              | Purpose                                      |
| ------- | ------------------------------------------------------------------- | -------------------------------------------- |
| root    | `iframeSource({ timeoutMs?, followHostSeat? })`                     | Parent-window host channel                   |
| root    | `hostSource({ url, session, playerId, getCredential, timeoutMs? })` | Canonical websocket host                     |
| root    | `staticSource(snapshot)`                                            | Validated read-only selected-seat frame      |
| root    | `tableSource<Game>(sessionId)`                                      | Read-only public table frames                |
| testing | `localSource(definition, options)`                                  | Local authoritative reducer                  |
| testing | `scenarioSource(definition, scenario, { at, as })`                  | Named scenario checkpoint                    |
| testing | `createTestSource(snapshot)`                                        | Deterministic request/frame ordering fixture |

## Shared display

A [table view](../guides/reducer/view.md) is opt-in. A host calls
`bundle.projectTable({ state, referenceBasis })` on committed state if the method
exists. The returned `TableFrame` contains only `basis: { sessionId, version }`
and the game's public `view`. Send that frame on its own. Do not send the
checkpoint, command history, player credential or a seat snapshot to the display.

```ts
import { tableSource } from "@dreamboard-games/sdk";
import type definition from "../app/game";

const table = tableSource<typeof definition>(sessionId);
const subscription = table.store.subscribe(() => {
  const snapshot = table.store.get();
  if (snapshot) renderTable(snapshot.view);
});
table.receive(frame);
// On unmount
subscription.unsubscribe();
```

The initial snapshot is `null`. Each `receive` validates the envelope with
`TableFrameSchema` and rejects malformed or cross-session frames. A newer
version replaces the whole snapshot, including after a reconnect. Older and
duplicate deliveries have no effect. Pair the display with the same game build
as its producer. `TableSnapshot<Game>` preserves the inferred `TableViewOf<Game>`
fields at compile time. The wire schema validates JSON, and the author determines
which values may be shown. There is no command or seat-switching API.

### In an authored game

Use one UI bundle for the usual table, phone and TV. Register a table renderer
on the existing source. A host that sees `supportsTable` can offer a controller
layout on any playable seat and launch a separate, read-only display.

```ts
const source = iframeSource<typeof definition>({
  onTableFrame({ view }, players) {
    renderDisplay(view, players, source.resolveAsset);
  },
  onPresentationChange({ mode }) {
    if (mode !== "display") renderSeat(source, mode);
  },
});
```

The host initializes the TV with `mode: "display"`, public player names and
artwork, then sends `{ type: "gameplay.table-frame", frame }` payloads. The
renderer gets the latest complete snapshot even when joining midway. Animate
changes between consecutive frames. A first frame, a reload or a gap in
versions should show the current board quietly.

A phone in `"controller"` mode receives ordinary seat frames. It can use the
same hand, card controls and action dock as `"play"`. Changing the layout
does not grant a seat. The display and seat channels cannot swap roles during
their lifetimes. The host must separately authorize the display and restrict
its connection to public frames.

## Seat sources

Hosts may add `assets` to the `runtime.init` session: image `Blob`s keyed by
manifest path. Sources turn them into object URLs once, replace matching card
`frontImage`/`backImage`, tile `frontImage`, and `frame.view` `assets/...` paths
in every frame, expose them through `resolveAsset` / `useGame().assets`, and
revoke the URLs on close.

`SourceState` is a union tagged by `connection`: `connecting`, `ready`,
`recovering`, `failed`, or `closed`. Ready requires a snapshot; recovery and
terminal states retain any last snapshot. Failed requires a diagnostic `failure`;
other states have `failure: null`. Connecting and terminal states have no request.
`SourceRequest` exposes `clientActionId` before transport delivery and allows one pending submit/cancel per source. A snapshot contains
`me`, `players`, basis-free `frame`, `version`, and optional `causedBy` (the originating client action ID). Sources expose a subscribable
store and dispose. Command sources provide submit/cancel; their transport details
remain private. `SubmitResult` discriminates accepted from rejection; exceptions
are not the only failure path.

Local sources expose `switchSeat(playerId)`, `playBotTurn(strategyId)`, `checkpoint`, `restore(unknown)`,
`inspect`, `explore({ maxEvaluations })`, and typed `apply(command)`. `runBotGame(definition, { bundle, strategies, seed, maxSteps? })` drives a full or bounded bot match on a local source and detects stalls and repeated-state loops. Checkpoints
contain hidden authoritative state and are strictly local developer data. Restore
validates before mutation and publishes a fresh revision. A provider or instance
owns its source: do not share one source between independently owned instances.

Iframe sources pin their first seat by default. A trusted local pass-and-play UI
may use `iframeSource({ followHostSeat: true })` to accept host-selected seats
within the same session. A change retires pending commands from the previous
seat and publishes the new perspective without reconnecting. Unknown seats,
other sessions, and unrelated host channels remain rejected. Hosts must still
replace authored/private UI lifetimes when they require seat isolation.

Protocol 11 frames carry canonical `players` IDs in reducer seat/turn order.
Initialization supplies a partial list of fixed display metadata, not membership.
Missing names use `Player N`; missing colors use `playerSeatColor(index)` from
`PLAYER_SEAT_COLORS`. Resolved names and colors stay fixed for the source lifetime.

A repeated session/perspective/version reuses the snapshot object while still
processing delivery acknowledgements and recovery. A `session.snapshot` or
iframe `gameplay.frame` envelope may carry `acknowledgedClientActionId`: the
identified action durably committed and its commit is covered by the accompanying
frame. Applying that delivery clears the matching request and resolves success,
even when the frame version is unchanged. `causedBy` is presentation-only and
never acknowledges a request or changes `GameplayBasis` authority equality.

Only rejected interactions use `interaction.result` messages. Resume carries one
optional `pendingClientActionId`; recovery retransmits the exact original command
and ID. Servers deduplicate before stale-basis validation and acknowledge committed
retries with current state, preserving that state's actual cause. Missing
acknowledgment means unconfirmed, not rejected. A connection admits one pending
interaction; independent sources use independent connections.
