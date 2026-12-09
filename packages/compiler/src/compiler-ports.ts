import type { FileInfo, SourceFile } from "./source-types.js";
import type { CompilerWorkspaceContext } from "./workspace.js";
import type { CompilerDiagnostic } from "./diagnostics.js";

export type CompilationArtifact = Readonly<{
  path: string;
  contentType: string;
  bytes: Uint8Array;
  learningModes?: readonly ("rules" | "tutorial")[];
}>;

export type CompilationOutcome =
  | { kind: "compiled"; artifacts: readonly CompilationArtifact[] }
  | { kind: "rejected"; diagnostics: readonly CompilerDiagnostic[] };

export type RuntimeCompilationInput = Readonly<{
  files: readonly FileInfo[];
  requestId: string;
  timestamp: string;
  options?: {
    target?: "es2022";
    strict?: boolean;
    minify?: boolean;
    skipExternalDependencies?: boolean;
    rootFilePaths?: string[];
  };
  workspaceContext?: CompilerWorkspaceContext;
}>;

export type UiCompilationInput = Readonly<{
  files: readonly SourceFile[];
  requestId: string;
  timestamp: string;
  entryPoint?: string;
  binaryAssetPaths?: readonly string[];
  minify?: boolean;
  target?: "es2022";
  workspaceContext?: CompilerWorkspaceContext;
}>;

export interface RuntimeProjectCompiler {
  compile(input: RuntimeCompilationInput): Promise<CompilationOutcome>;
}

export interface UiProjectCompiler {
  compile(input: UiCompilationInput): Promise<CompilationOutcome>;
}
