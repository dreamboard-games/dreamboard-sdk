import { auditTypes } from "./types/type-audit.ts";
import { mkdtemp, rm } from "node:fs/promises";
import { checkApiDocs } from "./docs/check-api.ts";
import { tmpdir } from "node:os";
import path from "node:path";
import { walkFiles } from "./lib/files.ts";
import { rootDir } from "./lib/paths.ts";
import { run } from "./lib/process.ts";
import {
  assertPublicationBoundary,
  assertSdkExportParity,
  packAndVerifyPackages,
} from "./package.ts";
import { verifyReferenceGames } from "./reference/index.ts";

export type CoreCheckOptions = {
  referenceGames?: boolean;
};

export function format(write: boolean): void {
  run("pnpm", ["exec", "prettier", write ? "--write" : "--check", "."], {
    cwd: rootDir,
  });
}

export function lint(): void {
  // Each typed ESLint project retains its TypeScript program until the process exits.
  for (const directory of [
    "packages/sdk",
    "packages/table",
    "registry",
    "examples/reference-games",
    "templates/game",
    "scripts",
  ]) {
    run("pnpm", ["exec", "eslint", directory], { cwd: rootDir });
  }
}

export function typecheck(): void {
  run(
    "pnpm",
    ["-r", "--workspace-concurrency=1", "--if-present", "run", "typecheck"],
    { cwd: rootDir },
  );
  run("pnpm", ["exec", "tsc", "-p", "tsconfig.scripts.json"], {
    cwd: rootDir,
  });
}

export function build(): void {
  run(
    "pnpm",
    ["-r", "--workspace-concurrency=1", "--if-present", "run", "build"],
    { cwd: rootDir },
  );
}

function testWorkspacePackages(): void {
  run(
    "pnpm",
    ["-r", "--workspace-concurrency=1", "--if-present", "run", "test"],
    { cwd: rootDir },
  );
}

async function testRepositoryScripts(): Promise<void> {
  const scriptTests = (await walkFiles(path.join(rootDir, "scripts"))).filter(
    (filePath) => filePath.endsWith(".test.ts"),
  );
  const tests = scriptTests;
  if (tests.length > 0) {
    run(process.execPath, ["--test", "--test-concurrency=1", ...tests], {
      cwd: rootDir,
    });
  }
}

export async function test(): Promise<void> {
  testWorkspacePackages();
  await testRepositoryScripts();
}

export async function runCoreCheck(
  options: CoreCheckOptions = {},
): Promise<void> {
  const includeReferenceGames = options.referenceGames !== false;
  format(false);
  run("pnpm", ["--dir", "registry", "validate"], { cwd: rootDir });
  build();
  lint();
  await auditTypes();
  typecheck();
  await assertPublicationBoundary();
  await assertSdkExportParity();
  await checkApiDocs();
  await testRepositoryScripts();
  testWorkspacePackages();

  if (!includeReferenceGames) return;
  const temporary = await mkdtemp(
    path.join(tmpdir(), "dreamboard-sdk-check-package-"),
  );
  try {
    const packed = await packAndVerifyPackages(temporary);
    await verifyReferenceGames({ root: rootDir, tarballs: packed.tarballs });
  } finally {
    await rm(temporary, { recursive: true, force: true });
  }
}
