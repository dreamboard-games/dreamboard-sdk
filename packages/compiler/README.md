# Dreamboard compiler

The compiler checks a Dreamboard game's source revision and emits the reducer module and the hosted UI document. Runtime compilation targets ES2022. UI compilation checks the authored UI roots, processes their stylesheets and assembles a self-contained document.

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

The default evaluator executes trusted local game modules in a bounded Node 26 subprocess. Hosted compilers supply a `ModuleEvaluator` for their own isolated subprocess and a workspace adapter for dependency installation and native TypeScript execution.
