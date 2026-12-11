import { Linter } from "eslint";
import { parser } from "typescript-eslint";
import { selectRuntimeSources } from "./sources.js";
import type { CompilerDiagnostic } from "./diagnostics.js";
import type { FileInfo } from "./source-types.js";
import { noMutableModuleStateRule } from "./no-mutable-module-state.js";

const guidance =
  "Reducer runtime must be deterministic. Use seeded game state for randomness and explicit state/input for time.";
const MUTABLE_STATE_RULE_ID = "dreamboard/no-mutable-module-state";
const linter = new Linter({ configType: "flat" });
const config: Linter.Config = {
  files: ["**/*.ts", "**/*.tsx"],
  languageOptions: {
    parser,
    parserOptions: { project: false, projectService: false },
  },
  plugins: {
    dreamboard: {
      rules: {
        "no-mutable-module-state": noMutableModuleStateRule,
      },
    },
  },
  rules: {
    [MUTABLE_STATE_RULE_ID]: "error",
    "no-restricted-properties": [
      "error",
      ...[
        ["Math", "random"],
        ["Date", "now"],
        ["performance", "now"],
        ["crypto", "randomUUID"],
        ["crypto", "getRandomValues"],
      ].map(([object, property]) => ({ object, property, message: guidance })),
    ],
    "no-restricted-syntax": [
      "error",
      {
        selector: "NewExpression[callee.name='Date'][arguments.length=0]",
        message: `new Date() reads the wall clock. ${guidance}`,
      },
      {
        selector: "CallExpression[callee.name='Date']",
        message: `Date() reads the wall clock. ${guidance}`,
      },
    ],
  },
};

/** Lightweight authored-source diagnostics, not a sandbox or whole-program proof. */
export function lintRuntimeDeterminism(
  files: readonly FileInfo[],
): CompilerDiagnostic[] {
  return selectRuntimeSources(files)
    .filter((file) => /\.tsx?$/.test(file.path) && !file.path.endsWith(".d.ts"))
    .flatMap((file) =>
      // Linter.verify consumes this config directly; it never discovers authored
      // config files. Inline directives cannot disable these compiler checks.
      linter
        .verify(file.content, config, {
          filename: file.path,
          allowInlineConfig: false,
        })
        .map((message): CompilerDiagnostic => ({
          type: "file",
          file: file.path,
          line: message.line,
          column: message.column,
          message: message.message,
          severity: "error",
          code:
            message.ruleId === MUTABLE_STATE_RULE_ID
              ? "runtime_mutable_state"
              : message.ruleId
                ? "runtime_nondeterminism"
                : "runtime_syntax",
        })),
    );
}
