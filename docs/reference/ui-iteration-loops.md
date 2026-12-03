# UI iteration loops

```sh
pnpm ui dev --game hearts
pnpm ui storybook
pnpm ui test --game hearts
```

Use a real local/scenario source for gameplay. The dev URL selects scenario, at
checkpoint and as player ID. Storybook covers pure components and every named
scenario checkpoint. `pnpm ui test` runs the Storybook gesture proofs and both desktop/touch game browser suites.

`pnpm ui dev` and `pnpm ui storybook` build the SDK and table packages, then watch their public entrypoints. The launcher stops both watchers and the UI server when a child exits or the process is interrupted.
`pnpm ui test` remains a finite verification run.

Hosted UI modules contain no executable game imports. Local checkpoints contain
private state, so they belong only in developer tooling. Browser tests click
actual controls and inspect canonical selected-seat frames; old Workbench tapes,
digests and fixture compilation have been removed.
