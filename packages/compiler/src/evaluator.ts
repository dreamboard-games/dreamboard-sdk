import { execFile } from "node:child_process";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { promisify } from "node:util";
import { pathToFileURL } from "node:url";
import { build } from "esbuild";
import { z } from "zod";
import { ReducerWireZod } from "@dreamboard-games/sdk/reducer";
import { manifestRunner } from "./manifest-runner.js";
import { SourceValidationError } from "./source-validation-error.js";

/** Execute a standalone ESM runner exporting run(artifactUrl), returning its JSON result. */
export interface ModuleEvaluator {
  evaluate(input: { artifact: Uint8Array; runner: string }): Promise<unknown>;
}

export class ModuleEvaluationLimitError extends Error {}

// Includes cold Node startup, SDK loading and scheduling on an author's workstation.
const localTimeoutMs = 10_000;
const localOutputLimit = 1_048_576;

const nodeRunnerBootstrap = `
import { Console } from "node:console";
globalThis.console = new Console({stdout:process.stderr,stderr:process.stderr});
try {
  const {run} = await import(process.argv[1]);
  process.stdout.write(JSON.stringify(await run(process.argv[2])));
} catch (error) {
  console.error(error instanceof Error ? error.message : String(error));
  process.exitCode = 1;
}
`;

export const nodeSubprocessEvaluator: ModuleEvaluator = {
  async evaluate({ artifact, runner }) {
    const dir = await mkdtemp(path.join(tmpdir(), "dreamboard-evaluate-"));
    try {
      const artifactPath = path.join(dir, "artifact.mjs");
      const runnerPath = path.join(dir, "runner.mjs");
      await writeFile(artifactPath, artifact);
      await writeFile(runnerPath, runner);
      const { stdout } = await promisify(execFile)(
        process.execPath,
        [
          "--permission",
          "--preserve-symlinks",
          "--preserve-symlinks-main",
          `--allow-fs-read=${dir}`,
          "--input-type=module",
          "-e",
          nodeRunnerBootstrap,
          pathToFileURL(runnerPath).href,
          pathToFileURL(artifactPath).href,
        ],
        {
          cwd: dir,
          env: {},
          timeout: localTimeoutMs,
          killSignal: "SIGKILL",
          maxBuffer: localOutputLimit,
        },
      );
      const value: unknown = JSON.parse(stdout);
      return value;
    } catch (error) {
      if (
        error instanceof Error &&
        "code" in error &&
        error.code === "ERR_CHILD_PROCESS_STDIO_MAXBUFFER"
      ) {
        throw new ModuleEvaluationLimitError(
          `Module evaluation exceeded its ${localOutputLimit} byte output limit.`,
          { cause: error },
        );
      }
      if (error instanceof Error && "killed" in error && error.killed)
        throw new ModuleEvaluationLimitError(
          `Module evaluation exceeded its ${localTimeoutMs} ms time limit.`,
          {
            cause: error,
          },
        );
      if (
        error instanceof Error &&
        "stderr" in error &&
        typeof error.stderr === "string" &&
        error.stderr.trim()
      )
        throw new Error(error.stderr.trim(), { cause: error });
      throw error;
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  },
};

// Only the authored check runs inside this catch. Subprocess startup and transport failures
// remain distinguishable to the caller, including in the hosted evaluator.
const runCheck = `export async function run(artifactUrl) {
  try {
    return {kind: "valid", value: await check(artifactUrl)};
  } catch (error) {
    return {kind: "invalid", message: error instanceof Error ? error.message : String(error)};
  }
}`;
const evaluationResult = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("valid"), value: z.unknown() }),
  z.object({ kind: z.literal("invalid"), message: z.string() }),
]);
async function checkedValue(
  evaluator: ModuleEvaluator,
  artifact: Uint8Array,
  runner: string,
  code: string,
  file: string,
) {
  const value = await evaluator
    .evaluate({ artifact, runner })
    .catch((error: unknown) => {
      if (error instanceof ModuleEvaluationLimitError)
        throw new SourceValidationError(
          code,
          error.message,
          { path: file },
          error,
        );
      throw error;
    });
  const result = evaluationResult.parse(value);
  if (result.kind === "invalid")
    throw new SourceValidationError(code, result.message, { path: file });
  return result.value;
}
export async function evaluateManifest(
  bundle: string,
  evaluator: ModuleEvaluator,
) {
  return checkedValue(
    evaluator,
    Buffer.from(bundle),
    manifestRunner + "\n" + runCheck,
    "INVALID_MANIFEST",
    "manifest.ts",
  );
}

export async function validateReducerBundle(
  artifact: Uint8Array,
  evaluator: ModuleEvaluator,
) {
  const result = await build({
    stdin: {
      contents: `import { assertReducerBundleContract } from "@dreamboard-games/sdk/reducer";
async function check(artifactUrl) {
  const module = await import(artifactUrl);
  assertReducerBundleContract(module.default, "app/index.js");
  return module.default.botStrategies ?? [];
}
${runCheck}`,
      resolveDir: import.meta.dirname,
    },
    bundle: true,
    format: "esm",
    platform: "neutral",
    write: false,
    logLevel: "silent",
  });
  const catalog = await checkedValue(
    evaluator,
    artifact,
    result.outputFiles[0].text,
    "invalid_reducer_bundle",
    "app/index.ts",
  );
  return ReducerWireZod.BotStrategyCatalogSchema.parse(catalog);
}
