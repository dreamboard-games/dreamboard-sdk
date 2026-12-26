# Sources

<!-- api: root iframeSource -->
<!-- api: root hostSource -->
<!-- api: root staticSource -->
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
| testing | `localSource(definition, options)`                                  | Local authoritative reducer                  |
| testing | `scenarioSource(definition, scenario, { at, as })`                  | Named scenario checkpoint                    |
| testing | `createTestSource(snapshot)`                                        | Deterministic request/frame ordering fixture |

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

By default, `source.playBotTurn(strategyId)` acts for the selected seat.
Use `source.playBotTurn(strategyId, { playerId: "player-2" })` to play from
another seat's view while keeping the current hand on screen. The bot waits
for any mounted presentation to finish. If the viewer switches seats, restores
a checkpoint, or advances the game while the bot waits, the call returns
`null` without playing.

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
