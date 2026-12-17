import { readFile } from "node:fs/promises";
import path from "node:path";
import { expect, test } from "vitest";

const srcDir = path.resolve(import.meta.dirname);

async function readSrc(relativePath: string) {
  return readFile(path.join(srcDir, relativePath), "utf8");
}

function stripCssComments(css: string) {
  return css.replaceAll(/\/\*[\s\S]*?\*\//g, "");
}

test("table card stylesheets never apply filter: drop-shadow() to card faces or swipe ghosts", async () => {
  const tokens = stripCssComments(await readSrc("styles/tokens.css"));
  const table = stripCssComments(await readSrc("styles/table.css"));
  const stage = stripCssComments(await readSrc("styles/stage.css"));

  // .db-image-card > img must use box-shadow rather than filter: drop-shadow(),
  // otherwise any filter on .db-card creates nested filters that break iOS/iPadOS Safari compositing.
  const imageCardBlock = tokens.match(/\.db-image-card\s*>\s*img\s*\{[^}]*\}/);
  expect(imageCardBlock).not.toBeNull();
  expect(imageCardBlock![0]).not.toMatch(/\bfilter\s*:/);
  expect(imageCardBlock![0]).toMatch(/\bbox-shadow\s*:/);

  // Swipe ghosts wrap card faces and must not apply a drop-shadow filter on the wrapper.
  const swipeGhostBlock = table.match(/\.db-card-swipe-ghost\s*\{[^}]*\}/);
  expect(swipeGhostBlock).not.toBeNull();
  expect(swipeGhostBlock![0]).not.toMatch(/\bfilter\s*:/);

  // TableStage locks overscroll so mobile Safari does not rubber-band or pull-to-refresh.
  const stageBlock = stage.match(/\.db-table-stage\s*\{[^}]*\}/);
  expect(stageBlock).not.toBeNull();
  expect(stageBlock![0]).toMatch(/overscroll-behavior\s*:\s*none/);
});

test("CardFlightLayer and TutorialOverlay avoid nested filters on card wrappers", async () => {
  const flight = await readSrc("components/card-flight.tsx");
  const learning = await readSrc("components/learning.tsx");

  expect(flight).not.toContain("ghost.style.filter");
  expect(flight).toContain("ghost.style.boxShadow");
  expect(learning).not.toMatch(/\[data-card\]\$\{notCards\}[^`]*filter\s*:/);
});
