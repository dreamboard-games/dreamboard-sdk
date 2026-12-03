# Actions

Use `Actions` from the game’s [table binding](game-provider.md).

`Actions` requires a typed interaction key and optional className. It renders current Submit/Continue, server Cancel when canCancel, and local Reset selection. Global request/connection state disables handlers consistently. Rejected cancel results and transport failures go to the instance onError callback.
