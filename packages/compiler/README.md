# Dreamboard compiler

The compiler checks a Dreamboard game's source revision and emits the reducer module and the hosted UI document. Runtime compilation targets ES2022. UI compilation checks the authored UI roots, processes their stylesheets and assembles a self-contained document.

Hosted build inputs exclude `test/`. Put modules imported by the shipped reducer or UI under production source directories such as `app/`, `shared/` or `ui/`. The SDK repository's reference games use a separate local scenario workflow. Its `pnpm reference` command verifies the games against packed packages.

Pass the revision's regular files to `partitionSourceTree`, including its `rule.md` and assets. The returned tree retains UTF-8 text files and keeps binary assets available for image validation. Pass the tree and the game's installed dependency directory to `compileGameProject`.

```ts
const result = await compileGameProject({
  sourceTree: partitionSourceTree(files),
  nodeModulesDir: path.resolve(projectDirectory, "node_modules"),
  profile: "release",
});
if (result.kind === "rejected") {
  console.error(result.diagnostics);
}
```

The default evaluator executes trusted local game modules in a Node 26 subprocess with a 10-second wall-time budget covering startup and evaluation. Standard output and standard error each have a 1 MiB limit. Hosted compilers supply a `ModuleEvaluator` for their own isolated subprocess and a workspace adapter for dependency installation and native TypeScript execution.

## Checking a game

From a game Git working tree, run `pnpm install --frozen-lockfile` to install its pinned dependencies, then run
`pnpm exec dreamboard-compile check` on Node 26. It checks the preview profile
using the current working files, including new files Git would include. Use
`--json` for diagnostics with the compiler and SDK versions. A rejected game
returns exit code 1. The local evaluator executes game code in a child process.

After local checks pass, the CLI requests `https://api.dreamboard.games/api/version`
with a two-second timeout. It sends no project files, paths, credentials or
package versions. Use `--no-hosted` to skip the request entirely.

An older local SDK fails with `SDK_VERSION_OUTDATED`. Pin the SDK, compiler
and table (if used) to the reported hosted version, run `pnpm install`, then
rerun `pnpm check` and fix any compatibility errors. A newer local SDK or an
unavailable version service produces a warning and preserves local success.
The CLI never edits your dependencies. A deployment can still occur after the check.
