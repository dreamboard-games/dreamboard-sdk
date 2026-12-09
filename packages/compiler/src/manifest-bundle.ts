import { fileURLToPath } from "node:url";
import { mkdir, mkdtemp, realpath, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { build, type Plugin } from "esbuild";
import { SourceValidationError } from "./source-validation-error.js";
import type { AuthoredManifestSourceFile } from "./materialize-authored-manifest.js";

const SDK_REDUCER_SPECIFIER = "@dreamboard-games/sdk/reducer";
const TRUSTED_MANIFEST_DEPENDENCIES = new Set([SDK_REDUCER_SPECIFIER, "zod"]);
const MANIFEST_DEPENDENCY_NAMESPACE = "dreamboard-manifest-dependency";

export async function bundleManifestSources(
  files: readonly AuthoredManifestSourceFile[],
): Promise<string> {
  const sourceRoot = await mkdtemp(
    path.join(tmpdir(), "dreamboard-manifest-source-"),
  );
  try {
    for (const file of files) {
      const relativePath = toSafeRelativeSourcePath(file.path);
      const targetPath = path.join(sourceRoot, relativePath);
      await mkdir(path.dirname(targetPath), { recursive: true });
      await writeFile(targetPath, file.content, "utf8");
    }
    return await bundleManifestTs({
      sourceRoot,
      entryPoint: path.join(sourceRoot, "manifest.ts"),
    });
  } finally {
    await rm(sourceRoot, { recursive: true, force: true });
  }
}

async function bundleManifestTs({
  sourceRoot,
  entryPoint,
}: {
  sourceRoot: string;
  entryPoint: string;
}): Promise<string> {
  try {
    const result = await build({
      absWorkingDir: sourceRoot,
      bundle: true,
      stdin: {
        contents: `export { default } from ${JSON.stringify("./" + path.basename(entryPoint))};
export { defineTopologyManifest as normalize } from "${SDK_REDUCER_SPECIFIER}";`,
        resolveDir: path.dirname(entryPoint),
      },
      format: "esm",
      logLevel: "silent",
      tsconfigRaw: {},
      platform: "neutral",
      sourcemap: false,
      treeShaking: false,
      write: false,
      plugins: [manifestImportPolicyPlugin(await realpath(sourceRoot))],
    });
    const outputFile = result.outputFiles[0];
    if (!outputFile) {
      throw new Error("esbuild did not emit a manifest bundle.");
    }
    return outputFile.text;
  } catch (error) {
    const message = describeError(error);
    const importMessage = extractInvalidImportMessage(message);
    if (importMessage) {
      throw new SourceValidationError(
        "INVALID_MANIFEST_IMPORT",
        importMessage,
        {},
        error,
      );
    }
    if (error instanceof SourceValidationError) throw error;
    throw new SourceValidationError(
      "INVALID_MANIFEST",
      `Failed to bundle manifest.ts: ${message}`,
      {},
      error,
    );
  }
}

async function bundleInstalledManifestDependency(
  specifier: string,
): Promise<string> {
  const result = await build({
    entryPoints: [fileURLToPath(import.meta.resolve(specifier))],
    bundle: true,
    format: "esm",
    platform: "neutral",
    write: false,
    logLevel: "silent",
  });
  return result.outputFiles[0].text;
}

function manifestImportPolicyPlugin(root: string): Plugin {
  return {
    name: "dreamboard-manifest-import-policy",
    setup(buildApi) {
      buildApi.onResolve({ filter: /.*/ }, (args) => {
        if (args.kind === "entry-point") return undefined;
        if (TRUSTED_MANIFEST_DEPENDENCIES.has(args.path)) {
          return {
            namespace: MANIFEST_DEPENDENCY_NAMESPACE,
            path: args.path,
          };
        }
        if (args.path.startsWith(".")) {
          return undefined;
        }
        return invalidImportResult(
          `manifest.ts may only import relative source files, ${SDK_REDUCER_SPECIFIER}, and zod; got ${args.path}`,
        );
      });

      buildApi.onLoad(
        { namespace: "file", filter: /.*/ },
        async ({ path: file }) => {
          if (!isWithinDirectory(await realpath(file), root)) {
            return invalidImportResult(
              "manifest.ts relative imports must stay within the source tree",
            );
          }
          return undefined;
        },
      );
      buildApi.onLoad(
        { filter: /.*/, namespace: MANIFEST_DEPENDENCY_NAMESPACE },
        async ({ path: specifier }) => ({
          contents: await bundleInstalledManifestDependency(specifier),
          loader: "js",
        }),
      );
    },
  };
}

function invalidImportResult(message: string) {
  return {
    errors: [{ text: `INVALID_MANIFEST_IMPORT: ${message}` }],
  };
}

function extractInvalidImportMessage(message: string): string | null {
  const marker = "INVALID_MANIFEST_IMPORT:";
  const markerIndex = message.indexOf(marker);
  if (markerIndex < 0) return null;
  const afterMarker = message.slice(markerIndex + marker.length).trim();
  return afterMarker.split("\n")[0]?.trim() ?? afterMarker;
}

function toSafeRelativeSourcePath(input: string): string {
  if (input.includes("\0")) {
    throw new SourceValidationError(
      "INVALID_SOURCE_PATH",
      `Source file path contains a null byte: ${input}`,
    );
  }
  const normalized = path.posix.normalize(input.replaceAll("\\", "/"));
  if (
    normalized === "." ||
    normalized.startsWith("../") ||
    normalized === ".." ||
    path.posix.isAbsolute(normalized)
  ) {
    throw new SourceValidationError(
      "INVALID_SOURCE_PATH",
      `Source file path must be relative to the source tree: ${input}`,
    );
  }
  return normalized;
}

function isWithinDirectory(candidatePath: string, rootPath: string): boolean {
  const relative = path.relative(rootPath, candidatePath);
  return (
    relative === "" ||
    (!relative.startsWith("..") && !path.isAbsolute(relative))
  );
}

function describeError(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}
