import path from "node:path";
import { readFile } from "node:fs/promises";
import { expect, test } from "vitest";
import {
  compileGameProject,
  materializeAuthoredManifestFromSourceFiles,
  nodeSubprocessEvaluator,
  partitionSourceTree,
  sourceRule,
  prepareRuntimeExecutableCandidate,
  validateReducerBundle,
} from "../src/index.js";

const template = path.resolve(import.meta.dirname, "../../../templates/game");
const text = (path: string, content: string) => ({
  path,
  bytes: Buffer.from(content),
});
const game = await Promise.all(
  ["manifest.ts", "app/index.ts", "app/game.ts"].map(async (file) =>
    text(file, await readFile(path.join(template, file), "utf8")),
  ),
);
const sources = [
  ...game,
  text("ui/index.tsx", 'import "./style.css"; document.body.append("ok");'),
  text(
    "ui/style.css",
    '@import "tailwindcss"; .token { color: rebeccapurple; }',
  ),
  text("rule.md", "Count to ten."),
];
function compile(entries: typeof sources) {
  return compileGameProject({
    sourceTree: partitionSourceTree(entries),
    profile: "release",
    nodeModulesDir: path.join(template, "node_modules"),
  });
}
test("compiles game reducer and UI with authored CSS and canonical manifest", async () => {
  const result = await compile([
    ...sources.map((file) =>
      ["manifest.ts", "app/index.ts"].includes(file.path)
        ? text(
            file.path,
            'console.log("Loading game module");\n' + file.bytes.toString(),
          )
        : file,
    ),
    text("ui/rules.tsx", "export default () => null;"),
    text("test/fails.ts", "invalid TypeScript!"),
  ]);
  expect(
    result.kind,
    JSON.stringify(result.kind === "rejected" ? result.diagnostics : []),
  ).toBe("compiled");
  if (result.kind !== "compiled") return;
  expect(result.artifacts.map((x) => x.path)).toEqual([
    "dist/app/index.js",
    "dist/ui/bundle.html",
  ]);
  const html = Buffer.from(result.artifacts[1]!.bytes).toString();
  expect(html).toContain("<!-- dreamboard-learning rules -->");
  expect(html).toContain(".token{color:#639}");
  expect(html).toContain("dreamboard.plugin.early-error");
  expect(JSON.parse(result.manifest.canonicalJson)).toMatchObject({
    players: { minPlayers: 2 },
  });
}, 30_000);

test.each([false, true])(
  "diagnoses a binary import with an ambient module declaration: %s",
  async (ambient) => {
    const entries = [
      ...sources.filter((file) => file.path !== "ui/index.tsx"),
      text(
        "ui/index.tsx",
        'import logo from "../assets/logo.png";document.body.append(logo);',
      ),
      { path: "assets/logo.png", bytes: Buffer.from([0, 1, 2]) },
      text("assets/icon.svg", "<svg/>"),
    ];
    if (ambient)
      entries.push(
        text(
          "ui/image.d.ts",
          'declare module "*.png" {const url:string; export default url;}',
        ),
      );
    const tree = partitionSourceTree(entries);
    expect(tree.files.some((f) => f.path === "assets/icon.svg")).toBe(true);
    expect(tree.files.some((f) => f.path === "assets/logo.png")).toBe(false);
    const result = await compile(entries);
    expect(result).toMatchObject({
      kind: "rejected",
      diagnostics: [
        {
          code: "binary_asset_import",
          file: "ui/index.tsx",
          line: 1,
          message: expect.stringContaining("manifest.assets"),
        },
      ],
    });
  },
  30_000,
);

test("enforces canonical input limits and safe source paths", () => {
  expect(() => partitionSourceTree([text("bad.bin", "\0")])).toThrow(/binary/);
  expect(() => partitionSourceTree([text("../outside", "")])).toThrow(
    /normalized/,
  );
  expect(() =>
    sourceRule(partitionSourceTree([text("manifest.ts", "")])),
  ).toThrow(/rule.md/);
  expect(() =>
    partitionSourceTree(
      Array.from({ length: 1025 }, () => text("rule.md", "x")),
    ),
  ).toThrow(/1024/);
  expect(() =>
    sourceRule(partitionSourceTree([text("rule.md", "a".repeat(1_048_577))])),
  ).toThrow(/1 MiB/);
  expect(() =>
    partitionSourceTree([
      { path: "assets/x", bytes: Buffer.alloc(16 * 1024 * 1024 + 1) },
    ]),
  ).toThrow(/16 MiB/);
});

test("rejects nondeterministic manifest and invalid manifest imports", async () => {
  const evaluate = (content: string) =>
    materializeAuthoredManifestFromSourceFiles(
      [{ path: "manifest.ts", content }],
      nodeSubprocessEvaluator,
    );
  await expect(evaluate("export default {x:Math.random()};")).rejects.toThrow(
    /deterministic/,
  );
  await expect(
    evaluate('import "node:fs"; export default {};'),
  ).rejects.toThrow(/may only import/);
});
test("validates final reducer contract and bundle size", async () => {
  await expect(
    validateReducerBundle(
      Buffer.from("export default {}"),
      nodeSubprocessEvaluator,
    ),
  ).rejects.toThrow(/requires exact contract/);
  expect(() =>
    prepareRuntimeExecutableCandidate([
      {
        path: "app/index.js",
        contentType: "application/javascript",
        bytes: Buffer.alloc(10 * 1024 * 1024 + 1),
      },
    ]),
  ).toThrow(/10485760/);
});
test("rejects damaged card pixels and missing references before compiling", async () => {
  const image = "assets/card.png";
  const svg =
    '<svg xmlns="http://www.w3.org/2000/svg" width="10" height="10"></svg>';
  const { default: sharp } = await import("sharp");
  const png = await sharp(Buffer.from(svg)).png().toBuffer();
  const { parseTopologyManifestJson } =
    await import("@dreamboard-games/sdk/reducer");
  const { assertCardImagesInSource } = await import("../src/index.js");
  const manifest = parseTopologyManifestJson({
    players: { minPlayers: 1, maxPlayers: 1 },
    zones: [],
    boards: [],
    cardSets: [
      {
        id: "deck",
        name: "Deck",
        defaultHome: { type: "detached" },
        cardSchema: { type: "object", properties: {}, required: [] },
        cards: [
          {
            id: "ace",
            name: "Ace",
            count: 1,
            cardType: "card",
            properties: {},
            frontImage: image,
          },
        ],
      },
    ],
  });
  const rule = text("rule.md", "Rules");
  await expect(
    assertCardImagesInSource(
      manifest,
      partitionSourceTree([rule, { path: image, bytes: png }]),
    ),
  ).resolves.toBeUndefined();
  await expect(
    assertCardImagesInSource(
      manifest,
      partitionSourceTree([rule, { path: image, bytes: png.subarray(0, 50) }]),
    ),
  ).rejects.toMatchObject({ code: "INVALID_CARD_IMAGE" });
  await expect(
    assertCardImagesInSource(manifest, partitionSourceTree([rule])),
  ).rejects.toMatchObject({ code: "MISSING_CARD_IMAGE" });
});
test("rejects unsupported authored CSS directives and invalid tutorials", async () => {
  const withCss = sources.map((f) =>
    f.path === "ui/style.css" ? text(f.path, '@config "./config.cjs";') : f,
  );
  expect(await compile(withCss)).toMatchObject({
    kind: "rejected",
    diagnostics: [
      { message: expect.stringContaining("cannot load JavaScript") },
    ],
  });
  expect(
    await compile([...sources, text("ui/tutorial.json", "{}")]),
  ).toMatchObject({
    kind: "rejected",
    diagnostics: [{ code: "invalid_tutorial" }],
  });
}, 30_000);
test("rejects invalid bot metadata", async () => {
  const { REDUCER_CONTRACT_VERSION } =
    await import("@dreamboard-games/sdk/reducer");
  const reducer = `export default {reducerContractVersion:${JSON.stringify(REDUCER_CONTRACT_VERSION)}, initialize(){},dispatch(){},project(){},botStrategies:[{}],decideBot(){} };`;
  await expect(
    validateReducerBundle(Buffer.from(reducer), nodeSubprocessEvaluator),
  ).rejects.toThrow(/bot strategy/);
});

test("rejects UI JavaScript over the hosted size cap", async () => {
  const entries = sources.filter((file) => file.path !== "ui/index.tsx");
  entries.push(
    text(
      "ui/index.tsx",
      `document.body.append("${"a".repeat(5 * 1024 * 1024)}");`,
    ),
  );
  expect(await compile(entries)).toMatchObject({
    kind: "rejected",
    diagnostics: [{ code: "bundle_output_too_large" }],
  });
}, 30_000);

test("reports a runtime TypeScript error at the authored source location", async () => {
  const entries = sources.map((file) =>
    file.path === "app/game.ts"
      ? text(
          file.path,
          'export const count: number = "three";\n' + file.bytes.toString(),
        )
      : file,
  );
  expect(await compile(entries)).toMatchObject({
    kind: "rejected",
    diagnostics: [{ code: "TS2322", file: "app/game.ts", line: 1 }],
  });
}, 30_000);

test("keeps authored reducer errors stable and evaluator startup failures identifiable", async () => {
  const badBundle = Buffer.from("export default {}");
  await expect(
    validateReducerBundle(badBundle, nodeSubprocessEvaluator),
  ).rejects.toMatchObject({
    code: "invalid_reducer_bundle",
    details: { path: "app/index.ts" },
    message: expect.stringContaining(
      "Reducer bundle app/index.js requires exact contract",
    ),
  });
  const unavailable = new Error("Could not start evaluator");
  const evaluator = {
    async evaluate() {
      throw unavailable;
    },
  };
  await expect(validateReducerBundle(badBundle, evaluator)).rejects.toBe(
    unavailable,
  );
  await expect(
    materializeAuthoredManifestFromSourceFiles(
      [{ path: "manifest.ts", content: "export default {};" }],
      evaluator,
    ),
  ).rejects.toBe(unavailable);
});

test("terminates a CPU-bound local evaluator within its wall-time budget", async () => {
  await expect(
    nodeSubprocessEvaluator.evaluate({
      runner: "export function run() { for (;;) {} }",
      artifact: new Uint8Array(),
    }),
  ).rejects.toThrow(/10000 ms time limit/);
}, 30_000);

test("rejects excessive subprocess output with the output-limit diagnostic", async () => {
  await expect(
    nodeSubprocessEvaluator.evaluate({
      runner: 'export function run() { return "x".repeat(1_048_576); }',
      artifact: new Uint8Array(),
    }),
  ).rejects.toThrow(/1048576 byte output limit/);
});

test("attributes exceeded evaluation budgets to the authored entrypoint", async () => {
  const { ModuleEvaluationLimitError } = await import("../src/index.js");
  const evaluator = {
    async evaluate() {
      throw new ModuleEvaluationLimitError("Evaluation took too long");
    },
  };
  await expect(
    validateReducerBundle(Buffer.from("export default {}"), evaluator),
  ).rejects.toMatchObject({
    code: "invalid_reducer_bundle",
    details: { path: "app/index.ts" },
  });
  await expect(
    materializeAuthoredManifestFromSourceFiles(
      [{ path: "manifest.ts", content: "export default {};" }],
      evaluator,
    ),
  ).rejects.toMatchObject({
    code: "INVALID_MANIFEST",
    details: { path: "manifest.ts" },
  });
});

test("validates manifest.assets and pieceTypes[].frontImage files and compiles UI with NODE_ENV=production", async () => {
  const manifestWithMissingAsset = text(
    "manifest.ts",
    `export default {
      players: { minPlayers: 1, maxPlayers: 2 },
      cardSets: [],
      pieceTypes: [{ id: "token", name: "Token", frontImage: "assets/token.svg" }],
      assets: { logo: "assets/missing.png" },
    };`,
  );
  const missingResult = await compile([
    ...sources.filter((f) => f.path !== "manifest.ts"),
    manifestWithMissingAsset,
    text(
      "assets/token.svg",
      '<svg xmlns="http://www.w3.org/2000/svg" width="1" height="1"/>',
    ),
  ]);
  expect(missingResult).toMatchObject({
    kind: "rejected",
    diagnostics: [
      {
        code: "MISSING_CARD_IMAGE",
        context: { file: "assets/missing.png" },
      },
    ],
  });

  const validManifest = text(
    "manifest.ts",
    `import { defineTopologyManifest } from "@dreamboard-games/sdk/reducer";
    export default defineTopologyManifest({
      players: { minPlayers: 1, maxPlayers: 2 },
      cardSets: [],
      pieceTypes: [{ id: "token", name: "Token", frontImage: "assets/token.svg" }],
      assets: { logo: "assets/logo.svg" },
    });`,
  );
  const minimalAppGame = text(
    "app/game.ts",
    `import { compileManifest, createGame } from "@dreamboard-games/sdk/reducer";
    import { z } from "zod";
    import manifest from "../manifest";
    const game = createGame({
      manifest: compileManifest(manifest),
      state: { public: z.object({}), private: z.object({}), hidden: z.object({}) },
      phases: { play: z.object({}) },
    });
    const play = game.phase("play");
    export default game.assemble({
      initial: { public: () => ({}) },
      initialPhase: "play",
      phases: { play: play.define({ kind: "player", initialState: () => ({}), interactions: {} }) },
      view: game.view(() => ({})),
    });`,
  );
  const minimalAppIndex = text(
    "app/index.ts",
    `import { createReducerBundle } from "@dreamboard-games/sdk/reducer";
    import game from "./game";
    export default createReducerBundle(game);`,
  );
  const previewResult = await compileGameProject({
    sourceTree: partitionSourceTree([
      ...sources.filter(
        (f) =>
          f.path !== "manifest.ts" &&
          f.path !== "app/game.ts" &&
          f.path !== "app/index.ts" &&
          f.path !== "ui/index.tsx",
      ),
      validManifest,
      minimalAppGame,
      minimalAppIndex,
      text(
        "ui/index.tsx",
        'import { createElement } from "react"; document.body.dataset.tag = String(createElement("div").type);',
      ),
      text(
        "assets/token.svg",
        '<svg xmlns="http://www.w3.org/2000/svg" width="1" height="1"/>',
      ),
      text(
        "assets/logo.svg",
        '<svg xmlns="http://www.w3.org/2000/svg" width="1" height="1"/>',
      ),
    ]),
    profile: "preview",
    nodeModulesDir: path.join(template, "node_modules"),
  });
  expect(
    previewResult.kind,
    JSON.stringify(
      previewResult.kind === "rejected" ? previewResult.diagnostics : [],
    ),
  ).toBe("compiled");
  if (previewResult.kind !== "compiled") return;
  const html = Buffer.from(previewResult.artifacts[1]!.bytes).toString();
  expect(html).toContain("react.production.js");
  expect(html).not.toContain("react.development.js");
}, 30_000);

test("preserves captured source while rejecting compilation without rules", async () => {
  const files = [text("manifest.ts", "export default {};")];
  expect(partitionSourceTree(files).files).toHaveLength(1);
  expect(await compile(files)).toMatchObject({
    kind: "rejected",
    diagnostics: [
      { code: "MISSING_REQUIRED_FILE", context: { file: "rule.md" } },
    ],
  });
});
