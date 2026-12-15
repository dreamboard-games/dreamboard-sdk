#!/usr/bin/env node
import { execFileSync } from "node:child_process";
import { lstat, readFile, realpath } from "node:fs/promises";
import path from "node:path";
import { createRequire } from "node:module";
import { parseArgs } from "node:util";
import { z } from "zod";
import { DREAMBOARD_SDK_VERSION } from "@dreamboard-games/sdk";
import { checkHostedSdk } from "./hosted-sdk.js";
import {
  compileGameProject,
  MAX_SOURCE_FILES,
  MAX_SOURCE_FILE_BYTES,
  partitionSourceTree,
  smokeTestCompiledGame,
  validateCompilerPackagePins,
  SourceValidationError,
  type CompilerDiagnostic,
} from "./index.js";

const maxWorkingTreeBytes = 128 * 1024 * 1024;
const usage =
  "Usage: dreamboard-compile check [--json] [--no-smoke] [--no-hosted]";
const version = z.object({ version: z.string() });
const compilerVersion = version.parse(
  createRequire(import.meta.url)("../package.json"),
).version;
async function workingTree(root: string) {
  // Git owns ignore rules, including previously committed files that now match them.
  const paths = execFileSync(
    "git",
    ["ls-files", "-z", "--cached", "--others", "--exclude-standard", "--", "."],
    {
      cwd: root,
      encoding: "utf8",
      stdio: ["ignore", "pipe", "pipe"],
    },
  )
    .split("\0")
    .filter(Boolean);
  const entries: { path: string; bytes: Buffer }[] = [];
  let totalBytes = 0;
  for (const name of new Set(paths)) {
    const file = path.join(root, name);
    const stat = await lstat(file).catch((error: NodeJS.ErrnoException) => {
      if (error.code !== "ENOENT" && error.code !== "ENOTDIR") throw error;
    });
    if (!stat) continue; // An unstaged deletion is absent from the working tree.
    if (!stat.isFile() || (await realpath(file)) !== file) {
      throw new SourceValidationError(
        "UNSUPPORTED_SOURCE_ARCHIVE_ENTRY",
        "Game source must contain regular files.",
        { path: name },
      );
    }
    if (stat.size > MAX_SOURCE_FILE_BYTES)
      throw new SourceValidationError(
        "SOURCE_FILE_TOO_LARGE",
        `File exceeds the 16 MiB limit: ${name}`,
        { path: name },
      );
    if (entries.length === MAX_SOURCE_FILES)
      throw new SourceValidationError(
        "SOURCE_FILE_LIMIT",
        `Game exceeds the ${MAX_SOURCE_FILES} file limit.`,
      );
    totalBytes += stat.size;
    if (totalBytes > maxWorkingTreeBytes)
      throw new SourceValidationError(
        "INVALID_SOURCE_ARCHIVE",
        "The game working tree exceeds the 128 MiB expanded source limit.",
      );
    entries.push({ path: name, bytes: await readFile(file) });
  }
  return partitionSourceTree(entries);
}

async function check(options: { smoke: boolean }) {
  const root = await realpath(process.cwd());
  const projectRequire = createRequire(path.join(root, "package.json"));
  const installedSdk = version.parse(
    projectRequire("@dreamboard-games/sdk/package.json"),
  ).version;
  validateCompilerPackagePins(
    JSON.parse(await readFile(path.join(root, "package.json"), "utf8")),
  );
  if (installedSdk !== DREAMBOARD_SDK_VERSION)
    throw new SourceValidationError(
      "SDK_VERSION_MISMATCH",
      `Pin @dreamboard-games/sdk to ${DREAMBOARD_SDK_VERSION} and install the project's dependencies.`,
      { path: "package.json" },
    );
  const sourceTree = await workingTree(root);
  const compiled = await compileGameProject({
    sourceTree,
    nodeModulesDir: path.join(root, "node_modules"),
    profile: "preview",
  });
  if (compiled.kind !== "compiled" || !options.smoke) return compiled;
  const runtimeArtifact = compiled.artifacts.find(
    (artifact) => artifact.path === "dist/app/index.js",
  );
  const uiArtifact = compiled.artifacts.find(
    (artifact) => artifact.path === "dist/ui/bundle.html",
  );
  if (!runtimeArtifact || !uiArtifact) return compiled;
  const smoke = await smokeTestCompiledGame({
    reducerBytes: runtimeArtifact.bytes,
    uiHtml: Buffer.from(uiArtifact.bytes).toString("utf8"),
    manifest: compiled.manifest.manifest,
    assetPaths: [...sourceTree.assets.keys()],
  });
  if (smoke.kind === "failed") {
    return { kind: "rejected" as const, diagnostics: smoke.diagnostics };
  }
  return compiled;
}

function render(diagnostic: CompilerDiagnostic) {
  const location =
    diagnostic.type === "file"
      ? [diagnostic.file, diagnostic.line, diagnostic.column]
          .filter((value) => value !== undefined)
          .join(":")
      : diagnostic.context?.file;
  return [location, diagnostic.code, diagnostic.message]
    .filter(Boolean)
    .join(" ");
}

async function run() {
  const { values, positionals } = parseArgs({
    allowPositionals: true,
    allowNegative: true,
    options: {
      json: { type: "boolean" },
      smoke: { type: "boolean", default: true },
      hosted: { type: "boolean", default: true },
      help: { type: "boolean", short: "h" },
    },
  });
  if (values.help) {
    console.log(usage);
    return;
  }
  if (positionals.length !== 1 || positionals[0] !== "check")
    throw new Error(usage);
  const result = await check({ smoke: values.smoke }).catch(
    (error: unknown) => {
      const source = error instanceof SourceValidationError ? error : undefined;
      const file = source?.details.path;
      const diagnostic: CompilerDiagnostic = {
        type: "project",
        category: source ? "source_validation" : "configuration",
        severity: "error",
        code: source?.code ?? "check_failed",
        message: error instanceof Error ? error.message : String(error),
        ...(typeof file === "string" ? { context: { file } } : {}),
      };
      return { kind: "rejected" as const, diagnostics: [diagnostic] };
    },
  );
  const hosted =
    result.kind === "compiled" && values.hosted
      ? await checkHostedSdk(DREAMBOARD_SDK_VERSION)
      : undefined;
  const diagnostics =
    result.kind === "rejected" ? result.diagnostics : hosted ? [hosted] : [];
  const status = hosted?.severity === "error" ? "rejected" : result.kind;
  if (values.json)
    console.log(
      JSON.stringify({
        status,
        compilerVersion,
        sdkVersion: DREAMBOARD_SDK_VERSION,
        diagnostics,
      }),
    );
  else {
    console.log(
      `Dreamboard compiler ${compilerVersion} · SDK ${DREAMBOARD_SDK_VERSION}`,
    );
    for (const issue of diagnostics)
      console.error(`${issue.severity}: ${render(issue)}`);
    if (status === "compiled") console.log("Game compiled successfully.");
  }
  if (status === "rejected") process.exitCode = 1;
}

run().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : String(error));
  process.exitCode = 1;
});
