import { Console } from "node:console";
import { Writable } from "node:stream";
import { build } from "esbuild";
import { Window } from "happy-dom";
import { z } from "zod";
import {
  DREAMBOARD_PLUGIN_PROTOCOL,
  DREAMBOARD_PLUGIN_PROTOCOL_VERSION,
  PluginGameplayFrameSchema,
  PluginToHostEnvelopeSchema,
  type HostToPluginEnvelope,
  type PluginGameplayFrame,
  type PluginSessionDescriptor,
} from "@dreamboard-games/sdk";
import type { GameTopologyManifest } from "@dreamboard-games/sdk/reducer";
import type { CompilerDiagnostic } from "./diagnostics.js";
import {
  ModuleEvaluationLimitError,
  nodeSubprocessEvaluator,
  type ModuleEvaluator,
} from "./evaluator.js";
import { SourceValidationError } from "./source-validation-error.js";

const SMOKE_ORIGIN = "https://dreamboard.smoke.local";
const SMOKE_SESSION_ID = "dreamboard-smoke-session";
const SMOKE_CHANNEL_ID = "dreamboard-smoke-channel";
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

const earlyErrorSchema = z.object({
  protocol: z.literal("dreamboard.plugin.early-error"),
  version: z.literal(1),
  code: z.string().optional(),
  message: z.string(),
  stack: z.string().optional(),
});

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

function createSilentConsole(): Console {
  const sink = new Writable({
    write(_chunk, _encoding, callback) {
      callback();
    },
  });
  return new Console({ stdout: sink, stderr: sink });
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function errorMessageFrom(value: unknown, fallback: string): string {
  if (value instanceof Error && value.message) return value.message;
  if (typeof value === "string" && value.length > 0) return value;
  return fallback;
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

  const win = new Window({
    url: `${SMOKE_ORIGIN}/`,
    width: 1280,
    height: 800,
    console: createSilentConsole(),
    settings: {
      enableJavaScriptEvaluation: true,
      suppressInsecureJavaScriptEnvironmentWarning: true,
      disableCSSFileLoading: true,
      disableJavaScriptFileLoading: true,
      disableIframePageLoading: true,
      handleDisabledFileLoadingAsSuccess: true,
      timer: {
        preventTimerLoops: true,
      },
    },
  });

  const capturedErrors: Array<{ message: string; details?: string }> = [];
  let blobSequence = 0;
  let ready = false;
  let frameAcked = false;
  let hostSequence = 0;

  try {
    // Ensure standard browser globals missing from happy-dom's VM realm exist.
    if (typeof Reflect.get(win, "structuredClone") !== "function") {
      Object.defineProperty(win, "structuredClone", {
        value: structuredClone,
        configurable: true,
        writable: true,
      });
    }
    if (typeof Reflect.get(win.URL, "createObjectURL") !== "function") {
      Reflect.set(
        win.URL,
        "createObjectURL",
        () => `blob:${SMOKE_ORIGIN}/smoke-${++blobSequence}`,
      );
    }
    if (typeof Reflect.get(win.URL, "revokeObjectURL") !== "function") {
      Reflect.set(win.URL, "revokeObjectURL", () => {});
    }

    const sendToIframe = (payload: HostToPluginEnvelope["payload"]) => {
      const envelope: HostToPluginEnvelope = {
        protocol: DREAMBOARD_PLUGIN_PROTOCOL,
        version: DREAMBOARD_PLUGIN_PROTOCOL_VERSION,
        channelId: SMOKE_CHANNEL_ID,
        sequence: ++hostSequence,
        payload,
      };
      const event = new win.MessageEvent("message", {
        data: envelope,
        origin: SMOKE_ORIGIN,
      });
      Object.defineProperty(event, "source", {
        value: hostParent,
        configurable: true,
      });
      win.dispatchEvent(event);
    };

    const hostParent = {
      postMessage(data: unknown) {
        const early = earlyErrorSchema.safeParse(data);
        if (early.success) {
          capturedErrors.push({
            message: early.data.message,
            details: early.data.stack,
          });
          return;
        }
        const parsed = PluginToHostEnvelopeSchema.safeParse(data);
        if (!parsed.success) return;
        const payload = parsed.data.payload;
        if (payload.type === "runtime.error") {
          capturedErrors.push({
            message: `${payload.code}: ${payload.message}`,
          });
        } else if (payload.type === "runtime.ready") {
          ready = true;
          sendToIframe({
            type: "gameplay.frame",
            frame: initial.frame,
          });
        } else if (
          payload.type === "runtime.ack" &&
          ready &&
          payload.sequence >= 2
        ) {
          frameAcked = true;
        }
      },
    };

    Object.defineProperty(win, "parent", {
      value: hostParent,
      configurable: true,
    });

    win.addEventListener("error", (event) => {
      const err: unknown = Reflect.get(event, "error");
      const msg: unknown = Reflect.get(event, "message");
      capturedErrors.push({
        message: errorMessageFrom(
          err,
          errorMessageFrom(msg, "Uncaught UI error"),
        ),
        details: err instanceof Error ? err.stack : undefined,
      });
    });

    win.addEventListener("unhandledrejection", (event) => {
      const reason: unknown = Reflect.get(event, "reason");
      capturedErrors.push({
        message: errorMessageFrom(reason, "Unhandled promise rejection in UI"),
        details: reason instanceof Error ? reason.stack : undefined,
      });
    });

    win.document.open();
    win.document.write(input.uiHtml);
    win.document.close();

    // Build session assets using the iframe window's Blob realm so instanceof Blob succeeds.
    const assetPaths = collectAssetPaths(input.manifest, input.assetPaths);
    const assets: Record<string, Blob> = {};
    for (const assetPath of assetPaths) {
      // eslint-disable-next-line no-restricted-syntax -- happy-dom's Blob is a cross-realm Blob compatible with the iframe window's instanceof Blob check.
      assets[assetPath] = new win.Blob([new Uint8Array([0])], {
        type: "application/octet-stream",
      }) as unknown as Blob;
    }

    const session: PluginSessionDescriptor = {
      sessionId: SMOKE_SESSION_ID,
      players: initial.playerIds.map((playerId, index) => ({
        playerId,
        displayName: `Player ${index + 1}`,
      })),
      ...(assetPaths.length > 0 ? { assets } : {}),
    };

    // Wait briefly for inline scripts to register message listeners, then initiate handshake.
    await sleep(10);
    if (capturedErrors.length === 0) {
      sendToIframe({ type: "runtime.init", session });
    }

    const deadline = Date.now() + timeoutMs;
    const noIframeGraceMs = 150;
    const startedAt = Date.now();
    while (Date.now() < deadline && capturedErrors.length === 0) {
      if (frameAcked) break;
      if (!ready && Date.now() - startedAt >= noIframeGraceMs) break;
      await sleep(15);
    }

    // Flush React layout/passive effects and animation frames after the first frame lands.
    await sleep(30);

    const firstError = capturedErrors[0];
    if (firstError) {
      return {
        kind: "failed",
        diagnostics: [
          smokeDiagnostic(
            "ui_smoke_error",
            `Compiled UI crashed during first-frame render: ${firstError.message}`,
            "ui/index.tsx",
            firstError.details,
          ),
        ],
      };
    }

    const root = win.document.getElementById("root");
    const rootHasVisibleContent = Boolean(
      root &&
      ((root.textContent ?? "").trim().length > 0 ||
        root.querySelector(
          "img, svg, canvas, video, button, input, select, textarea, a, [role]",
        ) !== null),
    );
    const bodyHasNonScriptContent = [
      ...(win.document.body?.childNodes ?? []),
    ].some(
      (node) =>
        node !== root &&
        node.nodeName !== "SCRIPT" &&
        node.nodeName !== "STYLE" &&
        (node.nodeType === 1 || (node.textContent ?? "").trim().length > 0),
    );
    if (!rootHasVisibleContent && !bodyHasNonScriptContent) {
      return {
        kind: "failed",
        diagnostics: [
          smokeDiagnostic(
            "ui_smoke_empty_render",
            "Compiled UI rendered an empty #root on the first frame.",
            "ui/index.tsx",
          ),
        ],
      };
    }

    return { kind: "passed" };
  } catch (error) {
    return {
      kind: "failed",
      diagnostics: [
        smokeDiagnostic(
          "ui_smoke_error",
          `Compiled UI smoke check threw: ${error instanceof Error ? error.message : String(error)}`,
          "ui/index.tsx",
          error instanceof Error ? error.stack : undefined,
        ),
      ],
    };
  } finally {
    await win.happyDOM.close();
  }
}
