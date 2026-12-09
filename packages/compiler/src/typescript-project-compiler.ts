import { lintRuntimeDeterminism } from "./runtime-determinism.js";
import { authoredTsconfig } from "./authored-tsconfig.js";
import {
  API,
  DiagnosticCategory,
  type Diagnostic,
} from "typescript-native/async";
import * as fs from "fs";
import * as path from "path";
import { build as buildEsbuildBundle } from "esbuild";
import {
  type PhaseTracker,
  type TrackerFactory,
  withoutMeasurements,
} from "./measure.js";
import {
  WorkspacePreparationError,
  CompilerWorkspaceContext,
  CompilerWorkspaceManager,
  PreparedCompilerWorkspace,
} from "./workspace.js";
import type { FileInfo, CompiledFile } from "./source-types.js";
import { contentTypeForArtifactPath } from "./source-types.js";
import type {
  CompilationArtifact,
  CompilationOutcome,
  RuntimeCompilationInput,
  RuntimeProjectCompiler,
} from "./compiler-ports.js";
import type { CompilerDiagnostic as CompilationDiagnostic } from "./diagnostics.js";

const UI_ASSET_MODULES_PATH = "ui/__dreamboard-asset-modules.d.ts";
const UI_ASSET_MODULES_SOURCE =
  'declare module "*.css";\ndeclare module "*.svg" { const url: string; export default url; }\n';

type FileCompilationDiagnostic = Extract<
  CompilationDiagnostic,
  { type: "file" }
>;
type ProjectCompilationDiagnostic = Extract<
  CompilationDiagnostic,
  { type: "project" }
>;

/**
 * Compilation options from API request
 */
export interface CompilationOptions {
  target?: "es2022";
  strict?: boolean;
  minify?: boolean;
  /**
   * Skip checking external dependencies (useful for UI bundles with node_modules)
   */
  skipExternalDependencies?: boolean;
  /**
   * Optional subset of workspace-relative TypeScript files to treat as root
   * entrypoints while still materializing other support files on disk.
   */
  rootFilePaths?: string[];
}

export type PreparedTypeScriptWorkspace = PreparedCompilerWorkspace & {
  authoredConfig?: string;
};

export type TypeCheckWorkspaceResult = {
  diagnostics: CompilationDiagnostic[];
  workspace?: PreparedTypeScriptWorkspace;
};

/**
 * TypeScript compiler service
 * Handles programmatic compilation of TypeScript projects
 */
export class TypeScriptProjectCompiler implements RuntimeProjectCompiler {
  private static readonly MAX_FILES = 100;
  private static readonly MAX_TOTAL_SIZE = 50 * 1024 * 1024; // 50MB

  constructor(
    private readonly workspaceManager: CompilerWorkspaceManager,
    private readonly nativeExecutable?: string,
    private readonly trackerFactory: TrackerFactory = withoutMeasurements,
  ) {}

  /**
   * Check TypeScript types without emitting output
   * Useful for pre-bundling validation
   */
  async checkTypes(
    files: FileInfo[],
    requestId: string,
    timestamp: string,
    options?: CompilationOptions,
    workspaceContext?: CompilerWorkspaceContext,
  ): Promise<CompilationDiagnostic[]> {
    const result = await this.checkTypesWithWorkspace(
      files,
      requestId,
      timestamp,
      options,
      workspaceContext,
    );
    return result.diagnostics;
  }

  /**
   * Check TypeScript types and expose the prepared workspace for later
   * compiler stages that can safely reuse the same materialized files.
   */
  async checkTypesWithWorkspace(
    files: FileInfo[],
    requestId: string,
    timestamp: string,
    options?: CompilationOptions,
    workspaceContext?: CompilerWorkspaceContext,
  ): Promise<TypeCheckWorkspaceResult> {
    // Authored modules are compiled as ordinary source files.
    const preparedFiles = files;
    const perf = this.trackerFactory(
      "typescript-check-types",
      {
        requestId,
        timestamp,
        workspaceTarget: workspaceContext?.target ?? "ui",
        fileCount: preparedFiles.length,
        totalInputBytes: preparedFiles.reduce(
          (sum, file) => sum + file.size,
          0,
        ),
        skipExternalDependencies: options?.skipExternalDependencies ?? false,
      },
      workspaceContext,
    );

    try {
      // Validate project limits
      const validation = perf.measureSync("validate-project-limits", () =>
        this.validateProjectLimits(preparedFiles),
      );
      if (!validation.valid) {
        perf.logSummary("error", {
          diagnosticCount: validation.errors?.length ?? 0,
          validationErrors: validation.errors,
        });
        return {
          diagnostics: [
            {
              type: "project",
              category: "project",
              message: validation.errors!.join("; "),
              severity: "error",
            },
          ],
        };
      }

      const workspace = await perf.measure("prepare-workspace", () =>
        this.prepareTypeScriptWorkspace({
          files: preparedFiles,
          options,
          workspaceContext: workspaceContext ?? { target: "ui" },
          noEmit: true,
        }),
      );

      const compilationDiagnostics = await this.checkWorkspace(
        workspace,
        perf,
        options?.skipExternalDependencies ? "check-roots" : "check-all",
      );

      perf.logSummary(compilationDiagnostics.length > 0 ? "error" : "success", {
        diagnosticCount: compilationDiagnostics.length,
      });

      return { diagnostics: compilationDiagnostics, workspace };
    } catch (error) {
      perf.logSummary("error", {
        error:
          error instanceof Error ? error.message : "Unknown typecheck error",
      });
      throw error;
    }
  }

  /**
   * Compile a TypeScript project
   */
  async compile(input: RuntimeCompilationInput): Promise<CompilationOutcome> {
    // Authored modules are compiled as ordinary source files.
    const preparedFiles = [...input.files];
    // Validate project limits
    const validation = this.validateProjectLimits(preparedFiles);
    if (!validation.valid) {
      // Return as compilation error with project-level error
      return {
        kind: "rejected",
        diagnostics: [
          {
            type: "project",
            category: "project",
            message: validation.errors!.join("; "),
            severity: "error",
            code: "project_limits_exceeded",
          },
        ],
      };
    }

    const diagnostics = lintRuntimeDeterminism(preparedFiles);
    if (diagnostics.length > 0) return { kind: "rejected", diagnostics };

    // Perform compilation
    return await this.performCompilation(
      preparedFiles,
      input.requestId,
      input.timestamp,
      input.options,
      input.workspaceContext,
    );
  }

  /**
   * Validate project size and file count limits
   */
  private validateProjectLimits(files: FileInfo[]): {
    valid: boolean;
    errors?: string[];
  } {
    const errors: string[] = [];

    if (files.length === 0) {
      errors.push("Project must contain at least one TypeScript file");
    }

    if (files.length > TypeScriptProjectCompiler.MAX_FILES) {
      errors.push(
        `Project cannot contain more than ${TypeScriptProjectCompiler.MAX_FILES} files (found ${files.length})`,
      );
    }

    const totalSize = files.reduce((sum, file) => sum + file.size, 0);
    if (totalSize > TypeScriptProjectCompiler.MAX_TOTAL_SIZE) {
      const maxSizeMB = TypeScriptProjectCompiler.MAX_TOTAL_SIZE / 1024 / 1024;
      const actualSizeMB = (totalSize / 1024 / 1024).toFixed(2);
      errors.push(
        `Total project size cannot exceed ${maxSizeMB}MB (actual: ${actualSizeMB}MB)`,
      );
    }

    return {
      valid: errors.length === 0,
      errors: errors.length > 0 ? errors : undefined,
    };
  }

  /**
   * Perform the actual TypeScript compilation
   */
  private async performCompilation(
    files: FileInfo[],
    requestId: string,
    timestamp: string,
    options?: CompilationOptions,
    workspaceContext?: CompilerWorkspaceContext,
  ): Promise<CompilationOutcome> {
    const perf = this.trackerFactory(
      "typescript-compile-project",
      {
        requestId,
        timestamp,
        workspaceTarget: workspaceContext?.target ?? "runtime",
        fileCount: files.length,
        totalInputBytes: files.reduce((sum, file) => sum + file.size, 0),
        skipExternalDependencies: options?.skipExternalDependencies ?? false,
      },
      workspaceContext,
    );

    try {
      const workspace = await perf.measure("prepare-workspace", () =>
        this.prepareTypeScriptWorkspace({
          files,
          options,
          workspaceContext: workspaceContext ?? { target: "runtime" },
          noEmit: false,
        }),
      );

      const compilationDiagnostics = await this.checkWorkspace(
        workspace,
        perf,
        "emit",
      );

      if (compilationDiagnostics.length > 0) {
        perf.logSummary("error", {
          diagnosticCount: compilationDiagnostics.length,
        });
        return {
          kind: "rejected",
          diagnostics: compilationDiagnostics,
        };
      }

      // Create compiled file objects from disk output
      let compiledFiles = await perf.measure("collect-compiled-files", () =>
        this.collectCompiledFilesFromDisk(workspace.outputDir, files),
      );

      compiledFiles = await perf.measure("bundle-runtime-entrypoint", () =>
        this.bundleRuntimeEntrypoint(
          workspace,
          compiledFiles,
          options?.minify ?? false,
        ),
      );

      const artifacts = perf.measureSync(
        "collect-runtime-artifacts",
        () => this.toRuntimeArtifacts(compiledFiles),
        {
          compiledFileCount: compiledFiles.length,
        },
      );

      perf.logSummary("success", {
        diagnosticCount: compilationDiagnostics.length,
        compiledFileCount: compiledFiles.length,
        outputFileCount: artifacts.length,
      });

      return {
        kind: "compiled",
        artifacts,
      };
    } catch (error) {
      perf.logSummary("error", {
        error:
          error instanceof Error ? error.message : "Unknown compilation error",
      });
      throw error;
    }
  }

  private async prepareTypeScriptWorkspace(options: {
    files: FileInfo[];
    options?: CompilationOptions;
    workspaceContext: CompilerWorkspaceContext;
    noEmit: boolean;
  }): Promise<PreparedTypeScriptWorkspace> {
    const {
      files,
      options: compileOptions,
      workspaceContext,
      noEmit,
    } = options;
    const compilerOwnedFiles =
      workspaceContext.target === "ui"
        ? [
            {
              path: UI_ASSET_MODULES_PATH,
              content: UI_ASSET_MODULES_SOURCE,
            },
          ]
        : [];
    const workspaceFiles = [...files, ...compilerOwnedFiles];
    const tsFiles = workspaceFiles.filter((file) =>
      this.isTypeScriptSourcePath(file.path),
    );
    const requestedRootFilePaths = new Set(
      (compileOptions?.rootFilePaths ?? []).filter((filePath) =>
        this.isTypeScriptSourcePath(filePath),
      ),
    );
    const hasRequestedRootFilePaths = requestedRootFilePaths.size > 0;
    if (hasRequestedRootFilePaths) {
      compilerOwnedFiles.forEach((file) =>
        requestedRootFilePaths.add(file.path),
      );
    }
    const rootTsFiles = hasRequestedRootFilePaths
      ? tsFiles.filter((file) => requestedRootFilePaths.has(file.path))
      : tsFiles;
    const workspace = await this.workspaceManager
      .prepareWorkspace({
        context: workspaceContext,
        files: workspaceFiles.map((file) => ({
          path: file.path,
          content: file.content,
        })),
        tsConfigFileName: `tsconfig.${workspaceContext.target}.json`,
      })
      .catch((cause: unknown) => {
        if (workspaceContext.target === "ui")
          throw new WorkspacePreparationError(
            "Could not prepare UI workspace",
            { cause },
          );
        throw cause;
      });

    const authoredConfig = await authoredTsconfig(
      workspace,
      this.nativeExecutable,
    );
    const tsConfig = {
      extends: authoredConfig,
      include: [],
      compilerOptions: this.createDiskTsConfigCompilerOptions(
        workspace,
        compileOptions,
        noEmit,
      ),
      files: rootTsFiles.map((file) => `./src/${file.path}`),
      exclude: ["./out", "./node_modules"],
    };
    await fs.promises.writeFile(
      workspace.tsConfigPath,
      `${JSON.stringify(tsConfig, null, 2)}\n`,
      "utf8",
    );

    return { ...workspace, authoredConfig };
  }

  private async checkWorkspace(
    workspace: PreparedCompilerWorkspace,
    perf: PhaseTracker,
    mode: "check-roots" | "check-all" | "emit",
  ): Promise<CompilationDiagnostic[]> {
    await using api = new API({
      cwd: workspace.rootDir,
      tsserverPath: this.nativeExecutable,
      runExternalCode: false,
    });
    const snapshot = await perf.measure("open-typescript-project", () =>
      api.createSnapshot({ openProjects: [workspace.tsConfigPath] }),
    );
    const project = snapshot.getConfiguredProject(workspace.tsConfigPath);
    if (!project) throw new Error(`Failed to open ${workspace.tsConfigPath}`);
    const { program } = project;
    // UI roots own diagnostics. Imported support files and declarations still supply types.
    const roots =
      mode === "check-roots"
        ? project.parsedCommandLine.fileNames.filter(
            (file) => !file.endsWith(".d.ts"),
          )
        : undefined;
    const diagnostics = await perf.measure(
      "collect-pre-emit-diagnostics",
      async () =>
        (
          await Promise.all([
            program.getConfigFileParsingDiagnostics(),
            program.getProgramDiagnostics(),
            program.getGlobalDiagnostics(),
            program.getSyntacticDiagnostics(roots),
            program.getSemanticDiagnostics(roots),
          ])
        ).flat(),
    );
    if (mode === "emit") {
      const result = await perf.measure("emit-program", () => program.emit());
      diagnostics.push(...result.diagnostics);
    }
    return this.convertDiagnosticsToCompilationDiagnostics(
      diagnostics,
      workspace.sourceDir,
    );
  }

  private createDiskTsConfigCompilerOptions(
    workspace: PreparedCompilerWorkspace,
    options?: CompilationOptions,
    noEmit: boolean = false,
  ) {
    const target = (options?.target || "es2022").toUpperCase();
    const strict = options?.skipExternalDependencies
      ? true
      : (options?.strict ?? true);

    return {
      target,
      rootDir: "./src",
      outDir: "./out",
      module: "ES2022",
      moduleResolution: "Bundler",
      ...(options?.skipExternalDependencies
        ? {
            typeRoots: ["./node_modules/@types"],
            types: ["react", "react-dom"],
          }
        : {}),
      strict,
      noImplicitAny: options?.skipExternalDependencies ? true : undefined,
      incremental: true,
      tsBuildInfoFile: `./${path.relative(workspace.rootDir, workspace.tsBuildInfoPath)}`,
      esModuleInterop: true,
      skipLibCheck: true,
      forceConsistentCasingInFileNames: true,
      allowSyntheticDefaultImports: true,
      sourceMap: false,
      declaration: false,
      noEmitOnError: false,
      verbatimModuleSyntax: false,
      noEmit,
      allowImportingTsExtensions: true,
      rewriteRelativeImportExtensions: true,
      resolveJsonModule: true,
      jsx: "react-jsx",
      jsxImportSource: "react",
    };
  }

  private isTypeScriptSourcePath(filePath: string): boolean {
    return (
      filePath.endsWith(".ts") ||
      filePath.endsWith(".tsx") ||
      filePath.endsWith(".d.ts")
    );
  }

  private async collectCompiledFilesFromDisk(
    outputDir: string,
    originalFiles: FileInfo[],
  ): Promise<CompiledFile[]> {
    const compiledFiles: CompiledFile[] = [];
    const walk = async (currentDir: string) => {
      const entries = await fs.promises.readdir(currentDir, {
        withFileTypes: true,
      });
      for (const entry of entries) {
        const entryPath = path.join(currentDir, entry.name);
        if (entry.isDirectory()) {
          await walk(entryPath);
          continue;
        }
        if (!entry.name.endsWith(".js") && !entry.name.endsWith(".d.ts")) {
          continue;
        }

        const relativePath = path
          .relative(outputDir, entryPath)
          .replace(/\\/g, "/");
        const content = await fs.promises.readFile(entryPath, "utf8");
        const sourceMapPath = `${entryPath}.map`;
        const sourceMap = await (async () => {
          try {
            return await fs.promises.readFile(sourceMapPath, "utf8");
          } catch {
            return undefined;
          }
        })();

        const originalFile =
          originalFiles.find((file) =>
            relativePath.includes(
              path.basename(file.path).replace(/\.tsx?$/, ""),
            ),
          )?.path || "unknown";

        compiledFiles.push({
          name: `src/${relativePath}`,
          content: entryPath.endsWith(".js")
            ? this.rewriteTsExtensionsToJs(content)
            : content,
          sourceMap,
          originalFile,
        });
      }
    };

    await walk(outputDir);
    return compiledFiles.sort((left, right) =>
      left.name.localeCompare(right.name),
    );
  }

  private async bundleRuntimeEntrypoint(
    workspace: PreparedCompilerWorkspace,
    compiledFiles: CompiledFile[],
    minify: boolean,
  ): Promise<CompiledFile[]> {
    if (workspace.target !== "runtime") {
      return compiledFiles;
    }

    const entryPointPath = path.join(workspace.outputDir, "app", "index.js");
    if (!fs.existsSync(entryPointPath)) {
      return compiledFiles;
    }

    const bundledOutput = await buildEsbuildBundle({
      entryPoints: [entryPointPath],
      absWorkingDir: workspace.rootDir,
      bundle: true,
      minify,

      splitting: false,
      format: "esm",
      platform: "neutral",
      target: "es2022",
      packages: "bundle",
      legalComments: "none",
      write: false,
      outfile: "app/index.js",
      logLevel: "silent",
      tsconfig: workspace.tsConfigPath,
      nodePaths: [
        path.join(workspace.sourceDir, "node_modules"),
        path.join(workspace.rootDir, "node_modules"),
      ],
    });

    if (bundledOutput.outputFiles.length !== 1) {
      throw new Error(
        `Runtime compiler must emit exactly one executable output; esbuild emitted ${bundledOutput.outputFiles.length}.`,
      );
    }

    const bundledEntrypoint = bundledOutput.outputFiles.find((file) =>
      file.path.replace(/\\/g, "/").endsWith("/app/index.js"),
    );

    if (!bundledEntrypoint) {
      throw new Error(
        "Failed to bundle runtime entrypoint: esbuild did not emit app/index.js.",
      );
    }
    if (bundledEntrypoint.contents.byteLength === 0) {
      throw new Error("Runtime compiler emitted an empty app/index.js.");
    }

    const bundledFile: CompiledFile = {
      name: "app/index.js",
      content: bundledEntrypoint.text,
      originalFile: "app/index.ts",
    };

    return [bundledFile];
  }

  private normalizeRuntimeArtifactPath(filePath: string): string {
    const normalized = filePath.trim().replace(/\\/g, "/").replace(/^\/+/, "");
    return normalized.startsWith("src/")
      ? normalized.slice("src/".length)
      : normalized;
  }

  /**
   * Convert TypeScript diagnostics to structured diagnostic objects
   */
  private convertDiagnosticsToCompilationDiagnostics(
    diagnostics: Diagnostic[],
    sourceDir: string,
  ): CompilationDiagnostic[] {
    return diagnostics.map((diagnostic) => {
      const message = diagnosticMessage(diagnostic);
      const severity =
        diagnostic.category === DiagnosticCategory.Error
          ? ("error" as const)
          : ("warning" as const);
      const code = diagnostic.code ? `TS${diagnostic.code}` : undefined;

      // File-specific error
      if (diagnostic.fileName && diagnostic.startPosition) {
        const position = diagnostic.startPosition;
        const fileDiagnostic: FileCompilationDiagnostic = {
          type: "file",
          file: projectDiagnosticPath(diagnostic.fileName, sourceDir),
          line: position.line + 1,
          column: position.character + 1,
          message,
          severity,
          code,
        };

        return fileDiagnostic;
      }

      // Project-level error
      let category: ProjectCompilationDiagnostic["category"] = "project";
      let context: ProjectCompilationDiagnostic["context"] = undefined;

      if (diagnostic.code) {
        if (
          diagnostic.code === 2307 ||
          diagnostic.code === 2345 ||
          diagnostic.code === 7016
        ) {
          category = "module_resolution";
          const moduleMatch = message.match(/['"]([^'"]+)['"]/);
          if (moduleMatch) {
            context = { moduleName: moduleMatch[1] };
          }
        } else if (
          diagnostic.code === 5023 ||
          diagnostic.code === 6046 ||
          diagnostic.code === 5024
        ) {
          category = "configuration";
          context = { file: "tsconfig.json" };
        }
      }

      const projectDiagnostic: ProjectCompilationDiagnostic = {
        type: "project",
        category,
        message,
        severity,
        code,
        context,
      };

      return projectDiagnostic;
    });
  }

  /**
   * Rewrite .ts and .tsx extensions to .js in import/export statements.
   * TypeScript with allowImportingTsExtensions preserves the extensions in output,
   * so we need to post-process to make valid JS imports.
   */
  private rewriteTsExtensionsToJs(content: string): string {
    // Match import/export statements with .ts or .tsx extensions in quotes
    // Uses non-greedy match to capture path before extension
    return content.replace(
      /(from\s+['"])([^'"]+?)(\.tsx?)(['"])/g,
      (
        match: string,
        prefix: string,
        path: string,
        _ext: string,
        suffix: string,
      ) => {
        // Only rewrite relative imports (starting with . or ..)
        if (path.startsWith(".")) {
          return `${prefix}${path}.js${suffix}`;
        }
        return match;
      },
    );
  }

  private toRuntimeArtifacts(
    compiledFiles: readonly CompiledFile[],
  ): readonly CompilationArtifact[] {
    return compiledFiles.map((file) => {
      const path = this.normalizeRuntimeArtifactPath(file.name);
      return {
        path,
        contentType: contentTypeForArtifactPath(path),
        bytes: Buffer.from(file.content, "utf8"),
      };
    });
  }
}

function diagnosticMessage(diagnostic: Diagnostic, indent = ""): string {
  return [
    indent + diagnostic.text,
    ...(diagnostic.messageChain ?? []).map((child) =>
      diagnosticMessage(child, indent + "  "),
    ),
  ].join("\n");
}

function projectDiagnosticPath(file: string, sourceDir: string) {
  for (const root of [sourceDir, fs.realpathSync(sourceDir)]) {
    const relative = path.relative(root, file);
    if (
      !relative.startsWith(".." + path.sep) &&
      relative !== ".." &&
      !path.isAbsolute(relative)
    )
      return relative.split(path.sep).join("/");
  }
  return file;
}
