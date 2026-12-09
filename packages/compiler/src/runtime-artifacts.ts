import { createHash } from "node:crypto";
import type { CompilationArtifact } from "./compiler-ports.js";
const runtimeExecutablePath = "app/index.js";
const MAX_BUNDLE_BYTES = 10 * 1024 * 1024;

export type RuntimeExecutableCandidate = Readonly<{
  format: "single-esm-module";
  path: typeof runtimeExecutablePath;
  bytes: Uint8Array;
  contentType: "application/javascript";
  sha256: string;
}>;

export function prepareRuntimeExecutableCandidate(
  artifacts: readonly CompilationArtifact[],
): RuntimeExecutableCandidate {
  if (artifacts.length !== 1) {
    throw new Error(
      `Runtime compiler must produce exactly one executable artifact; received ${artifacts.length}.`,
    );
  }

  const artifact = artifacts[0];
  const normalizedPath = normalizeRuntimePath(artifact.path);
  if (normalizedPath !== runtimeExecutablePath) {
    throw new Error(
      `Runtime compiler must produce ${runtimeExecutablePath}; received ${normalizedPath}.`,
    );
  }
  if (
    artifact.bytes.byteLength === 0 ||
    artifact.bytes.byteLength > MAX_BUNDLE_BYTES
  ) {
    throw new Error(
      `Reducer bundle must contain 1 to ${MAX_BUNDLE_BYTES} bytes.`,
    );
  }
  if (artifact.contentType !== "application/javascript") {
    throw new Error("Runtime executable must be application/javascript.");
  }

  return {
    format: "single-esm-module",
    path: runtimeExecutablePath,
    bytes: artifact.bytes,
    contentType: "application/javascript",
    sha256: createHash("sha256").update(artifact.bytes).digest("hex"),
  };
}

function normalizeRuntimePath(filePath: string): string {
  const normalized = filePath.trim().replaceAll("\\", "/").replace(/^\/+/, "");
  return normalized.startsWith("src/") ? normalized.slice(4) : normalized;
}
