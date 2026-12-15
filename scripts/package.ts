import { z } from "zod";
import { build, transform } from "esbuild";
import { runInNewContext } from "node:vm";
import {
  readPackageJson,
  packageJsonSchema,
  type PackageJson,
  type PackageExportTarget,
} from "./lib/package-json.ts";
import { catalogVersion, readCatalogs } from "./reference/catalogs.ts";
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync } from "node:fs";
import {
  cp,
  mkdir,
  mkdtemp,
  readFile,
  readdir,
  rm,
  writeFile,
} from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { pathToFileURL } from "node:url";
import ts from "typescript";
import { pathExists, readJson, walkFiles } from "./lib/files.ts";
import { packagesDir, rootDir, sdkDir } from "./lib/paths.ts";
import { run } from "./lib/process.ts";

import {
  publicPackageNames,
  type PublicPackageName,
  type PackageTarballs,
} from "./lib/public-packages.ts";

export type PackedPackage = {
  name: PublicPackageName;
  version: string;
  file: string;
  path: string;
  integrity: string;
};

const privatePackagePrefix = "@dreamboard-games/";
const requiredPeers = ["@tanstack/react-store", "react", "react-dom", "zod"];
const buildOnlyDependencies = ["esbuild", "typescript", "tsup"];

export function assertPeerHygiene(
  manifest: PackageJson,
  label = "packages/sdk/package.json",
): void {
  const dependencies = manifest.dependencies ?? {};
  const peers = manifest.peerDependencies ?? {};
  const devDependencies = manifest.devDependencies ?? {};
  const duplicated = Object.keys(dependencies).filter(
    (name) => peers[name] !== undefined,
  );
  if (duplicated.length > 0) {
    throw new Error(
      `${label} lists peer packages in dependencies: ${duplicated.join(", ")}`,
    );
  }
  const buildTools = buildOnlyDependencies.filter(
    (name) => dependencies[name] !== undefined,
  );
  if (buildTools.length > 0) {
    throw new Error(
      `${label} lists build tools as runtime dependencies: ${buildTools.join(", ")}`,
    );
  }
  const missingPeers = requiredPeers.filter(
    (name) => peers[name] === undefined,
  );
  if (missingPeers.length > 0) {
    throw new Error(
      `${label} is missing peer dependencies: ${missingPeers.join(", ")}`,
    );
  }
  const missingDevPeers = requiredPeers.filter(
    (name) => devDependencies[name] === undefined,
  );
  if (missingDevPeers.length > 0) {
    throw new Error(
      `${label} must install peer dependencies for local checks: ${missingDevPeers.join(", ")}`,
    );
  }
}

export async function assertPublicationBoundary(): Promise<void> {
  const rootManifest = await readPackageJson(
    path.join(rootDir, "package.json"),
  );
  if (rootManifest.private !== true) {
    throw new Error("The workspace root must remain private.");
  }
  const entries = await readdir(packagesDir, { withFileTypes: true });
  const publicPackages: string[] = [];
  for (const entry of entries) {
    if (!entry.isDirectory()) continue;
    const manifestPath = path.join(packagesDir, entry.name, "package.json");
    if (!(await pathExists(manifestPath))) continue;
    const manifest = await readPackageJson(manifestPath);
    if (manifest.private !== true)
      publicPackages.push(manifest.name ?? entry.name);
    if (publicPackageNames.some((name) => name === manifest.name)) {
      if (
        manifest.private === true ||
        manifest.publishConfig?.access !== "public"
      ) {
        throw new Error(`${manifest.name} must publish with public access.`);
      }
    } else if (
      manifest.name?.startsWith(privatePackagePrefix) &&
      manifest.private !== true
    ) {
      throw new Error(`${manifest.name} must remain private.`);
    }
  }
  if (publicPackages.sort().join() !== [...publicPackageNames].sort().join()) {
    throw new Error(
      `Expected ${publicPackageNames.join(", ")} to be public; found ${publicPackages.join(", ") || "none"}.`,
    );
  }
  assertPeerHygiene(await readPackageJson(path.join(sdkDir, "package.json")));
}

function exportTarget(target: PackageExportTarget): string | undefined {
  return typeof target === "string"
    ? target
    : (target.import ?? target.default);
}

function declarationTarget(target: PackageExportTarget): string | undefined {
  return typeof target === "string" ? undefined : target.types;
}

function declarationExports(filePath: string): {
  all: string[];
  values: string[];
} {
  const program = ts.createProgram([filePath], {
    jsx: ts.JsxEmit.ReactJSX,
    module: ts.ModuleKind.NodeNext,
    moduleResolution: ts.ModuleResolutionKind.NodeNext,
    noEmit: true,
    skipLibCheck: true,
    target: ts.ScriptTarget.ESNext,
    types: [],
  });
  const checker = program.getTypeChecker();
  const source = program.getSourceFile(filePath);
  if (!source) throw new Error(`Unable to load declaration ${filePath}.`);
  const symbol = checker.getSymbolAtLocation(source);
  if (!symbol) return { all: [], values: [] };
  const exports = checker.getExportsOfModule(symbol);
  const isValue = (candidate: ts.Symbol): boolean => {
    const resolved =
      candidate.flags & ts.SymbolFlags.Alias
        ? checker.getAliasedSymbol(candidate)
        : candidate;
    return Boolean(resolved.flags & ts.SymbolFlags.Value);
  };
  return {
    all: [...new Set(exports.map((candidate) => candidate.name))].sort(),
    values: [
      ...new Set(exports.filter(isValue).map((candidate) => candidate.name)),
    ].sort(),
  };
}

export async function assertSdkExportParity(
  packageRoot = sdkDir,
): Promise<void> {
  const manifest = await readPackageJson(
    path.join(packageRoot, "package.json"),
  );
  const failures: string[] = [];
  for (const [subpath, target] of Object.entries(manifest.exports ?? {})) {
    if (subpath === "./package.json") continue;
    const runtimeTarget = exportTarget(target);
    if (!runtimeTarget) {
      failures.push(`${subpath}: missing default/import target`);
      continue;
    }
    const runtimePath = path.resolve(packageRoot, runtimeTarget);
    if (!existsSync(runtimePath)) {
      failures.push(`${subpath}: missing ${runtimeTarget}`);
      continue;
    }
    if (!runtimeTarget.endsWith(".js")) continue;
    const typesTarget = declarationTarget(target);
    if (!typesTarget) {
      failures.push(`${subpath}: JavaScript export has no declaration target`);
      continue;
    }
    const typesPath = path.resolve(packageRoot, typesTarget);
    if (!existsSync(typesPath)) {
      failures.push(`${subpath}: missing ${typesTarget}`);
      continue;
    }
    const declared = declarationExports(typesPath);
    // The reducer deliberately exposes Zod's public namespace as `z`.
    const synthetic = declared.all.filter(
      (name) =>
        /^[A-Za-z]$/.test(name) && !(subpath === "./reducer" && name === "z"),
    );
    if (synthetic.length > 0) {
      failures.push(
        `${subpath}: synthetic declaration aliases ${synthetic.join(", ")}`,
      );
    }
    const moduleUrl = pathToFileURL(runtimePath);
    moduleUrl.search = `exports=${Date.now()}-${Math.random()}`;
    const runtime = Object.keys(
      (await import(moduleUrl.href)) as object,
    ).sort();
    const declaredSet = new Set(declared.values);
    const runtimeSet = new Set(runtime);
    const missingRuntime = declared.values.filter(
      (name) => !runtimeSet.has(name),
    );
    const missingTypes = runtime.filter((name) => !declaredSet.has(name));
    if (missingRuntime.length > 0 || missingTypes.length > 0) {
      failures.push(
        `${subpath}: declaration/runtime mismatch (runtime missing: ${missingRuntime.join(", ") || "none"}; declarations missing: ${missingTypes.join(", ") || "none"})`,
      );
    }
  }
  if (failures.length > 0) {
    throw new Error(
      `SDK export checks failed:\n${failures.map((failure) => `  ${failure}`).join("\n")}`,
    );
  }
}

export async function assertSdkExportTargets(
  packageRoot: string,
): Promise<void> {
  const manifest = await readPackageJson(
    path.join(packageRoot, "package.json"),
  );
  const failures: string[] = [];
  for (const [subpath, target] of Object.entries(manifest.exports ?? {})) {
    if (subpath === "./package.json") continue;
    const runtimeTarget = exportTarget(target);
    if (
      !runtimeTarget ||
      !existsSync(path.resolve(packageRoot, runtimeTarget))
    ) {
      failures.push(`${subpath}: missing ${runtimeTarget ?? "runtime target"}`);
      continue;
    }
    if (runtimeTarget.endsWith(".js")) {
      const typesTarget = declarationTarget(target);
      if (!typesTarget || !existsSync(path.resolve(packageRoot, typesTarget))) {
        failures.push(
          `${subpath}: missing ${typesTarget ?? "declaration target"}`,
        );
      }
    }
  }
  if (failures.length > 0) {
    throw new Error(
      `Packed SDK export targets failed:\n${failures.join("\n")}`,
    );
  }
}

export function sha512Integrity(bytes: Uint8Array): string {
  return `sha512-${createHash("sha512").update(bytes).digest("base64")}`;
}

export function resolvePackedTarballPath(
  outputDirectory: string,
  reportedFilename: string,
  createdTarballs: string[],
): string {
  if (
    createdTarballs.length !== 1 ||
    path.basename(reportedFilename) !== createdTarballs[0]
  ) {
    throw new Error(
      `pnpm pack must create exactly one tarball; created ${createdTarballs.join(", ") || "none"}.`,
    );
  }
  return path.resolve(outputDirectory, createdTarballs[0]);
}

export async function packPackage(
  name: PublicPackageName,
  outputDirectory: string,
): Promise<PackedPackage> {
  await mkdir(outputDirectory, { recursive: true });
  const before = new Set(await readdir(outputDirectory));
  const output = run(
    "pnpm",
    ["pack", "--json", "--pack-destination", outputDirectory],
    { cwd: path.join(packagesDir, path.basename(name)), capture: true },
  );
  const parsed = z
    .looseObject({
      name: z.literal(name),
      version: z.string().min(1),
      filename: z.string().min(1),
    })
    .safeParse(JSON.parse(output));
  if (!parsed.success) {
    throw new Error(`pnpm pack returned invalid SDK metadata:\n${output}`);
  }
  const metadata = parsed.data;
  const createdTarballs = (await readdir(outputDirectory)).filter(
    (name) => name.endsWith(".tgz") && !before.has(name),
  );
  const tarballPath = resolvePackedTarballPath(
    outputDirectory,
    metadata.filename,
    createdTarballs,
  );
  return {
    name,
    version: metadata.version,
    file: path.basename(tarballPath),
    path: tarballPath,
    integrity: sha512Integrity(await readFile(tarballPath)),
  };
}

function publicSpecifiers(manifest: PackageJson): {
  js: string[];
  css: string[];
} {
  const js: string[] = [];
  const css: string[] = [];
  for (const [subpath, target] of Object.entries(manifest.exports ?? {})) {
    if (subpath === "./package.json") continue;
    const resolved = exportTarget(target);
    if (resolved?.endsWith(".js")) js.push(subpath);
    if (resolved?.endsWith(".css")) css.push(resolved);
  }
  return { js: js.sort(), css: css.sort() };
}

function packageSpecifier(name: string, subpath: string): string {
  return subpath === "." ? name : `${name}/${subpath.slice(2)}`;
}

async function assertNoDanglingDeclarations(
  packageRoot: string,
): Promise<void> {
  const failures: string[] = [];
  for (const filePath of await walkFiles(path.join(packageRoot, "dist"))) {
    if (!filePath.endsWith(".d.ts") && !filePath.endsWith(".d.mts")) continue;
    const source = (await readFile(filePath, "utf8"))
      .split("\n")
      .filter((line) => !/^\s*(?:\*|\/\/|\/\*)/.test(line))
      .join("\n");
    for (const match of source.matchAll(
      /(?:from|import\()\s*["'](\.\.?\/[^"']+)["']/g,
    )) {
      const specifier = match[1];
      if (!specifier) continue;
      const base = path.resolve(
        path.dirname(filePath),
        specifier.replace(/\.js$/, ""),
      );
      if (
        ![`${base}.d.ts`, `${base}.d.mts`, path.join(base, "index.d.ts")].some(
          existsSync,
        )
      ) {
        failures.push(
          `${path.relative(packageRoot, filePath)} -> ${specifier}`,
        );
      }
    }
  }
  if (failures.length > 0) {
    throw new Error(
      `Packed declarations have missing relative targets:\n${failures.join("\n")}`,
    );
  }
}

async function assertNoPrivateImports(packageRoot: string): Promise<void> {
  const failures: string[] = [];
  const importPattern =
    /(?:from\s+|import\s*(?:\(\s*)?|require\s*\(\s*)["'](@dreamboard-games\/(?:plugin-runtime-contract|reducer-contract|sdk-types|workspace-codegen)(?:\/[^"']*)?)["']/g;
  for (const filePath of await walkFiles(path.join(packageRoot, "dist"))) {
    if (!/\.(?:[cm]?js|d\.[cm]?ts)$/.test(filePath)) continue;
    const source = await readFile(filePath, "utf8");
    for (const match of source.matchAll(importPattern)) {
      failures.push(`${path.relative(packageRoot, filePath)} -> ${match[1]}`);
    }
  }
  if (failures.length > 0) {
    throw new Error(
      `Packed SDK imports private workspace packages:\n${failures.join("\n")}`,
    );
  }
}

/** Preserve the reducer-only bundle used by the isolated gameplay runtime. */
export async function verifyFreePlayReducerBundle(consumer: string) {
  const bundle = await build({
    stdin: {
      resolveDir: consumer,
      contents: `export {
        freePlayTools, freePlayView, freePlayStateSchema, initialFreePlayState, applyFreePlaySetup
      } from "@dreamboard-games/table/free-play";`,
    },
    bundle: true,
    platform: "neutral",
    target: "es2022",
    format: "esm",
    metafile: true,
    write: false,
    logLevel: "silent",
  });
  const forbiddenPackages =
    /(?:^|\/)node_modules\/(?:react(?:-dom)?|framer-motion|motion(?:-dom|-utils)?|@base-ui\/react|@tanstack\/react-store|lucide-react)\//;
  const retained = Object.values(bundle.metafile.outputs).flatMap((output) =>
    Object.entries(output.inputs)
      .filter(
        ([file, stats]) =>
          stats.bytesInOutput > 0 && forbiddenPackages.test(file),
      )
      .map(([file]) => file),
  );
  if (retained.length)
    throw new Error(
      `Free-play reducer bundled UI modules: ${retained.join(", ")}`,
    );
  // The isolated engine provides built-in JavaScript globals only. Evaluating
  // the artifact also catches accidental platform-specific module initialization.
  const { code } = await transform(bundle.outputFiles[0].text, {
    format: "iife",
    globalName: "manual",
    target: "es2022",
    logLevel: "silent",
  });
  runInNewContext(code + "\nmanual.initialFreePlayState();", {});
}

async function verifyPackedPackage(
  { name, path: tarballPath }: PackedPackage,
  tarballs: PackageTarballs,
): Promise<void> {
  const tempRoot = await mkdtemp(
    path.join(tmpdir(), "dreamboard-sdk-package-"),
  );
  try {
    const extractRoot = path.join(tempRoot, "extract");
    await mkdir(extractRoot, { recursive: true });
    run("tar", ["-xzf", path.resolve(tarballPath), "-C", extractRoot]);
    const packageRoot = path.join(extractRoot, "package");
    const topLevel = await readdir(packageRoot);
    const allowedTopLevel = new Set([
      "LICENSE.md",
      "README.md",
      "dist",
      "package.json",
    ]);
    const unexpectedTopLevel = topLevel.filter(
      (entry) => !allowedTopLevel.has(entry),
    );
    if (unexpectedTopLevel.length > 0) {
      throw new Error(
        `The ${name} tarball contains unexpected top-level entries: ${unexpectedTopLevel.join(", ")}.`,
      );
    }
    const manifest = await readPackageJson(
      path.join(packageRoot, "package.json"),
    );
    if (manifest.name !== name || !manifest.version) {
      throw new Error(`Expected the ${name} package manifest.`);
    }
    const serializedManifest = JSON.stringify(manifest);
    if (
      serializedManifest.includes("catalog:") ||
      serializedManifest.includes("workspace:")
    ) {
      throw new Error(
        "Packed package.json contains a workspace or catalog dependency specifier.",
      );
    }
    for (const dependencies of [
      manifest.dependencies,
      manifest.optionalDependencies,
      manifest.peerDependencies,
    ]) {
      for (const name of Object.keys(dependencies ?? {})) {
        if (
          name.startsWith(privatePackagePrefix) &&
          !publicPackageNames.some((entry) => entry === name)
        ) {
          throw new Error(
            `Packed package.json depends on private package ${name}.`,
          );
        }
      }
    }
    if (name !== "@dreamboard-games/compiler")
      assertPeerHygiene(manifest, "packed package.json");
    await assertSdkExportTargets(packageRoot);
    await assertNoDanglingDeclarations(packageRoot);
    await assertNoPrivateImports(packageRoot);
    for (const cssTarget of publicSpecifiers(manifest).css) {
      const css = await readFile(path.resolve(packageRoot, cssTarget), "utf8");
      if (!css.trim()) throw new Error(`${cssTarget} is empty.`);
      if (/@(?:import\s+["']tailwindcss|source|apply)\b/.test(css)) {
        throw new Error(
          `${cssTarget} contains uncompiled Tailwind directives.`,
        );
      }
    }

    const catalogs = await readCatalogs(rootDir);
    const consumer = path.join(tempRoot, "consumer");
    await mkdir(consumer);
    await writeFile(
      path.join(consumer, "package.json"),
      `${JSON.stringify(
        {
          name: "dreamboard-sdk-package-smoke",
          private: true,
          type: "module",
          packageManager: packageJsonSchema
            .required({ packageManager: true })
            .parse(await readJson(path.join(rootDir, "package.json")))
            .packageManager,
          pnpm: {
            overrides: Object.fromEntries(
              Object.entries(tarballs).map(([pkg, file]) => [
                pkg,
                `file:${file}`,
              ]),
            ),
          },
          dependencies: {
            // This consumer exercises every facade, including optional adapters.
            ...manifest.peerDependencies,
            zod: catalogVersion(catalogs, "zod", "catalog:"),
            "@types/react": catalogVersion(
              catalogs,
              "@types/react",
              "catalog:",
            ),
            "@types/react-dom": catalogVersion(
              catalogs,
              "@types/react-dom",
              "catalog:",
            ),
            ...Object.fromEntries(
              publicPackageNames.map((pkg) => [pkg, manifest.version]),
            ),
          },
        },
        null,
        2,
      )}\n`,
      "utf8",
    );
    run(
      "pnpm",
      ["install", "--ignore-workspace", "--ignore-scripts", "--lockfile=false"],
      { cwd: consumer },
    );
    if (name === "@dreamboard-games/table")
      await verifyFreePlayReducerBundle(consumer);
    const installedSdkRoot = path.join(
      consumer,
      "node_modules",
      ...name.split("/"),
    );
    await assertSdkExportParity(installedSdkRoot);
    const probe = path.join(consumer, "probe.ts");
    await writeFile(
      probe,
      `${publicSpecifiers(manifest)
        .js.map(
          (subpath) =>
            `await import(${JSON.stringify(packageSpecifier(name, subpath))});`,
        )
        .join("\n")}\n`,
      "utf8",
    );
    run(process.execPath, [probe], { cwd: consumer });
    await rm(probe);
    if (name === "@dreamboard-games/compiler") {
      const game = path.join(rootDir, "templates/game");
      await cp(path.join(game, "app"), path.join(consumer, "app"), {
        recursive: true,
      });
      await cp(
        path.join(game, "manifest.ts"),
        path.join(consumer, "manifest.ts"),
      );
      await mkdir(path.join(consumer, "ui"));
      await writeFile(
        path.join(consumer, "ui/index.tsx"),
        'document.getElementById("root")!.textContent = "Counter";',
      );
      await writeFile(
        path.join(consumer, "rule.md"),
        "Add one to the counter.",
      );
      await writeFile(path.join(consumer, ".gitignore"), "node_modules/\n");
      run("git", ["init", "--quiet"], { cwd: consumer });
      const output = run(
        "pnpm",
        ["exec", "dreamboard-compile", "check", "--json", "--no-hosted"],
        { cwd: consumer, capture: true },
      );
      z.object({
        status: z.literal("compiled"),
        sdkVersion: z.literal(manifest.version),
        compilerVersion: z.literal(manifest.version),
      }).parse(JSON.parse(output));
      await writeFile(path.join(consumer, "invalid.bin"), Buffer.from([0xff]));
      const rejected = spawnSync(
        "pnpm",
        ["exec", "dreamboard-compile", "check", "--json", "--no-hosted"],
        {
          cwd: consumer,
          encoding: "utf8",
        },
      );
      if (rejected.status !== 1)
        throw new Error("Expected an invalid game to exit with code 1.");
      z.object({
        status: z.literal("rejected"),
        diagnostics: z
          .array(
            z.object({
              code: z.literal("UNSUPPORTED_BINARY_SOURCE"),
              context: z.object({ file: z.literal("invalid.bin") }),
            }),
          )
          .length(1),
      }).parse(JSON.parse(rejected.stdout));
    }
    const contractsDir = path.join(
      packagesDir,
      path.basename(name),
      "consumer-tests",
    );
    for (const file of await readdir(contractsDir)) {
      await writeFile(
        path.join(consumer, file),
        await readFile(path.join(contractsDir, file)),
      );
    }
    await writeFile(
      path.join(consumer, "tsconfig.json"),
      JSON.stringify({
        compilerOptions: {
          strict: true,
          noEmit: true,
          target: "ES2022",
          module: "ESNext",
          moduleResolution: "Bundler",
          skipLibCheck: true,
        },
        include: ["contracts.ts"],
      }),
    );
    run(
      process.execPath,
      [
        path.join(rootDir, "node_modules/typescript/bin/tsc"),
        "-p",
        path.join(consumer, "tsconfig.json"),
      ],
      { cwd: consumer },
    );
  } finally {
    await rm(tempRoot, { recursive: true, force: true });
  }
}

export async function packPackages(outputDirectory: string) {
  const sdk = await packPackage("@dreamboard-games/sdk", outputDirectory);
  const table = await packPackage("@dreamboard-games/table", outputDirectory);
  const compiler = await packPackage(
    "@dreamboard-games/compiler",
    outputDirectory,
  );
  if (sdk.version !== table.version || sdk.version !== compiler.version)
    throw new Error(
      "The SDK, table and compiler must use the same release version.",
    );
  const tarballs = {
    "@dreamboard-games/sdk": sdk.path,
    "@dreamboard-games/table": table.path,
    "@dreamboard-games/compiler": compiler.path,
  };
  return { packages: [sdk, table, compiler], tarballs };
}

export async function packAndVerifyPackages(outputDirectory: string) {
  const packed = await packPackages(outputDirectory);
  for (const entry of packed.packages)
    await verifyPackedPackage(entry, packed.tarballs);
  return packed;
}
