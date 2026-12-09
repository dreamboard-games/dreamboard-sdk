import rebaseUrls from "@csstools/postcss-rebase-url";
import { Scanner } from "@tailwindcss/oxide";
import autoprefixer from "autoprefixer";
import { readFile, realpath } from "node:fs/promises";
import { createRequire } from "node:module";
import path from "node:path";
import postcss from "postcss";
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

// Tailwind invokes these loaders recursively, including for @reference and imported sheets.
export async function compileAuthoredCss(
  file: string,
  workspace: { sourceDir: string; rootDir: string },
  files: readonly SourceFile[],
): Promise<string> {
  const root = await realpath(workspace.sourceDir);
  const entryPath = await realpath(file);
  const readSheet = async (candidate: string, allowedRoot = root) => {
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
        return readSheet(entry, packageRoot);
      }
      return readSheet(
        id === "tailwindcss" ? tailwindEntry : path.resolve(base, id),
      );
    },
  });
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
