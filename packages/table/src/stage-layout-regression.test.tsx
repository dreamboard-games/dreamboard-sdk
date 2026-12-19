import { readFile } from "node:fs/promises";
import path from "node:path";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { GlobalRegistrator } from "@happy-dom/global-registrator";
import { afterEach, beforeEach, expect, test } from "vitest";
import { RuleSection, RuleSheet } from "./components/learning";
import { TableSheet } from "./components/table-stage";

const srcDir = path.resolve(import.meta.dirname);

async function readSrc(relativePath: string) {
  return readFile(path.join(srcDir, relativePath), "utf8");
}

function stripCssComments(css: string) {
  return css.replaceAll(/\/\*[\s\S]*?\*\//g, "");
}

beforeEach(() => {
  GlobalRegistrator.register();
  (
    globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
  ).IS_REACT_ACT_ENVIRONMENT = true;
});

afterEach(() => {
  document.body.innerHTML = "";
  document.documentElement.removeAttribute("data-db-stage-corners");
  GlobalRegistrator.unregister();
});

test("ActionDock stacks above Hand overflow and centers actions", async () => {
  const stage = stripCssComments(await readSrc("styles/stage.css"));

  const actionsBlock = stage.match(/\.db-stage-actions\s*\{[^}]*\}/);
  expect(actionsBlock).not.toBeNull();
  expect(actionsBlock![0]).toMatch(/position\s*:\s*relative/);
  expect(actionsBlock![0]).toMatch(/z-index\s*:\s*2/);
  expect(actionsBlock![0]).toMatch(/margin-inline\s*:\s*auto/);
  expect(actionsBlock![0]).toMatch(/min-height\s*:/);

  const buttonsBlock = stage.match(/\.db-stage-buttons\s*\{[^}]*\}/);
  expect(buttonsBlock).not.toBeNull();
  expect(buttonsBlock![0]).toMatch(/justify-content\s*:\s*center/);

  const promptBlock = stage.match(/\.db-stage-prompt\s*\{[^}]*\}/);
  expect(promptBlock).not.toBeNull();
  expect(promptBlock![0]).toMatch(/text-align\s*:\s*center/);
});

test("TableStage header uses auto height, compact h1, and corner breathing room", async () => {
  const stage = stripCssComments(await readSrc("styles/stage.css"));

  const topBlock = stage.match(
    /\.db-table-stage\s+\.db-table-table-top\s*\{[^}]*\}/,
  );
  expect(topBlock).not.toBeNull();
  expect(topBlock![0]).toMatch(/height\s*:\s*auto/);

  const h1Block = stage.match(
    /\.db-table-stage\s+\.db-table-table-top\s+h1\s*\{[^}]*\}/,
  );
  expect(h1Block).not.toBeNull();
  expect(h1Block![0]).toMatch(/font-size\s*:/);

  expect(stage).toMatch(
    /margin-inline\s*:\s*calc\(var\(--db-host-inset-top,\s*0px\)\s*\+\s*0\.5rem\)/,
  );
  expect(stage).toMatch(
    /\.db-table-stage\[data-layout="board"\]\s*\.db-board-shell/,
  );
});

test("RuleSheet dark-table surface sets --secondary and collapses chrome inside TableSheet", async () => {
  const learning = stripCssComments(await readSrc("styles/learning.css"));

  const tableSurface = learning.match(
    /\.db-rule-sheet\[data-surface="table"\]\s*\{[^}]*\}/,
  );
  expect(tableSurface).not.toBeNull();
  expect(tableSurface![0]).toMatch(/--secondary\s*:/);

  const nestedSheet = learning.match(
    /\.db-stage-sheet\s+\.db-rule-sheet\s*\{[^}]*\}/,
  );
  expect(nestedSheet).not.toBeNull();
  expect(nestedSheet![0]).toMatch(/overflow\s*:\s*visible/);
  expect(learning).toMatch(
    /\.db-stage-sheet\s+\.db-rule-sheet\s*>\s*header:first-child\s*\{[^}]*display\s*:\s*none/,
  );
});

test("RuleSheet skips host corner claims when nested inside TableSheet", () => {
  const host = document.createElement("div");
  document.body.append(host);
  const root = createRoot(host);

  act(() => {
    root.render(
      <TableSheet open title="How to play" surface="table">
        <RuleSheet title="Reaper's Oath" surface="table">
          <RuleSection title="Play">
            <p>Follow suit if you can.</p>
          </RuleSection>
        </RuleSheet>
      </TableSheet>,
    );
  });

  expect(document.documentElement.hasAttribute("data-db-stage-corners")).toBe(
    false,
  );

  act(() => {
    root.render(
      <RuleSheet title="Reaper's Oath" surface="table">
        <RuleSection title="Play">
          <p>Follow suit if you can.</p>
        </RuleSection>
      </RuleSheet>,
    );
  });

  expect(document.documentElement.hasAttribute("data-db-stage-corners")).toBe(
    true,
  );

  act(() => {
    root.unmount();
  });
});
