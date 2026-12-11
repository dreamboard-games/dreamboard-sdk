import { fork } from "node:child_process";
import { extname } from "node:path";
import { build } from "esbuild";
import { z } from "zod";
import {
  PluginGameplayFrameSchema,
  type PluginGameplayFrame,
} from "@dreamboard-games/sdk";
import type { GameTopologyManifest } from "@dreamboard-games/sdk/reducer";
import type { CompilerDiagnostic } from "./diagnostics.js";
import {
  ModuleEvaluationLimitError,
  nodeSubprocessEvaluator,
  type ModuleEvaluator,
} from "./evaluator.js";
import { SourceValidationError } from "./source-validation-error.js";

const SMOKE_SESSION_ID = "dreamboard-smoke-session";
const DEFAULT_SMOKE_TIMEOUT_MS = 5_000;

export interface SmokeTestCompiledGameInput {
  readonly reducerBytes: Uint8Array;
  readonly uiHtml: string;
  readonly manifest: GameTopologyManifest;
  readonly assetPaths?: readonly string[];
  readonly evaluator?: ModuleEvaluator;
  readonly timeoutMs?: number;
}

export type UiSmokeResult =
  | { kind: "passed" }
  | { kind: "failed"; diagnostics: readonly CompilerDiagnostic[] };

const initialFrameResultSchema = z.discriminatedUnion("kind", [
  z.object({
    kind: z.literal("valid"),
    value: z.object({
      playerIds: z.array(z.string().min(1)).min(1),
      frame: PluginGameplayFrameSchema,
    }),
  }),
  z.object({
    kind: z.literal("invalid"),
    message: z.string(),
  }),
]);

async function buildInitialFrameRunner(
  manifest: GameTopologyManifest,
): Promise<string> {
  const manifestLiteral = JSON.stringify(manifest);
  const result = await build({
    stdin: {
      contents: `import {
  materializeManifestTable,
  parseTopologyManifestJson,
} from "@dreamboard-games/sdk/reducer";
import {
  computePluginActionSetVersion,
  materializePluginGameplayFrame,
} from "@dreamboard-games/sdk";

const manifest = ${manifestLiteral};
const sessionId = ${JSON.stringify(SMOKE_SESSION_ID)};

export async function run(artifactUrl) {
  try {
    const parsed = parseTopologyManifestJson(manifest);
    const count = Math.max(1, parsed.players.minPlayers);
    const playerIds = Array.from({ length: count }, (_, index) => \`player-\${index + 1}\`);
    const table = materializeManifestTable({
      manifest: parsed,
      playerIds,
      shuffleItems: (items) => [...items],
    });
    const module = await import(artifactUrl);
    const initial = await module.default.initialize({
      table,
      playerIds,
      rngSeed: 1,
      options: {},
    });
    const referenceBasis = { sessionId, version: 1 };
    const projection = await module.default.project({
      state: initial.state,
      playerIds,
      referenceBasis,
    });
    const flow = initial.state.domain.flow;
    const perspectivePlayerId = flow.activePlayers[0] ?? playerIds[0];
    const seat = projection.seats[perspectivePlayerId];
    const availableInteractions = (seat?.availableInteractionRefs ?? [])
      .map((ref) => projection.interactionsByRef?.[ref])
      .filter((item) => item !== undefined);
    const actionSetVersion = computePluginActionSetVersion({
      version: 1,
      availableInteractions,
    });
    const frame = materializePluginGameplayFrame({
      players: playerIds,
      currentPhase: flow.currentPhase,
      activePlayers: flow.activePlayers,
      dynamicProjection: projection,
      perspectivePlayerId,
      sessionId,
      version: 1,
      actionSetVersion,
    });
    return { kind: "valid", value: { playerIds, frame } };
  } catch (error) {
    return {
      kind: "invalid",
      message: error instanceof Error ? error.message : String(error),
    };
  }
}`,
      resolveDir: import.meta.dirname,
    },
    bundle: true,
    format: "esm",
    platform: "neutral",
    write: false,
    logLevel: "silent",
  });
  return result.outputFiles[0].text;
}

async function projectInitialSmokeFrame(
  reducerBytes: Uint8Array,
  manifest: GameTopologyManifest,
  evaluator: ModuleEvaluator,
): Promise<{ playerIds: string[]; frame: PluginGameplayFrame }> {
  const runner = await buildInitialFrameRunner(manifest);
  const raw = await evaluator
    .evaluate({ artifact: reducerBytes, runner })
    .catch((error: unknown) => {
      if (error instanceof ModuleEvaluationLimitError) {
        throw new SourceValidationError(
          "ui_smoke_error",
          error.message,
          { path: "app/index.ts" },
          error,
        );
      }
      throw error;
    });
  const parsed = initialFrameResultSchema.parse(raw);
  if (parsed.kind === "invalid") {
    throw new SourceValidationError("ui_smoke_error", parsed.message, {
      path: "app/index.ts",
    });
  }
  return parsed.value;
}

function collectAssetPaths(
  manifest: GameTopologyManifest,
  explicit?: readonly string[],
): string[] {
  const paths = new Set<string>(explicit ?? []);
  for (const card of manifest.cardSets.flatMap((set) => set.cards)) {
    if (card.frontImage) paths.add(card.frontImage);
    if (card.backImage) paths.add(card.backImage);
  }
  for (const pieceType of manifest.pieceTypes ?? []) {
    if (pieceType.frontImage) paths.add(pieceType.frontImage);
  }
  for (const assetPath of Object.values(manifest.assets ?? {})) {
    paths.add(assetPath);
  }
  return [...paths];
}

function smokeDiagnostic(
  code: "ui_smoke_error" | "ui_smoke_empty_render",
  message: string,
  file = "ui/index.tsx",
  details?: string,
): CompilerDiagnostic {
  return {
    type: "project",
    category: "project",
    severity: "error",
    code,
    message,
    context: {
      file,
      ...(details ? { details } : {}),
    },
  };
}

export interface UiRenderInput {
  readonly uiHtml: string;
  readonly frame: PluginGameplayFrame;
  readonly playerIds: readonly string[];
  readonly assetPaths: readonly string[];
}

export type UiRenderResult =
  | { kind: "passed" }
  | {
      kind: "failed";
      code: "ui_smoke_error" | "ui_smoke_empty_render";
      message: string;
      details?: string;
    };

async function smokeUi(
  input: UiRenderInput,
  timeoutMs: number,
): Promise<UiRenderResult> {
  // Keep the deadline outside the process that executes authored JavaScript.
  const runner = new URL(
    `./smoke-ui${extname(import.meta.url)}`,
    import.meta.url,
  );
  const child = fork(runner, {
    env: {},
    execArgv: [],
    stdio: ["ignore", "ignore", "ignore", "ipc"],
  });
  const { promise, resolve, reject } = Promise.withResolvers<UiRenderResult>();
  const deadline = setTimeout(() => {
    reject(
      new Error(
        `Compiled UI smoke check exceeded its ${timeoutMs} ms time limit before confirming the first frame.`,
      ),
    );
  }, timeoutMs);
  try {
    child.once("message", resolve);
    child.once("error", reject);
    child.once("close", (code, signal) => {
      reject(
        new Error(
          `Compiled UI smoke process exited before returning a result (${signal ?? code}).`,
        ),
      );
    });
    child.send(input, (error) => {
      if (error) reject(error);
    });
    return await promise;
  } finally {
    clearTimeout(deadline);
    child.kill("SIGKILL");
  }
}

/**
 * Runs a fast first-frame render check against the compiled reducer and UI HTML
 * inside happy-dom, mirroring the host's iframeSource handshake.
 */
export async function smokeTestCompiledGame(
  input: SmokeTestCompiledGameInput,
): Promise<UiSmokeResult> {
  const evaluator = input.evaluator ?? nodeSubprocessEvaluator;
  const timeoutMs = input.timeoutMs ?? DEFAULT_SMOKE_TIMEOUT_MS;
  let initial: { playerIds: string[]; frame: PluginGameplayFrame };
  try {
    initial = await projectInitialSmokeFrame(
      input.reducerBytes,
      input.manifest,
      evaluator,
    );
  } catch (error) {
    const file =
      error instanceof SourceValidationError &&
      typeof error.details.path === "string"
        ? error.details.path
        : "app/index.ts";
    return {
      kind: "failed",
      diagnostics: [
        smokeDiagnostic(
          "ui_smoke_error",
          `First-frame smoke check failed while initializing game state: ${error instanceof Error ? error.message : String(error)}`,
          file,
        ),
      ],
    };
  }

  try {
    const result = await smokeUi(
      {
        uiHtml: input.uiHtml,
        ...initial,
        assetPaths: collectAssetPaths(input.manifest, input.assetPaths),
      },
      timeoutMs,
    );
    if (result.kind === "passed") return result;
    return {
      kind: "failed",
      diagnostics: [
        smokeDiagnostic(
          result.code,
          result.message,
          "ui/index.tsx",
          result.details,
        ),
      ],
    };
  } catch (error) {
    return {
      kind: "failed",
      diagnostics: [
        smokeDiagnostic(
          "ui_smoke_error",
          error instanceof Error ? error.message : String(error),
        ),
      ],
    };
  }
}
