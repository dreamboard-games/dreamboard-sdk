import {
  mkdir,
  mkdtemp,
  readFile,
  rm,
  symlink,
  writeFile,
} from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, expect, test } from "vitest";
import { compileAuthoredCss } from "../src/authored-css.js";

let root: string;
beforeEach(async () => {
  root = await mkdtemp(path.join(os.tmpdir(), "authored-styles-"));
});
afterEach(async () => {
  await rm(root, { recursive: true, force: true });
});

test.each(["plugin", "config"])(
  "rejects transitive @%s without executing authored code",
  async (directive) => {
    const marker = path.join(root, "executed");
    await writeFile(
      path.join(root, "attack.cjs"),
      `require("node:fs").writeFileSync(${JSON.stringify(marker)}, "ran")`,
    );
    await writeFile(
      path.join(root, "indirect.css"),
      `@${directive} "./attack.cjs";`,
    );
    const sheet = path.join(root, "entry.css");
    await writeFile(sheet, '@import "./indirect.css";');
    await expect(
      compileAuthoredCss(sheet, { sourceDir: root, rootDir: root }, []),
    ).rejects.toThrow(/cannot load JavaScript/);
    await expect(readFile(marker)).rejects.toMatchObject({ code: "ENOENT" });
  },
);

test.each([
  '@import "/etc/passwd";',
  '@reference "/etc/passwd";',
  "@import url(https://example.com/attack.css);",
  '@import "tailwindcss"; @source "../../../*";',
])("refuses out-of-root style inputs: %s", async (source) => {
  const sheet = path.join(root, "entry.css");
  await writeFile(sheet, source);
  await expect(
    compileAuthoredCss(sheet, { sourceDir: root, rootDir: root }, []),
  ).rejects.toThrow();
});

test("follows real paths before reading an imported stylesheet", async () => {
  const outside = await mkdtemp(path.join(os.tmpdir(), "other-project-"));
  try {
    await writeFile(path.join(outside, "other.css"), ".other{}");
    await symlink(path.join(outside, "other.css"), path.join(root, "link.css"));
    const sheet = path.join(root, "entry.css");
    await writeFile(sheet, '@import "./link.css";');
    await expect(
      compileAuthoredCss(sheet, { sourceDir: root, rootDir: root }, []),
    ).rejects.toThrow(/inside the project/);
  } finally {
    await rm(outside, { recursive: true, force: true });
  }
});

test("compiles project styles and scans supplied UI content for Tailwind utilities", async () => {
  const sheet = path.join(root, "entry.css");
  await writeFile(sheet, '@import "tailwindcss"; @import "./theme.css";');
  await writeFile(
    path.join(root, "theme.css"),
    "@theme { --color-brand: #123; }",
  );
  const css = await compileAuthoredCss(
    sheet,
    { sourceDir: root, rootDir: root },
    [{ path: "ui/main.tsx", content: '<div className="bg-brand h-11"/>' }],
  );
  expect(css).toContain(".bg-brand");
  expect(css).toContain(".h-11");
});

test("loads both public table styles from the installed project package", async () => {
  const sourceDir = path.join(root, "src");
  const table = path.join(root, "node_modules/@dreamboard-games/table");
  await mkdir(sourceDir);
  await mkdir(table, { recursive: true });
  await writeFile(
    path.join(table, "package.json"),
    JSON.stringify({
      name: "@dreamboard-games/table",
      exports: {
        "./styles.css": "./core.css",
        "./free-play.css": "./manual.css",
      },
    }),
  );
  await writeFile(path.join(table, "core.css"), ".core {color: red}");
  await writeFile(path.join(table, "manual.css"), ".manual {color: blue}");
  const sheet = path.join(sourceDir, "entry.css");
  await writeFile(
    sheet,
    '@import "@dreamboard-games/table/styles.css"; @import "@dreamboard-games/table/free-play.css";',
  );
  const css = await compileAuthoredCss(sheet, { sourceDir, rootDir: root }, []);
  expect(css).toContain(".core");
  expect(css).toContain(".manual");
});

test.each([
  [
    "drop-shadow filter on card images",
    ".hand .db-image-card > img { filter: sepia(0.07) drop-shadow(-3px 2px 6px #0006); }",
    /drop-shadow\(\)/,
  ],
  [
    "nested filters across card wrapper and card image",
    ".hand .db-card { filter: brightness(0.6); } .hand .db-image-card > img { filter: sepia(0.07); }",
    /nest CSS filters/,
  ],
  ["100vh viewport sizing", ".stage { height: 100vh; }", /100dvh/],
  [
    "transition: all on a card selector",
    ".ot-card .db-card { transition: all 180ms ease; }",
    /transition: all/,
  ],
  [
    "unscoped transform-style: preserve-3d",
    ".ot-flip-inner { position: relative; transform-style: preserve-3d; }",
    /Scope `transform-style: preserve-3d`/,
  ],
])("rejects Safari-breaking authored CSS: %s", async (_name, css, pattern) => {
  const sheet = path.join(root, "entry.css");
  await writeFile(sheet, css);
  await expect(
    compileAuthoredCss(sheet, { sourceDir: root, rootDir: root }, []),
  ).rejects.toThrow(pattern);
});

test("allows single-layer card image filters with box-shadow and scoped 3D flip rules", async () => {
  const sheet = path.join(root, "entry.css");
  await writeFile(
    sheet,
    `
      .stage { height: 100dvh; overscroll-behavior: none; }
      .hand .db-image-card > img {
        border-radius: 0.5rem;
        box-shadow: -3px 2px 6px rgb(0 0 0 / 0.38);
        filter: sepia(0.07) brightness(0.98);
      }
      .hand .ot-card:not([data-legal]) .db-image-card > img {
        filter: sepia(0.07) brightness(0.58) saturate(0.68);
      }
      .hand .db-card { transition: transform 180ms ease; }
      .ot-card[data-market-flip] .ot-flip-inner { transform-style: preserve-3d; }
      .toy-flip { transform-style: preserve-3d; animation: flip-in 320ms ease both; }
    `,
  );
  const compiled = await compileAuthoredCss(
    sheet,
    { sourceDir: root, rootDir: root },
    [],
  );
  expect(compiled).toContain("box-shadow");
  expect(compiled).toContain("preserve-3d");
});

test("skips authored Safari CSS linting for installed @dreamboard-games/table sheets even when sourceDir === rootDir", async () => {
  const table = path.join(root, "node_modules/@dreamboard-games/table");
  await mkdir(table, { recursive: true });
  await writeFile(
    path.join(table, "package.json"),
    JSON.stringify({
      name: "@dreamboard-games/table",
      exports: { "./styles.css": "./styles.css" },
    }),
  );
  await writeFile(
    path.join(table, "styles.css"),
    ".db-image-card > img { filter: drop-shadow(0 2px 4px #0004); }",
  );
  const sheet = path.join(root, "entry.css");
  await writeFile(sheet, '@import "@dreamboard-games/table/styles.css";');
  const compiled = await compileAuthoredCss(
    sheet,
    { sourceDir: root, rootDir: root },
    [],
  );
  expect(compiled).toContain(".db-image-card");
});

test("attributes nested CSS declarations only to their owning rule", async () => {
  const sheet = path.join(root, "entry.css");
  await writeFile(
    sheet,
    `.hand-card { .db-image-card > img { filter: sepia(0.1); } }`,
  );
  const compiled = await compileAuthoredCss(
    sheet,
    { sourceDir: root, rootDir: root },
    [],
  );
  expect(compiled).toContain("sepia(0.1)");
});
