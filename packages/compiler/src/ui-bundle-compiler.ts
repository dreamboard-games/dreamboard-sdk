import { TutorialDefinitionSchema } from "@dreamboard-games/sdk";
import * as esbuild from "esbuild";
import fs from "node:fs/promises";
import { compileAuthoredCss } from "./authored-css.js";
import path from "path";
import type { SourceFile } from "./source-types.js";
import type { CompilerDiagnostic as CompilationDiagnostic } from "./diagnostics.js";
import {
  TypeScriptProjectCompiler,
  type PreparedTypeScriptWorkspace,
} from "./typescript-project-compiler.js";
import { type TrackerFactory, withoutMeasurements } from "./measure.js";
import {
  WorkspacePreparationError,
  CompilerWorkspaceContext,
  PreparedCompilerWorkspace,
} from "./workspace.js";
import type {
  CompilationOutcome,
  UiCompilationInput,
  UiProjectCompiler,
} from "./compiler-ports.js";

type FileCompilationDiagnostic = Extract<
  CompilationDiagnostic,
  { type: "file" }
>;
type ProjectCompilationDiagnostic = Extract<
  CompilationDiagnostic,
  { type: "project" }
>;

/**
 * UI bundler service
 * Bundles React/TypeScript UI plugins into single HTML files using esbuild.
 */
export class UiBundleCompiler implements UiProjectCompiler {
  private static readonly MAX_OUTPUT_SIZE = 5 * 1024 * 1024; // 5MB

  constructor(
    private readonly typescriptService: TypeScriptProjectCompiler,
    private readonly trackerFactory: TrackerFactory = withoutMeasurements,
  ) {}

  async compile(input: UiCompilationInput): Promise<CompilationOutcome> {
    return this.bundle(
      [...input.files],
      input.requestId,
      input.timestamp,
      input.entryPoint ?? "ui/index.tsx",
      input.minify ?? true,
      input.target ?? "es2022",
      input.workspaceContext,
      input.binaryAssetPaths,
    );
  }

  /**
   * Bundle React/TypeScript files into a single HTML file
   */
  async bundle(
    files: SourceFile[],
    requestId: string,
    timestamp: string,
    entryPoint: string = "ui/index.tsx",
    minify: boolean = true,
    target: "es2022" = "es2022",
    workspaceContext?: CompilerWorkspaceContext,
    binaryAssetPaths: readonly string[] = [],
  ): Promise<CompilationOutcome> {
    // Authored modules are compiled as ordinary source files.
    const preparedFiles = files;
    const perf = this.trackerFactory(
      "ui-bundle",
      {
        requestId,
        timestamp,
        entryPoint,
        target,
        workspaceTarget: workspaceContext?.target ?? "ui",
        fileCount: preparedFiles.length,
        totalInputBytes: preparedFiles.reduce(
          (sum, file) => sum + file.content.length,
          0,
        ),
        minify,
      },
      workspaceContext,
    );

    try {
      // Convert SourceFile to FileInfo for type checking (add required fields)
      // Typechecking and bundling share the same ordinary source modules.
      // Only TypeScript files become tsconfig roots.
      const filesWithInfo = perf.measureSync("prepare-typecheck-input", () =>
        preparedFiles
          .filter((f) => !f.path.includes("__fixtures__"))
          .map((f) => ({
            path: f.path,
            content: f.content,
            size: f.content.length,
          })),
      );

      // Check TypeScript types before bundling (reuse existing type checker)
      const resolvedWorkspaceContext = workspaceContext ?? { target: "ui" };
      const uiRootFilePaths = filesWithInfo
        .filter((file) => this.isUiRootSourcePath(file.path))
        .map((file) => file.path);
      const typeCheckResult = await perf.measure("typescript-check", () =>
        this.typescriptService.checkTypesWithWorkspace(
          filesWithInfo,
          requestId,
          timestamp,
          {
            skipExternalDependencies: true,
            rootFilePaths: uiRootFilePaths,
          },
          resolvedWorkspaceContext,
        ),
      );
      const typeDiagnostics = typeCheckResult.diagnostics;

      if (typeDiagnostics.length > 0) {
        perf.logSummary("error", {
          diagnosticCount: typeDiagnostics.length,
        });
        return {
          kind: "rejected",
          diagnostics: typeDiagnostics.map((diagnostic) => {
            if (
              diagnostic.type !== "file" ||
              diagnostic.code !== "TS2307" ||
              !typeCheckResult.workspace
            )
              return diagnostic;
            const specifier = /Cannot find module ['"]([^'"]+)['"]/.exec(
              diagnostic.message,
            )?.[1];
            if (!specifier?.startsWith(".")) return diagnostic;
            const asset = path
              .relative(
                typeCheckResult.workspace.sourceDir,
                path.resolve(path.dirname(diagnostic.file), specifier),
              )
              .split(path.sep)
              .join("/");
            return binaryAssetPaths.includes(asset)
              ? {
                  ...diagnostic,
                  code: "binary_asset_import",
                  message: binaryAssetMessage(asset),
                }
              : diagnostic;
          }),
        };
      }

      if (!typeCheckResult.workspace) {
        throw new Error("UI typecheck completed without a prepared workspace.");
      }
      const workspace = typeCheckResult.workspace;
      await perf.measure("prepare-bundle-tsconfig", () =>
        this.writeBundleTsConfig(workspace),
      );
      const resolvedEntryPoint = path.join(
        workspace.sourceDir,
        entryPoint.replace(/^\/+/, ""),
      );
      const bundleOutputPath = path.join(workspace.outputDir, "ui-bundle.js");

      // Bundle with esbuild
      const result = await perf.measure("esbuild-bundle", () =>
        esbuild.build({
          entryPoints: [resolvedEntryPoint],
          bundle: true,
          write: false,
          outfile: bundleOutputPath,
          format: "iife",
          platform: "browser",
          target,
          minify,

          jsx: "automatic",
          jsxImportSource: "react",
          treeShaking: true,
          sourcemap: false,
          loader: {
            ".svg": "dataurl",
            ".png": "dataurl",
            ".jpg": "dataurl",
            ".jpeg": "dataurl",
            ".gif": "dataurl",
            ".webp": "dataurl",
            ".woff": "dataurl",
            ".woff2": "dataurl",
            ".ttf": "dataurl",
            ".otf": "dataurl",
          },
          plugins: [
            this.createStylesPlugin(workspace, files),
            {
              name: "runtime-binary-assets",
              setup(build) {
                build.onResolve({ filter: /^\./ }, (args) => {
                  const asset = path
                    .relative(
                      workspace.sourceDir,
                      path.resolve(args.resolveDir, args.path),
                    )
                    .split(path.sep)
                    .join("/");
                  return binaryAssetPaths.includes(asset)
                    ? { errors: [{ text: binaryAssetMessage(asset) }] }
                    : undefined;
                });
              },
            },
          ],
          logLevel: "silent",
          absWorkingDir: workspace.rootDir,
          tsconfig: workspace.tsConfigPath,
          nodePaths: [
            path.join(workspace.sourceDir, "node_modules"),
            path.join(workspace.rootDir, "node_modules"),
          ],
        }),
      );

      // Check for errors
      if (result.errors && result.errors.length > 0) {
        const diagnostics = this.convertEsbuildErrors(result.errors);
        perf.logSummary("error", {
          diagnosticCount: diagnostics.length,
          esbuildErrorCount: result.errors.length,
        });

        return {
          kind: "rejected",
          diagnostics,
        };
      }

      // Get bundled JavaScript
      const bundledJs = result.outputFiles?.find((file) =>
        file.path.endsWith(".js"),
      )?.text;
      if (bundledJs === undefined)
        throw new Error("UI compiler did not emit JavaScript.");

      // Check size limit
      if (bundledJs.length > UiBundleCompiler.MAX_OUTPUT_SIZE) {
        perf.logSummary("error", {
          bundleJsBytes: bundledJs.length,
          maxOutputBytes: UiBundleCompiler.MAX_OUTPUT_SIZE,
        });
        return {
          kind: "rejected",
          diagnostics: [
            {
              type: "project",
              category: "system",
              message: `Bundled output exceeds maximum size of ${UiBundleCompiler.MAX_OUTPUT_SIZE / 1024 / 1024}MB`,
              severity: "error",
              code: "bundle_output_too_large",
              context: {
                file: entryPoint,
                details: `Output size: ${(bundledJs.length / 1024 / 1024).toFixed(2)}MB`,
              },
            },
          ],
        };
      }

      const bundledCss =
        result.outputFiles?.find((file) => file.path.endsWith(".css"))?.text ??
        "";

      const tutorialFile = files.find(
        (file) => file.path === "ui/tutorial.json",
      );
      let tutorialJson: string | undefined;
      if (tutorialFile) {
        try {
          tutorialJson = JSON.stringify(
            TutorialDefinitionSchema.parse(JSON.parse(tutorialFile.content)),
          ).replaceAll("<", "\\u003c");
        } catch (error) {
          return {
            kind: "rejected",
            diagnostics: [
              {
                type: "project",
                category: "project",
                severity: "error",
                code: "invalid_tutorial",
                message: String(error),
                context: { file: tutorialFile.path },
              },
            ],
          };
        }
      }
      const modes: ("rules" | "tutorial")[] = [
        ...(files.some((file) => file.path === "ui/rules.tsx")
          ? ["rules" as const]
          : []),
        ...(tutorialFile ? ["tutorial" as const] : []),
      ];
      // The first line after the doctype is compiler-owned. Hosts can discover modes
      // before evaluating or parsing authored code.
      const marker = modes.length
        ? `<!-- dreamboard-learning ${modes.join(" ")} -->\n`
        : "";
      // Inject bundled JS and CSS into HTML template
      const html = perf.measureSync("build-html-document", () =>
        this.buildHtmlDocument(bundledJs, bundledCss, marker, tutorialJson),
      );

      perf.logSummary("success", {
        typecheckFileCount: filesWithInfo.length,
        cssFileCount: preparedFiles.filter((f) => f.path.endsWith(".css"))
          .length,
        bundleJsBytes: bundledJs.length,
        processedCssBytes: bundledCss.length,
        htmlBytes: html.length,
      });

      return {
        kind: "compiled",
        artifacts: [
          {
            path: "dist/ui/bundle.html",
            ...(modes.length ? { learningModes: modes } : {}),
            contentType: "text/html; charset=utf-8",
            bytes: Buffer.from(html, "utf8"),
          },
        ],
      };
    } catch (error) {
      // Workspace adapters own dependency installation and report their failures at the caller.
      if (error instanceof WorkspacePreparationError) throw error.cause;
      perf.logSummary("error", {
        error:
          error instanceof Error ? error.message : "Unknown bundling error",
      });
      return {
        kind: "rejected",
        diagnostics: [
          {
            type: "project",
            category: "system",
            message:
              error instanceof Error ? error.message : "Unknown bundling error",
            severity: "error",
            code: "bundle_failed",
            context: {
              file: entryPoint,
              details: error instanceof Error ? error.stack : undefined,
            },
          },
        ],
      };
    }
  }

  private createStylesPlugin(
    workspace: PreparedCompilerWorkspace,
    files: SourceFile[],
  ): esbuild.Plugin {
    return {
      name: "authored-styles",
      setup(build) {
        build.onLoad({ filter: /\.css$/ }, async ({ path: filePath }) => {
          return {
            contents: await compileAuthoredCss(filePath, workspace, files),
            loader: "css",
            resolveDir: path.dirname(filePath),
          };
        });
      },
    };
  }

  private async writeBundleTsConfig(
    workspace: PreparedTypeScriptWorkspace,
  ): Promise<void> {
    const tsConfig = {
      extends: workspace.authoredConfig,
      compilerOptions: {
        target: "ES2022",
        rootDir: "./src",
        outDir: "./out",
        module: "ES2022",
        moduleResolution: "Bundler",
        strict: true,
        esModuleInterop: true,
        skipLibCheck: true,
        forceConsistentCasingInFileNames: true,
        allowSyntheticDefaultImports: true,
        sourceMap: false,
        declaration: false,
        noEmit: true,
        resolveJsonModule: true,
        jsx: "react-jsx",
        jsxImportSource: "react",
      },
      exclude: ["./out", "./node_modules"],
    };

    await fs.writeFile(
      workspace.tsConfigPath,
      `${JSON.stringify(tsConfig, null, 2)}\n`,
      "utf8",
    );
  }

  private isUiSourcePath(filePath: string): boolean {
    if (
      filePath === "package.json" ||
      filePath === "pnpm-lock.yaml" ||
      /^tailwind\.config\.(js|ts|cjs|mjs)$/.test(filePath) ||
      /^postcss\.config\.(js|ts|cjs|mjs)$/.test(filePath)
    ) {
      return false;
    }

    return (
      filePath.endsWith(".ts") ||
      filePath.endsWith(".tsx") ||
      filePath.endsWith(".d.ts") ||
      filePath.endsWith(".js") ||
      filePath.endsWith(".jsx")
    );
  }

  private isUiRootSourcePath(filePath: string): boolean {
    return (
      (filePath.startsWith("shared/") || filePath.startsWith("ui/")) &&
      this.isUiSourcePath(filePath)
    );
  }

  private buildHtmlDocument(
    bundledJs: string,
    processedCss: string,
    marker: string,
    tutorialJson?: string,
  ): string {
    // Escape sequences that would break when embedded in a <script> tag
    const escapedJs = this.escapeForScriptTag(bundledJs);

    // Early error handler script - catches errors before and during bundle execution
    // This runs BEFORE the bundled JS to catch any initialization errors
    const earlyErrorHandler = `
(function() {
  var sendError = function(msg, code, stack) {
    console.warn('[Plugin Early Error] ' + code + ':', msg, stack || '');
    try {
      window.parent.postMessage({
        protocol: 'dreamboard.plugin.early-error', version: 1,
        message: String(msg).slice(0, 2048), code: code,
        stack: stack ? String(stack).slice(0, 8192) : undefined
      }, '*');
    } catch (e) {
      console.warn('[Plugin Early Error] Failed to send error to parent:', e);
    }
  };

  window.onerror = function(message, source, lineno, colno, error) {
    var errorMsg = typeof message === 'string' ? message : (error && error.message) || 'Unknown error';
    var location = source ? ' at ' + source + ':' + lineno + ':' + colno : '';
    sendError(errorMsg + location, 'UNCAUGHT_ERROR', error && error.stack);
    return false;
  };

  window.onunhandledrejection = function(event) {
    var reason = event.reason;
    var message = reason instanceof Error ? reason.message :
                  typeof reason === 'string' ? reason :
                  JSON.stringify(reason);
    var stack = reason instanceof Error ? reason.stack : undefined;
    sendError(message, 'UNHANDLED_REJECTION', stack);
  };

  console.log('[Plugin] Early error handlers registered');
})();
`;

    // Build HTML by concatenation - no special character issues
    return `<!DOCTYPE html>
${marker}<html lang="en">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>Dreamboard UI Plugin</title>
  ${tutorialJson ? `<script type="application/json" id="dreamboard-tutorial">${tutorialJson}</script>` : ""}
  <style>${processedCss}</style>
</head>
<body>
  <div id="root"></div>
  <script>${earlyErrorHandler}</script>
  <script>${escapedJs}</script>
</body>
</html>`;
  }

  /**
   * Escape JavaScript code for safe embedding in an inline <script> tag
   */
  private escapeForScriptTag(js: string): string {
    return (
      js
        // </script> would prematurely close the script tag (case insensitive)
        .replace(/<\/script/gi, "<\\/script")
        // <!-- would start an HTML comment
        .replace(/<!--/g, "<\\!--")
    );
  }

  /**
   * Convert esbuild errors to structured error objects
   */
  private convertEsbuildErrors(
    errors: esbuild.Message[],
  ): CompilationDiagnostic[] {
    return errors.map((error) => {
      const message = error.text;
      const severity = "error" as const;

      // File-specific error
      if (error.location?.file && error.location?.line !== undefined) {
        const fileDiagnostic: FileCompilationDiagnostic = {
          type: "file",
          file: error.location.file,
          line: error.location.line,
          column: error.location.column || 1,
          message,
          severity,
        };

        return fileDiagnostic;
      }

      // Project-level error
      let category: ProjectCompilationDiagnostic["category"] = "project";
      let context: ProjectCompilationDiagnostic["context"] = undefined;

      if (
        message.includes("Could not resolve") ||
        message.includes("Cannot find module") ||
        message.includes("No matching export")
      ) {
        category = "module_resolution";
        const moduleMatch = message.match(/["']([^"']+)["']/);
        if (moduleMatch) {
          context = { moduleName: moduleMatch[1] };
        }
      } else if (
        message.includes("Cannot read file") ||
        message.includes("File not found")
      ) {
        category = "project";
        const fileMatch = message.match(/["']([^"']+)["']/);
        if (fileMatch) {
          context = { file: fileMatch[1] };
        }
      } else if (
        message.includes("Out of memory") ||
        message.includes("Maximum call stack size exceeded")
      ) {
        category = "system";
        context = { details: message };
      }

      const projectDiagnostic: ProjectCompilationDiagnostic = {
        type: "project",
        category,
        message,
        severity,
        context,
      };

      return projectDiagnostic;
    });
  }
}

function binaryAssetMessage(asset: string) {
  return `Binary asset "${asset}" is delivered at runtime. Resolve it via source.resolveAsset("${asset}") or card.frontImage for Studio cards.`;
}
