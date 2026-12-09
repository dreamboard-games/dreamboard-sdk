import assert from "node:assert/strict";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import test from "node:test";
import {
  classifyRegistry,
  deriveReleaseMetadata,
  readCandidate,
  type ReleaseCandidate,
} from "./release.ts";
import { sha512Integrity } from "./package.ts";

const releasePackage = {
  name: "@dreamboard-games/sdk" as const,
  version: "0.4.0-alpha.14",
  file: "dreamboard-games-sdk-0.4.0-alpha.14.tgz",
  integrity: "sha512-candidate",
};

test("derives stable, alpha, and beta release tags", () => {
  assert.deepEqual(deriveReleaseMetadata("1.2.3-alpha.4"), {
    gitTag: "v1.2.3-alpha.4",
    npmTag: "alpha",
  });
  assert.equal(deriveReleaseMetadata("1.2.3-beta.4").npmTag, "beta");
  assert.equal(deriveReleaseMetadata("1.2.3").npmTag, "latest");
  assert.throws(() => deriveReleaseMetadata("1.2.3-rc.1"), /stable, alpha/);
});

test("classifies unpublished, publishable, and published registry states", () => {
  assert.equal(
    classifyRegistry(releasePackage, undefined, "unpublished"),
    "missing",
  );
  assert.equal(
    classifyRegistry(releasePackage, releasePackage.integrity, "publishable"),
    "exact",
  );
  assert.equal(
    classifyRegistry(releasePackage, releasePackage.integrity, "published"),
    "exact",
  );
  assert.throws(
    () => classifyRegistry(releasePackage, undefined, "published"),
    /not published/,
  );
  assert.throws(
    () => classifyRegistry(releasePackage, "sha512-other", "publishable"),
    /different integrity/,
  );
  assert.throws(
    () =>
      classifyRegistry(releasePackage, releasePackage.integrity, "unpublished"),
    /already exists/,
  );
});

test("verifies all release archives and rejects unexpected, modified and mismatched entries", async () => {
  const directory = await mkdtemp(path.join(tmpdir(), "package-set-test-"));
  try {
    const bytes = Buffer.from("candidate bytes");
    const sdk = { ...releasePackage, integrity: sha512Integrity(bytes) };
    const table = {
      ...sdk,
      name: "@dreamboard-games/table" as const,
      file: "table.tgz",
    };
    const compiler = {
      ...sdk,
      name: "@dreamboard-games/compiler" as const,
      file: "compiler.tgz",
    };
    const candidate: ReleaseCandidate = {
      schemaVersion: 2,
      release: deriveReleaseMetadata(sdk.version),
      packages: [sdk, table, compiler],
    };
    const candidatePath = path.join(directory, "candidate.json");
    await writeFile(candidatePath, JSON.stringify(candidate));
    await writeFile(path.join(directory, sdk.file), bytes);
    await assert.rejects(readCandidate(candidatePath), /exactly/);
    await writeFile(path.join(directory, table.file), bytes);
    await writeFile(path.join(directory, compiler.file), bytes);
    assert.deepEqual(await readCandidate(candidatePath), candidate);
    await writeFile(path.join(directory, table.file), "changed");
    await assert.rejects(readCandidate(candidatePath), /integrity mismatch/);
    await writeFile(path.join(directory, "unexpected.tgz"), bytes);
    await assert.rejects(readCandidate(candidatePath), /exactly/);
    table.version = "1.0.0";
    await writeFile(candidatePath, JSON.stringify(candidate));
    await assert.rejects(
      readCandidate(candidatePath),
      /Invalid release candidate/,
    );
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
});
