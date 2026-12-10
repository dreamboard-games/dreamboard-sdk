import { isUtf8 } from "node:buffer";
import path from "node:path";
import sharp from "sharp";
import type { GameTopologyManifest } from "@dreamboard-games/sdk/reducer";
import type { SourceFile } from "./source-types.js";
import { SourceValidationError } from "./source-validation-error.js";

export const MAX_SOURCE_FILES = 1024;
export const MAX_SOURCE_FILE_BYTES = 16 * 1024 * 1024;

export interface PartitionedSourceTree {
  files: SourceFile[];
  assets: Map<string, Uint8Array>;
}

export function assertSourcePath(file: string) {
  if (
    file.includes("\\") ||
    file.includes("\0") ||
    path.isAbsolute(file) ||
    file.split("/").some((part) => !part || part === "." || part === "..")
  ) {
    throw new SourceValidationError(
      "INVALID_SOURCE_PATH",
      `Workspace source path ${file} is not normalized.`,
      { path: file },
    );
  }
}

export function assertSourceFileCount(count: number): void {
  if (!count)
    throw new SourceValidationError(
      "EMPTY_SOURCE",
      "Workspace did not contain source revision files.",
    );
  if (count > MAX_SOURCE_FILES)
    throw new SourceValidationError(
      "SOURCE_FILE_LIMIT",
      `Workspace contains ${count} source files, exceeding the 1024 file limit.`,
    );
}

export function partitionSourceTree(
  entries: readonly { path: string; bytes: Uint8Array }[],
): PartitionedSourceTree {
  assertSourceFileCount(entries.length);
  const files: SourceFile[] = [];
  const assets = new Map<string, Uint8Array>();
  for (const { path, bytes } of entries) {
    assertSourcePath(path);
    if (bytes.length > MAX_SOURCE_FILE_BYTES)
      throw new SourceValidationError(
        "SOURCE_FILE_TOO_LARGE",
        `Workspace source file ${path} exceeds the 16 MiB limit.`,
        { path },
      );
    if (isUtf8(bytes) && !bytes.includes(0))
      files.push({ path, content: Buffer.from(bytes).toString("utf8") });
    else if (path.startsWith("assets/")) assets.set(path, bytes);
    else
      throw new SourceValidationError(
        "UNSUPPORTED_BINARY_SOURCE",
        `Source file ${path} is binary. Only images under assets/ may be binary.`,
        { path },
      );
  }
  return { files, assets };
}

export function sourceRule(tree: PartitionedSourceTree): string {
  const rule = tree.files.find((file) => file.path === "rule.md");
  if (!rule)
    throw new SourceValidationError(
      "MISSING_REQUIRED_FILE",
      "Workspace is missing required rule.md.",
      { path: "rule.md" },
    );
  if (Buffer.byteLength(rule.content) > 1024 * 1024)
    throw new SourceValidationError(
      "RULE_TOO_LARGE",
      "Workspace rule.md exceeds the 1 MiB limit.",
      { path: "rule.md" },
    );
  return rule.content;
}

export async function assertCardImagesInSource(
  manifest: GameTopologyManifest,
  tree: PartitionedSourceTree,
) {
  const text = new Map(tree.files.map((file) => [file.path, file.content]));
  const validated = new Set<string>();
  const declared: Array<{ owner: string; image: string }> = [];
  for (const card of manifest.cardSets.flatMap((set) => set.cards)) {
    for (const image of [card.frontImage, card.backImage]) {
      if (image !== undefined) {
        declared.push({ owner: `Card ${card.id}`, image });
      }
    }
  }
  for (const pieceType of manifest.pieceTypes ?? []) {
    if (pieceType.frontImage !== undefined) {
      declared.push({
        owner: `Piece type ${pieceType.id}`,
        image: pieceType.frontImage,
      });
    }
  }
  for (const [key, image] of Object.entries(manifest.assets ?? {})) {
    declared.push({ owner: `Asset ${key}`, image });
  }
  for (const { owner, image } of declared) {
    if (validated.has(image)) continue;
    const content = text.get(image);
    const bytes =
      content === undefined ? tree.assets.get(image) : Buffer.from(content);
    if (!bytes)
      throw new SourceValidationError(
        "MISSING_CARD_IMAGE",
        `${owner} uses ${image}, which is not in this commit.`,
        { path: image },
      );
    try {
      const decoder = sharp(bytes, { animated: true });
      const { format } = await decoder.metadata();
      if (!["png", "jpeg", "webp", "gif", "svg"].includes(format ?? ""))
        throw new Error("Unsupported image format");
      await decoder.stats();
    } catch (cause) {
      throw new SourceValidationError(
        "INVALID_CARD_IMAGE",
        `${owner} uses ${image}, which is not a valid supported image.`,
        { path: image },
        cause,
      );
    }
    validated.add(image);
  }
}

export function selectRuntimeSources<T extends SourceFile>(
  files: readonly T[],
) {
  return files.filter(
    (file) =>
      !file.path.startsWith("ui/") &&
      !file.path.startsWith("test/") &&
      file.path !== "vitest.config.ts",
  );
}
export function selectUiSources<T extends SourceFile>(files: readonly T[]) {
  return files.filter((file) => !file.path.startsWith("test/"));
}

export function materializeCompilerWorkspaceSources(
  files: readonly SourceFile[],
  canonicalManifestJson: string,
) {
  const paths = new Map(files.map((file) => [file.path, file]));
  paths.set("manifest.json", {
    path: "manifest.json",
    content: canonicalManifestJson,
  });
  return [...paths.values()].sort((a, b) => a.path.localeCompare(b.path));
}

// The source archive has historically accepted a src/ prefix on compiler inputs.
export function canonicalCompilerSources(
  files: readonly SourceFile[],
): SourceFile[] {
  const paths = new Set<string>();
  return files.map((file) => {
    const path = file.path.trim().replace(/^src\//, "");
    if (!/^[a-zA-Z0-9._/-]+$/.test(path))
      throw new SourceValidationError(
        "INVALID_SOURCE_PATH",
        "Bundle file path contains unsupported characters.",
        { path: file.path },
      );
    assertSourcePath(path);
    if (paths.has(path))
      throw new SourceValidationError(
        "DUPLICATE_SOURCE_PATH",
        `Duplicate compiler source path: ${path}`,
        { path },
      );
    paths.add(path);
    if (
      path.length > 100 &&
      ![...path.matchAll(/\//g)].some(
        (match) => match.index <= 155 && path.length - match.index - 1 <= 100,
      )
    ) {
      throw new SourceValidationError(
        "INVALID_SOURCE_PATH",
        `Runtime bundle file path is too long for tar: ${path}`,
        { path },
      );
    }
    return { ...file, path };
  });
}
