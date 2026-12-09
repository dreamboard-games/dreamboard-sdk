import {
  compileGameProject,
  partitionSourceTree,
} from "@dreamboard-games/compiler";
export function checkGame(
  nodeModulesDir: string,
  entries: { path: string; bytes: Uint8Array }[],
) {
  return compileGameProject({
    sourceTree: partitionSourceTree(entries),
    nodeModulesDir,
    profile: "preview",
  });
}
