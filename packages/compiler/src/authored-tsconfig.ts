import { API, type RawCompilerOptions } from "typescript-native/async";
import { serverFS } from "typescript-native/fs";
import fs from "node:fs";
import path from "node:path";
import type { PreparedCompilerWorkspace } from "./workspace.js";

function inside(root: string, file: string): boolean {
  const relative = path.relative(root, file);
  return (
    relative !== ".." &&
    !relative.startsWith(`..${path.sep}`) &&
    !path.isAbsolute(relative)
  );
}

/** Authored configuration may reference project files and installed dependencies. */
export async function authoredTsconfig(
  workspace: Pick<PreparedCompilerWorkspace, "sourceDir" | "rootDir">,
  nativeExecutable?: string,
): Promise<string | undefined> {
  const configPath = path.join(workspace.sourceDir, "tsconfig.json");
  if (!fs.existsSync(configPath)) return undefined;
  const source = fs.realpathSync(workspace.sourceDir);
  const modules = path.join(workspace.rootDir, "node_modules");
  const roots = new Set([
    workspace.sourceDir,
    source,
    modules,
    fs.realpathSync(modules),
  ]);
  let blockedFile: string | undefined;
  await using api = new API({
    cwd: workspace.sourceDir,
    tsserverPath: nativeExecutable,
    fs: {
      fileExists: serverFS.useOS,
      directoryExists: serverFS.useOS,
      getAccessibleEntries: serverFS.useOS,
      realpath: serverFS.useOS,
      stat: serverFS.useOS,
      writeFile: serverFS.noop,
      removeFile: serverFS.noop,
      readFile(file) {
        if (![...roots].some((root) => inside(root, file))) {
          blockedFile = file;
          return undefined;
        }
        // pnpm links package directories. Native TypeScript reads the manifest
        // through that link, then opens the package's config through its real path.
        if (path.basename(file) === "package.json" && fs.existsSync(file)) {
          const packageDir = fs.realpathSync(path.dirname(file));
          let parent = path.dirname(packageDir);
          if (path.basename(parent).startsWith("@"))
            parent = path.dirname(parent);
          // The surrounding node_modules in the pnpm store holds this package's
          // dependency links, including chained config presets.
          roots.add(
            path.basename(parent) === "node_modules" ? parent : packageDir,
          );
        }
        return serverFS.useOS;
      },
    },
  });
  const parsed = await api.parseConfigFile(configPath);
  if (blockedFile)
    throw new Error(
      `TypeScript configuration cannot read outside the project: ${blockedFile}`,
    );
  // The native parser returns the resolution base with its normalized options.
  const options: Pick<
    RawCompilerOptions,
    "pathsBasePath" | "baseUrl" | "paths"
  > = parsed.options;
  const base = options.baseUrl ?? options.pathsBasePath ?? workspace.sourceDir;
  // A project may extend a package config that supplies no path mappings.
  if (
    (options.baseUrl || options.paths) &&
    !inside(workspace.sourceDir, base) &&
    !inside(source, base)
  ) {
    throw new Error("TypeScript baseUrl must stay inside the project.");
  }
  for (const targets of Object.values(options.paths ?? {})) {
    for (const target of targets) {
      const resolved = path.resolve(base, target);
      if (!inside(workspace.sourceDir, resolved) && !inside(source, resolved)) {
        throw new Error(
          `TypeScript path mapping must stay inside the project: ${target}`,
        );
      }
    }
  }
  return "./src/tsconfig.json";
}
