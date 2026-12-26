# Publishing checklist

The `Release` GitHub Actions workflow is the supported publisher for
`@dreamboard-games/sdk`, `@dreamboard-games/table` and `@dreamboard-games/compiler`. The packages share a version. The workflow publishes each verified archive with npm Trusted Publishing.

## 0.5.0 candidate

Include the pending control feedback and typed custom preview binding in
the same 0.5.0 candidate. Before dispatch, check that the table declaration
exports `useActionPreview` on the result of `createTable` and that the
[Ludo tests](../examples/reference-games/ludo/test/browser/feedback.spec.ts)
pass for both immediate and delayed confirmation. The controlled latency
comparison is opt-in. From `examples/reference-games/ludo` run
`LUDO_SAMPLES=100 pnpm exec playwright test latency --project=desktop`.
Record the first feedback and confirmed display percentiles separately.

Verify Hearts, Stormtrail, Ludo and the starter against the **same** packed
candidate with `pnpm release:verify`. Their workspace dependencies resolve to
the package set being tested. After publication, downstream games can pin
all three packages to exactly `0.5.0`, regenerate their lockfiles and rebuild.
An existing room retains its original UI.

## Prepare the version

Use a package version whose suffix selects the intended npm tag:

| Version         | npm tag  |
| --------------- | -------- |
| `x.y.z-alpha.n` | `alpha`  |
| `x.y.z-beta.n`  | `beta`   |
| `x.y.z`         | `latest` |

Run the local gates from a clean checkout:

```sh
pnpm install --frozen-lockfile
pnpm release:verify
pnpm ui test
git status --short
```

`pnpm release:verify` packs all three packages, checks their public exports and verifies the reference games against those same archives. The candidate directory holds the three tarballs and `build/release/candidate/candidate.json`. Its ordered `packages` entries record each name, version, file and SHA-512 integrity. Run `pnpm ui test` for browser coverage.

## Publish

Before dispatching the workflow, confirm the intended commit, version, and npm
state:

```sh
git rev-parse HEAD
SDK_VERSION="$(node -p "require('./packages/sdk/package.json').version")"
for package in sdk table compiler; do
  npm view "@dreamboard-games/$package@$SDK_VERSION" version --registry=https://registry.npmjs.org/ || true
done
```

Dispatch the workflow from the default branch at the intended commit and
version. It verifies the checkout, uploads the candidate, and publishes the
verified tarballs with provenance.

If publishing fails, use GitHub's **Re-run failed jobs** action. The resumed
job reuses the uploaded candidate and classifies the registry state:

- an unpublished version is published;
- a version with matching integrity is already complete;
- a version with different integrity fails without changing npm.

A fresh workflow run creates a fresh candidate and is not the recovery path.

## Verify and repin

After publication:

```sh
SDK_VERSION="$(node -p "require('./packages/sdk/package.json').version")"
for package in sdk table compiler; do
  npm view "@dreamboard-games/$package@$SDK_VERSION" version dist.integrity
  npm view "@dreamboard-games/$package" dist-tags --json
done
pnpm reference
```

Reference games consume the SDK as workspace packages; they need no release pin.
Downstream repositories must pin the published SDK version with their owning
repin command and run their installed-package gates. If rollback is necessary,
move the npm tag to a known-good published version; do not delete a published
version.

## Trusted Publishing setup

Configure all three packages for the repository's `release.yml` workflow and
`release` environment:

```sh
for package in sdk table compiler; do
  npm trust github "@dreamboard-games/$package" \
  --repo dreamboard-games/dreamboard-sdk \
  --file release.yml \
  --environment release \
  --allow-publish
done
```

The publish job requests GitHub OIDC with `id-token: write` and uses Node 24.
Keep npm publish tokens out of repository secrets.
