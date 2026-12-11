import { isUtf8 } from "node:buffer";
import path from "node:path";
import sharp from "sharp";
import type { GameTopologyManifest } from "@dreamboard-games/sdk/reducer";
import type { SourceFile } from "./source-types.js";
import { SourceValidationError } from "./source-validation-error.js";

export const MAX_SOURCE_FILES = 1024;
export const MAX_SOURCE_FILE_BYTES = 16 * 1024 * 1024;
export const MAX_AUDIO_ASSET_BYTES = 5 * 1024 * 1024;
export const SUPPORTED_AUDIO_ASSET_EXTENSIONS = [
  ".mp3",
  ".m4a",
  ".ogg",
  ".webm",
] as const;

const UNCOMPRESSED_AUDIO_EXTENSIONS = new Set([
  ".wav",
  ".flac",
  ".aif",
  ".aiff",
]);

function isSupportedAudioExtension(
  ext: string,
): ext is (typeof SUPPORTED_AUDIO_ASSET_EXTENSIONS)[number] {
  return (SUPPORTED_AUDIO_ASSET_EXTENSIONS as readonly string[]).includes(ext);
}

function isValidAudioBytes(
  ext: (typeof SUPPORTED_AUDIO_ASSET_EXTENSIONS)[number],
  bytes: Uint8Array,
): boolean {
  if (bytes.byteLength < 4) return false;
  switch (ext) {
    case ".ogg":
      return (
        bytes[0] === 0x4f &&
        bytes[1] === 0x67 &&
        bytes[2] === 0x67 &&
        bytes[3] === 0x53
      );
    case ".webm":
      return (
        bytes[0] === 0x1a &&
        bytes[1] === 0x45 &&
        bytes[2] === 0xdf &&
        bytes[3] === 0xa3
      );
    case ".m4a":
      return (
        bytes.byteLength >= 12 &&
        bytes[4] === 0x66 &&
        bytes[5] === 0x74 &&
        bytes[6] === 0x79 &&
        bytes[7] === 0x70
      );
    case ".mp3": {
      const hasId3 =
        bytes[0] === 0x49 && bytes[1] === 0x44 && bytes[2] === 0x33;
      const hasFrameSync =
        bytes[0] === 0xff &&
        (bytes[1] & 0xe0) === 0xe0 &&
        (bytes[1] & 0x18) !== 0x08 &&
        (bytes[1] & 0x06) !== 0x00;
      return hasId3 || hasFrameSync;
    }
  }
}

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
        `Source file ${path} is binary. Only images and supported audio under assets/ may be binary.`,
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
  const declared: Array<{
    owner: string;
    asset: string;
    allowAudio: boolean;
  }> = [];
  for (const card of manifest.cardSets.flatMap((set) => set.cards)) {
    for (const image of [card.frontImage, card.backImage]) {
      if (image !== undefined) {
        declared.push({
          owner: `Card ${card.id}`,
          asset: image,
          allowAudio: false,
        });
      }
    }
  }
  for (const pieceType of manifest.pieceTypes ?? []) {
    if (pieceType.frontImage !== undefined) {
      declared.push({
        owner: `Piece type ${pieceType.id}`,
        asset: pieceType.frontImage,
        allowAudio: false,
      });
    }
  }
  for (const [key, asset] of Object.entries(manifest.assets ?? {})) {
    declared.push({ owner: `Asset ${key}`, asset, allowAudio: true });
  }
  for (const { owner, asset, allowAudio } of declared) {
    const cacheKey = `${allowAudio ? "asset" : "image"}:${asset}`;
    if (validated.has(cacheKey)) continue;
    const content = text.get(asset);
    const bytes =
      content === undefined ? tree.assets.get(asset) : Buffer.from(content);
    if (!bytes)
      throw new SourceValidationError(
        "MISSING_CARD_IMAGE",
        `${owner} uses ${asset}, which is not in this commit.`,
        { path: asset },
      );
    const ext = path.extname(asset).toLowerCase();
    if (allowAudio && UNCOMPRESSED_AUDIO_EXTENSIONS.has(ext)) {
      throw new SourceValidationError(
        "UNSUPPORTED_AUDIO_ASSET",
        `${owner} uses ${asset}, which is an uncompressed audio format. Convert it to .ogg, .webm, .m4a, or .mp3 (up to 5 MiB).`,
        { path: asset },
      );
    }
    if (allowAudio && isSupportedAudioExtension(ext)) {
      if (bytes.byteLength > MAX_AUDIO_ASSET_BYTES) {
        throw new SourceValidationError(
          "AUDIO_ASSET_TOO_LARGE",
          `${owner} uses ${asset}, which exceeds the 5 MiB audio asset limit.`,
          { path: asset },
        );
      }
      if (!isValidAudioBytes(ext, bytes)) {
        throw new SourceValidationError(
          "INVALID_AUDIO_ASSET",
          `${owner} uses ${asset}, which is not a valid ${ext} audio file.`,
          { path: asset },
        );
      }
      validated.add(cacheKey);
      continue;
    }
    try {
      const decoder = sharp(bytes, { animated: true });
      const { format } = await decoder.metadata();
      if (!["png", "jpeg", "webp", "gif", "svg"].includes(format ?? ""))
        throw new Error("Unsupported image format");
      await decoder.stats();
    } catch (cause) {
      throw new SourceValidationError(
        "INVALID_CARD_IMAGE",
        `${owner} uses ${asset}, which is not a valid supported image.`,
        { path: asset },
        cause,
      );
    }
    validated.add(cacheKey);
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
