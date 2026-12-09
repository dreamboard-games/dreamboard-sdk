import { SourceValidationError } from "./source-validation-error.js";
export type CompilerDiagnostic =
  | {
      type: "file";
      file: string;
      line?: number;
      column?: number;
      message: string;
      severity: "error" | "warning";
      code?: string;
    }
  | {
      type: "project";
      category:
        | "configuration"
        | "module_resolution"
        | "project"
        | "system"
        | "source_validation";
      message: string;
      severity: "error" | "warning";
      code?: string;
      context?: {
        file?: string;
        affectedPaths?: string[];
        moduleName?: string;
        details?: string;
      };
    };

export function compileErrorDiagnostic(error: unknown): CompilerDiagnostic {
  const issue = error instanceof SourceValidationError ? error : undefined;
  const file = issue?.details.path;
  return {
    type: "project",
    severity: "error",
    category: issue ? "source_validation" : "project",
    code: issue?.code ?? "compile_failed",
    message: error instanceof Error ? error.message : String(error),
    ...(typeof file === "string" ? { context: { file } } : {}),
  };
}
