import { mkdtemp, realpath, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import type { CompilerDiagnostic } from "./diagnostics.js";
import type {
  CompilationArtifact,
  RuntimeProjectCompiler,
  UiProjectCompiler,
} from "./compiler-ports.js";
import type { ReducerWire } from "@dreamboard-games/sdk/reducer";
import {
  nodeSubprocessEvaluator,
  validateReducerBundle,
  type ModuleEvaluator,
} from "./evaluator.js";
import {
  materializeAuthoredManifestFromSourceFiles,
  type MaterializedAuthoredManifest,
} from "./materialize-authored-manifest.js";
import { prepareRuntimeExecutableCandidate } from "./runtime-artifacts.js";
import { SourceValidationError } from "./source-validation-error.js";
import {
  assertCardImagesInSource,
  materializeCompilerWorkspaceSources,
  canonicalCompilerSources,
  selectRuntimeSources,
  selectUiSources,
  type PartitionedSourceTree,
} from "./sources.js";
import { TypeScriptProjectCompiler } from "./typescript-project-compiler.js";
import { UiBundleCompiler } from "./ui-bundle-compiler.js";
import type { SourceFile } from "./source-types.js";
import type { CompilerWorkspaceContext } from "./workspace.js";
import { localWorkspace } from "./workspace.js";

export * from "./compiler-ports.js";
export * from "./diagnostics.js";
export * from "./evaluator.js";
export * from "./materialize-authored-manifest.js";
export * from "./runtime-artifacts.js";
export * from "./sources.js";
export { SourceValidationError, TypeScriptProjectCompiler, UiBundleCompiler };
export type { SourceFile } from "./source-types.js";
export type {
  CompilerWorkspaceManager,
  PreparedCompilerWorkspace,
  CompilerWorkspaceContext,
} from "./workspace.js";

type CompiledGame = {
  kind: "compiled";
  artifacts: readonly CompilationArtifact[];
  botStrategies: ReducerWire.BotStrategyMetadata[];
};
type RejectedGame = {
  kind: "rejected";
  diagnostics: readonly CompilerDiagnostic[];
};
export type CompileGameResult =
  (CompiledGame & { manifest: MaterializedAuthoredManifest }) | RejectedGame;

export async function compileMaterializedGame(input: {
  files: readonly SourceFile[];
  binaryAssetPaths?: readonly string[];
  runtimeCompiler: RuntimeProjectCompiler;
  uiCompiler: UiProjectCompiler;
  evaluator: ModuleEvaluator;
  profile: "preview" | "release";
  requestId: string;
  timestamp: string;
  workspaceContext?: {
    runtime: CompilerWorkspaceContext;
    ui: CompilerWorkspaceContext;
  };
}): Promise<CompiledGame | RejectedGame> {
  const request = { requestId: input.requestId, timestamp: input.timestamp };
  const minify = input.profile === "release";
  const runtimeFiles = selectRuntimeSources(input.files);
  if (!runtimeFiles.length)
    return {
      kind: "rejected",
      diagnostics: [
        {
          type: "project",
          severity: "error",
          category: "project",
          code: "no_app_files",
          message:
            "No app files found. Expected runtime TypeScript files outside of ui/ and test/ folders.",
        },
      ],
    };
  const runtime = await input.runtimeCompiler.compile({
    ...request,
    files: runtimeFiles.map((file) => ({
      ...file,
      size: Buffer.byteLength(file.content),
    })),
    options: { strict: true, minify, target: "es2022" },
    workspaceContext: input.workspaceContext?.runtime,
  });
  if (runtime.kind === "rejected") return runtime;
  const executable = prepareRuntimeExecutableCandidate(runtime.artifacts);
  const botStrategies = await validateReducerBundle(
    executable.bytes,
    input.evaluator,
  );
  const ui = await input.uiCompiler.compile({
    ...request,
    files: selectUiSources(input.files),
    entryPoint: "ui/index.tsx",
    target: "es2022",
    minify,
    binaryAssetPaths: input.binaryAssetPaths,
    workspaceContext: input.workspaceContext?.ui,
  });
  if (ui.kind === "rejected") return ui;
  return {
    kind: "compiled",
    botStrategies,
    artifacts: [
      {
        path: "dist/" + executable.path,
        bytes: executable.bytes,
        contentType: executable.contentType,
      },
      ...ui.artifacts,
    ],
  };
}

export async function compileGameProject(input: {
  sourceTree: PartitionedSourceTree;
  nodeModulesDir: string;
  profile: "preview" | "release";
  evaluator?: ModuleEvaluator;
}): Promise<CompileGameResult> {
  const evaluator = input.evaluator ?? nodeSubprocessEvaluator;
  const scratch = await mkdtemp(path.join(tmpdir(), "dreamboard-compile-"));
  try {
    const manifest = await materializeAuthoredManifestFromSourceFiles(
      input.sourceTree.files,
      evaluator,
    );
    await assertCardImagesInSource(manifest.manifest, input.sourceTree);
    const files = materializeCompilerWorkspaceSources(
      canonicalCompilerSources(input.sourceTree.files),
      manifest.canonicalJson,
    );
    const typescript = new TypeScriptProjectCompiler(
      localWorkspace(scratch, await realpath(input.nodeModulesDir)),
    );
    const result = await compileMaterializedGame({
      files,
      binaryAssetPaths: [...input.sourceTree.assets.keys()],
      runtimeCompiler: typescript,
      uiCompiler: new UiBundleCompiler(typescript),
      evaluator,
      profile: input.profile,
      requestId: "local",
      timestamp: new Date().toISOString(),
    });
    return result.kind === "compiled" ? { ...result, manifest } : result;
  } catch (error) {
    const issue = error instanceof SourceValidationError ? error : undefined;
    const file = issue?.details.path;
    return {
      kind: "rejected",
      diagnostics: [
        {
          type: "project",
          severity: "error",
          category: issue ? "source_validation" : "project",
          code: issue?.code ?? "compile_failed",
          message: error instanceof Error ? error.message : String(error),
          ...(typeof file === "string" ? { context: { file } } : {}),
        },
      ],
    };
  } finally {
    await rm(scratch, { recursive: true, force: true });
  }
}

export type { TrackerFactory } from "./measure.js";
