import { execFileSync, spawnSync } from "node:child_process";
import {
  cp,
  mkdir,
  mkdtemp,
  readFile,
  rm,
  symlink,
  writeFile,
} from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { expect, test } from "vitest";
import {
  compileGameProject,
  partitionSourceTree,
  smokeTestCompiledGame,
} from "../src/index.js";

const template = path.resolve(import.meta.dirname, "../../../templates/game");
const compilerRoot = path.resolve(import.meta.dirname, "..");

const text = (filePath: string, content: string) => ({
  path: filePath,
  bytes: Buffer.from(content),
});

async function loadTemplateSources() {
  const files = [
    "manifest.ts",
    "app/index.ts",
    "app/game.ts",
    "ui/index.tsx",
    "ui/app.tsx",
    "ui/game.tsx",
    "ui/style.css",
  ];
  const entries = await Promise.all(
    files.map(async (file) =>
      text(file, await readFile(path.join(template, file), "utf8")),
    ),
  );
  entries.push(text("rule.md", "Count to ten."));
  return entries;
}

async function compileAndSmoke(
  entries: Array<{ path: string; bytes: Buffer }>,
  timeoutMs?: number,
) {
  const sourceTree = partitionSourceTree(entries);
  const compiled = await compileGameProject({
    sourceTree,
    profile: "preview",
    nodeModulesDir: path.join(template, "node_modules"),
  });
  expect(
    compiled.kind,
    JSON.stringify(compiled.kind === "rejected" ? compiled.diagnostics : []),
  ).toBe("compiled");
  if (compiled.kind !== "compiled") throw new Error("Expected compiled game");
  const reducer = compiled.artifacts.find(
    (a) => a.path === "dist/app/index.js",
  )!;
  const ui = compiled.artifacts.find((a) => a.path === "dist/ui/bundle.html")!;
  return smokeTestCompiledGame({
    reducerBytes: reducer.bytes,
    uiHtml: Buffer.from(ui.bytes).toString("utf8"),
    manifest: compiled.manifest.manifest,
    assetPaths: [...sourceTree.assets.keys()],
    timeoutMs,
  });
}

test("passes first-frame UI smoke gate for the template React + iframeSource game", async () => {
  const entries = await loadTemplateSources();
  const result = await compileAndSmoke(entries);
  expect(result).toEqual({ kind: "passed" });
}, 30_000);

test("delivers the first frame when iframeSource registers after asynchronous boot", async () => {
  const entries = (await loadTemplateSources()).map((file) =>
    file.path === "ui/index.tsx"
      ? text(
          file.path,
          `import { iframeSource } from "@dreamboard-games/sdk";
setTimeout(() => {
  const source = iframeSource();
  source.store.subscribe(() => {
    if (source.store.get().snapshot) {
      document.getElementById("root")!.textContent = "First frame received";
    }
  });
}, 250);`,
        )
      : file,
  );
  expect(await compileAndSmoke(entries)).toEqual({ kind: "passed" });
}, 30_000);

test("rejects a loading screen when the iframe acknowledges initialization but not the frame", async () => {
  const entries = (await loadTemplateSources()).map((file) =>
    file.path === "ui/index.tsx"
      ? text(
          file.path,
          `import type { HostToPluginEnvelope } from "@dreamboard-games/sdk";
document.getElementById("root")!.textContent = "Loading";
setTimeout(() => {
  window.addEventListener("message", (event: MessageEvent<HostToPluginEnvelope>) => {
    const { protocol, version, channelId, sequence, payload } = event.data;
    if (payload.type !== "runtime.init") return;
    window.parent.postMessage({
      protocol, version, channelId, sequence: 1, payload: { type: "runtime.ready" },
    }, event.origin);
    window.parent.postMessage({
      protocol, version, channelId, sequence: 2, payload: { type: "runtime.ack", sequence },
    }, event.origin);
  });
}, 250);`,
        )
      : file,
  );
  expect(await compileAndSmoke(entries, 1_500)).toMatchObject({
    kind: "failed",
    diagnostics: [
      {
        code: "ui_smoke_error",
        message: expect.stringContaining("before confirming the first frame"),
        context: { file: "ui/index.tsx" },
      },
    ],
  });
}, 30_000);

test("times out a synchronous loop during UI boot", async () => {
  const entries = (await loadTemplateSources()).map((file) =>
    file.path === "ui/index.tsx" ? text(file.path, "while (true) {}") : file,
  );
  expect(await compileAndSmoke(entries, 1_500)).toMatchObject({
    kind: "failed",
    diagnostics: [
      {
        code: "ui_smoke_error",
        message: expect.stringContaining("exceeded its 1500 ms time limit"),
        context: { file: "ui/index.tsx" },
      },
    ],
  });
}, 30_000);

test("fails when a React component throws during first render (e.g. RangeError stack overflow)", async () => {
  const entries = (await loadTemplateSources()).map((file) =>
    file.path === "ui/app.tsx"
      ? text(
          file.path,
          `import type { CommandSource } from "@dreamboard-games/sdk";
import { GameProvider, useGame } from "./game";
function BrokenTable(): null {
  const game = useGame();
  if (game.players.getAll().length >= 0) {
    throw new RangeError("Maximum call stack size exceeded");
  }
  return null;
}
export function App({ source }: { source: CommandSource }) {
  return (
    <GameProvider source={source}>
      <BrokenTable />
    </GameProvider>
  );
}`,
        )
      : file,
  );
  const result = await compileAndSmoke(entries);
  expect(result).toMatchObject({
    kind: "failed",
    diagnostics: [
      {
        code: "ui_smoke_error",
        message: expect.stringContaining("Maximum call stack size exceeded"),
        context: { file: "ui/index.tsx" },
      },
    ],
  });
}, 30_000);

test("fails when UI throws synchronously before handshake", async () => {
  const entries = (await loadTemplateSources()).map((file) =>
    file.path === "ui/index.tsx"
      ? text(file.path, 'throw new Error("Fatal boot crash");')
      : file,
  );
  const result = await compileAndSmoke(entries);
  expect(result).toMatchObject({
    kind: "failed",
    diagnostics: [
      {
        code: "ui_smoke_error",
        message: expect.stringContaining("Fatal boot crash"),
        context: { file: "ui/index.tsx" },
      },
    ],
  });
}, 30_000);

test("fails when UI renders an empty #root on the first frame", async () => {
  const entries = (await loadTemplateSources()).map((file) =>
    file.path === "ui/app.tsx"
      ? text(
          file.path,
          `import type { CommandSource } from "@dreamboard-games/sdk";
import { GameProvider } from "./game";
function Empty() { return null; }
export function App({ source }: { source: CommandSource }) {
  return (
    <GameProvider source={source}>
      <Empty />
    </GameProvider>
  );
}`,
        )
      : file,
  );
  const result = await compileAndSmoke(entries);
  expect(result).toMatchObject({
    kind: "failed",
    diagnostics: [
      {
        code: "ui_smoke_empty_render",
        context: { file: "ui/index.tsx" },
      },
    ],
  });
}, 30_000);

test("fails with app/index.ts attribution when reducer initialize throws", async () => {
  const entries = (await loadTemplateSources()).map((file) =>
    file.path === "app/game.ts"
      ? text(
          file.path,
          file.bytes
            .toString("utf8")
            .replace(
              "initialState:",
              'initialState: (() => { throw new Error("Bad init"); })(), //',
            ),
        )
      : file,
  );
  // Build a minimal reducer that passes contract check but throws inside initialize()
  const badApp = (await loadTemplateSources()).map((file) =>
    file.path === "app/index.ts"
      ? text(
          file.path,
          `import { REDUCER_CONTRACT_VERSION } from "@dreamboard-games/sdk/reducer";
export default {
  reducerContractVersion: REDUCER_CONTRACT_VERSION,
  initialize() { throw new Error("Reducer initialize exploded"); },
  dispatch() { throw new Error("unused"); },
  project() { throw new Error("unused"); },
};`,
        )
      : file,
  );
  void entries;
  const result = await compileAndSmoke(badApp);
  expect(result).toMatchObject({
    kind: "failed",
    diagnostics: [
      {
        code: "ui_smoke_error",
        message: expect.stringContaining("Reducer initialize exploded"),
        context: { file: "app/index.ts" },
      },
    ],
  });
}, 30_000);

test("CLI checks the hosted SDK after local checks and supports offline checks", async () => {
  const dir = await mkdtemp(path.join(tmpdir(), "dreamboard-cli-smoke-"));
  try {
    await cp(path.join(template, "app"), path.join(dir, "app"), {
      recursive: true,
    });
    await cp(path.join(template, "manifest.ts"), path.join(dir, "manifest.ts"));
    await mkdir(path.join(dir, "ui"));
    await writeFile(
      path.join(dir, "ui/index.tsx"),
      'throw new Error("CLI boot crash");',
    );
    await writeFile(path.join(dir, "rule.md"), "Count to ten.");
    await writeFile(path.join(dir, ".gitignore"), "node_modules\n");
    const sdkPkg = JSON.parse(
      await readFile(path.join(compilerRoot, "../sdk/package.json"), "utf8"),
    ) as { version: string };
    await writeFile(
      path.join(dir, "package.json"),
      JSON.stringify({
        name: "cli-smoke-fixture",
        private: true,
        type: "module",
        dependencies: {
          "@dreamboard-games/sdk": sdkPkg.version,
        },
        devDependencies: {
          "@dreamboard-games/compiler": sdkPkg.version,
        },
      }),
    );
    await symlink(
      path.join(template, "node_modules"),
      path.join(dir, "node_modules"),
    );
    execFileSync("git", ["init", "--quiet"], { cwd: dir });

    const cliBin = path.join(compilerRoot, "dist/cli.js");
    const deployment =
      'globalThis.fetch = async () => Response.json({ uiSdkVersion: "99.0.0" });';
    const check = (...flags: string[]) =>
      spawnSync(
        process.execPath,
        [
          "--import",
          "data:text/javascript," + encodeURIComponent(deployment),
          cliBin,
          "check",
          "--json",
          ...flags,
        ],
        { cwd: dir, encoding: "utf8" },
      );
    const failed = check();
    expect(failed.status).toBe(1);
    expect(JSON.parse(failed.stdout)).toMatchObject({
      status: "rejected",
      diagnostics: [
        {
          code: "ui_smoke_error",
          message: expect.stringContaining("CLI boot crash"),
        },
      ],
    });

    const outdated = check("--no-smoke");
    expect(outdated.status).toBe(1);
    expect(JSON.parse(outdated.stdout)).toMatchObject({
      status: "rejected",
      diagnostics: [{ code: "SDK_VERSION_OUTDATED", severity: "error" }],
    });

    const skipped = check("--no-smoke", "--no-hosted");
    expect(skipped.status).toBe(0);
    expect(JSON.parse(skipped.stdout)).toMatchObject({
      status: "compiled",
      diagnostics: [],
    });
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}, 30_000);

test("smoke test tolerates valid parent/child CSS custom property re-bindings in happy-dom", async () => {
  const entries = (await loadTemplateSources())
    .filter(
      (file) => file.path !== "ui/style.css" && file.path !== "ui/index.tsx",
    )
    .concat([
      text(
        "ui/style.css",
        `.surface { --surface-card-w: var(--card-w, 4rem); }
         .surface > * { --card-w: var(--surface-card-w); min-width: var(--card-w); }`,
      ),
      text(
        "ui/index.tsx",
        `import "./style.css";
         const root = document.getElementById("root")!;
         const surface = document.createElement("div");
         surface.className = "surface";
         const child = document.createElement("div");
         child.textContent = "Ready";
         surface.append(child);
         root.append(surface);
         void getComputedStyle(child).minWidth;
         void getComputedStyle(child).getPropertyValue("min-width");`,
      ),
    ]);
  const result = await compileAndSmoke(entries);
  expect(result).toEqual({ kind: "passed" });
}, 30_000);
