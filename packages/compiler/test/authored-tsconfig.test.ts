import { mkdtemp, mkdir, rm, symlink, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { expect, test } from "vitest";
import { authoredTsconfig } from "../src/authored-tsconfig.js";

test("authored config follows installed package presets and confines inherited paths and config reads", async () => {
  const root = await mkdtemp(path.join(tmpdir(), "authored-config-"));
  try {
    const rootDir = path.join(root, "project");
    const sourceDir = path.join(rootDir, "src");
    const modules = path.join(rootDir, "node_modules");
    const presetModules = path.join(root, "store/preset/node_modules");
    const preset = path.join(presetModules, "preset");
    const base = path.join(
      root,
      "store/strict-preset/node_modules/strict-preset",
    );
    await Promise.all([
      mkdir(sourceDir, { recursive: true }),
      mkdir(preset, { recursive: true }),
      mkdir(base, { recursive: true }),
      mkdir(modules, { recursive: true }),
    ]);
    await symlink(preset, path.join(modules, "preset"), "dir");
    await symlink(base, path.join(presetModules, "strict-preset"), "dir");
    await writeFile(
      path.join(base, "package.json"),
      JSON.stringify({ name: "strict-preset", exports: "./strict.json" }),
    );
    await writeFile(
      path.join(preset, "package.json"),
      JSON.stringify({ name: "preset", exports: { "./base": "./base.json" } }),
    );
    await writeFile(
      path.join(preset, "base.json"),
      '{"extends":"strict-preset"}',
    );
    await writeFile(
      path.join(base, "strict.json"),
      '{"compilerOptions":{"strict":true}}',
    );
    await mkdir(path.join(sourceDir, "config"));
    await writeFile(
      path.join(sourceDir, "tsconfig.json"),
      '{"extends":"./config/aliases.json"}',
    );
    const aliases = path.join(sourceDir, "config", "aliases.json");
    const parse = () => authoredTsconfig({ sourceDir, rootDir });
    await writeFile(
      aliases,
      JSON.stringify({
        extends: "preset/base",
        compilerOptions: { paths: { "@/*": ["../ui/*"] } },
      }),
    );
    await expect(parse()).resolves.toBe("./src/tsconfig.json");
    await writeFile(
      aliases,
      JSON.stringify({
        compilerOptions: { paths: { "@/*": ["../../outside/*"] } },
      }),
    );
    await expect(parse()).rejects.toThrow(
      "path mapping must stay inside the project",
    );
    await writeFile(path.join(root, "outside.json"), "{}");
    // The bound also applies to relative extends inside a linked dependency.
    await writeFile(aliases, '{"extends":"preset/base"}');
    await writeFile(
      path.join(base, "strict.json"),
      JSON.stringify({ extends: path.join(root, "outside.json") }),
    );
    await expect(parse()).rejects.toThrow("cannot read outside the project");
    await writeFile(aliases, '{"extends":"../../../outside.json"}');
    await expect(parse()).rejects.toThrow("cannot read outside the project");
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});
