import { createHash } from "node:crypto";

import {
  parseTopologyManifestJson,
  type GameTopologyManifest,
} from "@dreamboard-games/sdk/reducer";
import { SourceValidationError } from "./source-validation-error.js";
import { bundleManifestSources } from "./manifest-bundle.js";
import { evaluateManifest, type ModuleEvaluator } from "./evaluator.js";
export type MaterializedAuthoredManifest = {
  manifest: GameTopologyManifest;
  canonicalJson: string;
  manifestHash: string;
};

export type AuthoredManifestSourceFile = Readonly<{
  path: string;
  content: string;
}>;

export async function materializeAuthoredManifestFromSourceFiles(
  files: readonly AuthoredManifestSourceFile[],
  evaluator: ModuleEvaluator,
): Promise<MaterializedAuthoredManifest> {
  const byPath = new Map(files.map((file) => [file.path, file.content]));
  let candidate: unknown;
  const manifestTs = byPath.get("manifest.ts");
  if (manifestTs !== undefined) {
    candidate = await evaluateManifest(
      await bundleManifestSources(files),
      evaluator,
    );
  } else {
    const manifestJson = byPath.get("manifest.json");
    if (manifestJson === undefined) {
      throw new SourceValidationError(
        "MISSING_MANIFEST",
        "Source tree must contain manifest.ts or manifest.json.",
      );
    }
    try {
      candidate = JSON.parse(manifestJson);
    } catch (error) {
      throw new SourceValidationError(
        "INVALID_MANIFEST",
        `Failed to parse manifest.json: ${describeError(error)}`,
        {},
        error,
      );
    }
  }

  return materializeManifestDocument(candidate);
}

function materializeManifestDocument(
  value: unknown,
): MaterializedAuthoredManifest {
  const manifest = parseTopologyManifest(value);
  const canonicalContent = stableStringify(manifest);
  return {
    manifest,
    canonicalJson: `${canonicalContent}\n`,
    manifestHash: sha256Hex(canonicalContent),
  };
}

function parseTopologyManifest(value: unknown): GameTopologyManifest {
  try {
    return parseTopologyManifestJson(value);
  } catch (error) {
    throw new SourceValidationError(
      "INVALID_MANIFEST",
      `Invalid manifest: ${describeError(error)}`,
      {},
      error,
    );
  }
}

function stableStringify(value: unknown): string {
  if (Array.isArray(value)) {
    return `[${value.map(stableStringify).join(",")}]`;
  }
  if (value && typeof value === "object") {
    const entries = Object.entries(value as Record<string, unknown>).sort(
      ([left], [right]) => (left < right ? -1 : left > right ? 1 : 0),
    );
    return `{${entries
      .map(([key, entry]) => `${JSON.stringify(key)}:${stableStringify(entry)}`)
      .join(",")}}`;
  }
  return JSON.stringify(value);
}

function sha256Hex(content: string | Buffer): string {
  return createHash("sha256").update(content).digest("hex");
}

function describeError(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}
