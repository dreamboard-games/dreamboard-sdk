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
