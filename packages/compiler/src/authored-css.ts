import rebaseUrls from "@csstools/postcss-rebase-url";
import { Scanner } from "@tailwindcss/oxide";
import autoprefixer from "autoprefixer";
import { readFile, realpath } from "node:fs/promises";
import { createRequire } from "node:module";
import path from "node:path";
import postcss, { type Declaration, type Root, type Rule } from "postcss";
import { compile } from "tailwindcss";
import type { SourceFile } from "./source-types.js";

const require = createRequire(import.meta.url);
const tailwindEntry = require.resolve("tailwindcss/index.css");
const toolStyles = path.dirname(tailwindEntry);
const tableStyles = new Set([
  "@dreamboard-games/table/styles.css",
  "@dreamboard-games/table/free-play.css",
]);

function inside(root: string, file: string): boolean {
  const relative = path.relative(root, file);
  return (
    relative !== ".." &&
    !relative.startsWith(`..${path.sep}`) &&
    !path.isAbsolute(relative)
  );
}

const CARD_IMAGE_SELECTOR =
  /(?:\.db-image-card(?:\s*>\s*|\s+)img\b|\.db-card\b[^,]*\bimg\b)/;
const CARD_WRAPPER_SELECTOR =
  /(?:\.db-card\b|\[data-card(?:=|\])|\[data-hand-card(?:=|\])|(?:\.[a-z0-9_-]*card(?:-[a-z0-9_-]+)?\b))/i;
const CARD_TRANSITION_SELECTOR =
  /(?:\.db-card\b|\.db-image-card\b|\[data-card(?:=|\])|\[data-hand-card(?:=|\])|(?:\.[a-z0-9_-]*-card\b))/i;
const SCOPED_3D_SELECTOR = /(?:\[|:(?:hover|focus|active|checked|target)\b)/;
const PLAIN_100VH = /\b100vh\b/i;

function splitSelectors(selector: string): string[] {
  return selector
    .split(",")
    .map((part) => part.trim())
    .filter(Boolean);
}

function isNonNoneFilter(value: string): boolean {
  const normalized = value.trim().toLowerCase();
  return (
    normalized !== "" &&
    normalized !== "none" &&
    normalized !== "initial" &&
    normalized !== "unset" &&
    normalized !== "inherit"
  );
}

function hasCardWrapperTarget(selector: string): boolean {
  return splitSelectors(selector).some(
    (part) =>
      CARD_WRAPPER_SELECTOR.test(part) &&
      !CARD_IMAGE_SELECTOR.test(part) &&
      !/\bimg\s*$/i.test(part),
  );
}

function hasCardImageTarget(selector: string): boolean {
  return splitSelectors(selector).some((part) =>
    CARD_IMAGE_SELECTOR.test(part),
  );
}

function hasCardTransitionTarget(selector: string): boolean {
  return splitSelectors(selector).some((part) =>
    CARD_TRANSITION_SELECTOR.test(part),
  );
}

function ruleDeclaresActive3dMotion(rule: Rule): boolean {
  let hasMotion = false;
  rule.each((node) => {
    if (node.type !== "decl") return;
    const prop = node.prop.toLowerCase();
    if (
      (prop === "animation" || prop === "animation-name") &&
      node.value.trim().toLowerCase() !== "none"
    ) {
      hasMotion = true;
    }
    if (
      prop === "transform" &&
      /(?:rotate[xyz3d]|perspective|translatez|translate3d)/i.test(node.value)
    ) {
      hasMotion = true;
    }
  });
  return hasMotion;
}

function resolveRuleSelector(rule: Rule): string {
  const chain: string[] = [];
  let current: Rule | undefined = rule;
  while (current) {
    chain.unshift(current.selector);
    current = current.parent?.type === "rule" ? current.parent : undefined;
  }
  return chain.reduce((acc, next) =>
    splitSelectors(acc)
      .flatMap((outer) =>
        splitSelectors(next).map((inner) =>
          inner.includes("&")
            ? inner.replaceAll("&", outer)
            : `${outer} ${inner}`,
        ),
      )
      .join(", "),
  );
}

function ruleDeclaresTransitionAll(decl: Declaration): boolean {
  const prop = decl.prop.toLowerCase();
  if (prop !== "transition" && prop !== "transition-property") return false;
  return decl.value
    .split(",")
    .some((segment) => /\ball\b/i.test(segment.trim()));
}

interface AuthoredCssFilterUsage {
  wrapperFilter?: Declaration;
  imageFilter?: Declaration;
}

function lintAuthoredSheet(ast: Root, filters: AuthoredCssFilterUsage): void {
  ast.walkRules((rule) => {
    const selector = resolveRuleSelector(rule);
    const targetsCardImage = hasCardImageTarget(selector);
    const targetsCardWrapper = hasCardWrapperTarget(selector);
    const targetsCardTransition = hasCardTransitionTarget(selector);

    rule.each((node) => {
      if (node.type !== "decl") return;
      const decl = node;
      const prop = decl.prop.toLowerCase();
      const value = decl.value;

      if (PLAIN_100VH.test(value)) {
        throw decl.error(
          "Use 100dvh (or 100% inside TableStage) instead of 100vh so iOS Safari's dynamic address bar does not clip or scroll the table.",
        );
      }

      if (prop === "filter" && isNonNoneFilter(value)) {
        if (targetsCardImage && /\bdrop-shadow\s*\(/i.test(value)) {
          throw decl.error(
            "Avoid filter: drop-shadow() on card images (.db-image-card > img); use box-shadow with border-radius instead so iOS/iPadOS Safari does not mis-composite cards.",
          );
        }
        if (targetsCardImage) {
          filters.imageFilter ??= decl;
        }
        if (targetsCardWrapper) {
          filters.wrapperFilter ??= decl;
        }
      }

      if (targetsCardTransition && ruleDeclaresTransitionAll(decl)) {
        throw decl.error(
          "Avoid `transition: all` on card selectors; list specific properties (such as transform or opacity) to prevent unintended filter/layout transitions on mobile Safari.",
        );
      }

      if (
        prop === "transform-style" &&
        value.trim().toLowerCase() === "preserve-3d"
      ) {
        const allScoped = splitSelectors(selector).every((part) =>
          SCOPED_3D_SELECTOR.test(part),
        );
        if (!allScoped && !ruleDeclaresActive3dMotion(rule)) {
          throw decl.error(
            "Scope `transform-style: preserve-3d` to an active flip state (e.g. `[data-flipping]`) or a rule that runs a 3D flip animation, rather than leaving resting cards in a 3D context on Safari.",
          );
        }
      }
    });
  });
}

// Tailwind invokes these loaders recursively, including for @reference and imported sheets.
export async function compileAuthoredCss(
  file: string,
  workspace: { sourceDir: string; rootDir: string },
  files: readonly SourceFile[],
): Promise<string> {
  const root = await realpath(workspace.sourceDir);
  const entryPath = await realpath(file);
  const authoredFilters: AuthoredCssFilterUsage = {};
  const readSheet = async (
    candidate: string,
    allowedRoot = root,
    isAuthored = true,
  ) => {
    const resolved = await realpath(candidate);
    if (
      !resolved.endsWith(".css") ||
      !(inside(allowedRoot, resolved) || inside(toolStyles, resolved))
    ) {
      throw new Error(
        "CSS imports must resolve to stylesheets inside the project.",
      );
    }
    const content = await readFile(resolved, "utf8");
    const ast = postcss.parse(content, { from: resolved });
    ast.walkAtRules((rule) => {
      if (["config", "plugin"].includes(rule.name.toLowerCase())) {
        throw rule.error(
          `Authored CSS cannot load JavaScript with @${rule.name}.`,
        );
      }
      if (["import", "reference"].includes(rule.name.toLowerCase())) {
        // Tailwind passes URL imports through without calling loadStylesheet.
        const id = /^["']([^"']+)["']/.exec(rule.params)?.[1];
        if (
          !id ||
          !(
            id.startsWith("./") ||
            id.startsWith("../") ||
            id === "tailwindcss" ||
            tableStyles.has(id)
          )
        ) {
          throw rule.error(
            "CSS imports must be relative stylesheets, tailwindcss, or a public table stylesheet.",
          );
        }
      }
    });
    if (
      isAuthored &&
      inside(root, resolved) &&
      !resolved.split(path.sep).includes("node_modules")
    ) {
      lintAuthoredSheet(ast, authoredFilters);
    }
    // Tailwind flattens imports before esbuild sees them. Keep each declaration's
    // source path in the AST while rebasing its URLs against the bundle entry.
    const css =
      path.dirname(resolved) === path.dirname(entryPath)
        ? content
        : (await postcss([rebaseUrls()]).process(ast, { from: entryPath })).css;
    return { path: resolved, base: path.dirname(resolved), content: css };
  };
  const entry = await readSheet(file);
  const compiler = await compile(entry.content, {
    base: entry.base,
    from: entry.path,
    async loadModule() {
      throw new Error("Authored CSS cannot load JavaScript.");
    },
    async loadStylesheet(id, base) {
      if (tableStyles.has(id)) {
        const packageRoot = await realpath(
          path.join(workspace.rootDir, "node_modules/@dreamboard-games/table"),
        );
        const entry = createRequire(
          path.join(packageRoot, "package.json"),
        ).resolve(id);
        return readSheet(entry, packageRoot, false);
      }
      return readSheet(
        id === "tailwindcss" ? tailwindEntry : path.resolve(base, id),
        root,
        id !== "tailwindcss",
      );
    },
  });
  if (authoredFilters.wrapperFilter && authoredFilters.imageFilter) {
    throw authoredFilters.wrapperFilter.error(
      "Do not nest CSS filters on both a card wrapper (.db-card / [data-card]) and its image (.db-image-card > img): iOS/iPadOS Safari mis-composites nested card filters. Keep dimming/tinting on a single layer (or use an opacity overlay) and use box-shadow for shadows.",
    );
  }
  if (compiler.sources.length || (compiler.root && compiler.root !== "none")) {
    throw new Error(
      "CSS source path directives are unsupported. Project files are scanned automatically.",
    );
  }
  const candidates = new Scanner({ sources: [] }).scanFiles(
    files.map(({ path: name, content }) => ({
      content,
      extension: path.extname(name).slice(1),
    })),
  );
  return (
    await postcss([autoprefixer]).process(compiler.build(candidates), {
      from: entry.path,
    })
  ).css;
}
