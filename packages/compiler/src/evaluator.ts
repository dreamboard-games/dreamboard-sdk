import { execFile } from "node:child_process";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { promisify } from "node:util";
import { pathToFileURL } from "node:url";
import { build } from "esbuild";
import { ReducerWireZod } from "@dreamboard-games/sdk/reducer";
import { manifestRunner } from "./manifest-runner.js";
import { SourceValidationError } from "./source-validation-error.js";

/** Execute a standalone ESM runner exporting run(artifactUrl), returning its JSON result. */
export interface ModuleEvaluator {
  evaluate(input: { artifact: Uint8Array; runner: string }): Promise<unknown>;
}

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
          "try { const {run}=await import(process.argv[1]);process.stdout.write(JSON.stringify(await run(process.argv[2]))); } catch (error) {console.error(error instanceof Error ? error.message : String(error));process.exitCode=1;}",
          pathToFileURL(runnerPath).href,
          pathToFileURL(artifactPath).href,
        ],
        {
          cwd: dir,
          env: {},
          timeout: 1000,
          killSignal: "SIGKILL",
          maxBuffer: 1_048_576,
        },
      );
      const value: unknown = JSON.parse(stdout);
      return value;
    } catch (error) {
      if (error instanceof Error && "killed" in error && error.killed)
        throw new Error("Module evaluation exceeded its time limit.", {
          cause: error,
        });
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

export async function evaluateManifest(
  bundle: string,
  evaluator: ModuleEvaluator,
) {
  try {
    return await evaluator.evaluate({
      artifact: Buffer.from(bundle),
      runner: manifestRunner,
    });
  } catch (error) {
    throw new SourceValidationError(
      "INVALID_MANIFEST",
      error instanceof Error ? error.message : String(error),
      {},
      error,
    );
  }
}

export async function validateReducerBundle(
  artifact: Uint8Array,
  evaluator: ModuleEvaluator,
) {
  const result = await build({
    stdin: {
      contents: `import { assertReducerBundleContract } from "@dreamboard-games/sdk/reducer";
export async function run(artifactUrl) {
  const module = await import(artifactUrl);
  assertReducerBundleContract(module.default, artifactUrl);
  return module.default.botStrategies ?? [];
}`,
      resolveDir: import.meta.dirname,
    },
    bundle: true,
    format: "esm",
    platform: "neutral",
    write: false,
    logLevel: "silent",
  });
  const catalog = await evaluator.evaluate({
    artifact,
    runner: result.outputFiles[0].text,
  });
  return ReducerWireZod.BotStrategyCatalogSchema.parse(catalog);
}
