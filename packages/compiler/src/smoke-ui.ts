import { Console } from "node:console";
import { Writable } from "node:stream";
import { Window } from "happy-dom";
import { z } from "zod";
import {
  DREAMBOARD_PLUGIN_PROTOCOL,
  DREAMBOARD_PLUGIN_PROTOCOL_VERSION,
  PluginToHostEnvelopeSchema,
  type HostToPluginEnvelope,
  type PluginSessionDescriptor,
} from "@dreamboard-games/sdk";
import type { UiRenderInput, UiRenderResult } from "./smoke.js";

const SMOKE_ORIGIN = "https://dreamboard.smoke.local";
const SMOKE_CHANNEL_ID = "dreamboard-smoke-channel";

const earlyErrorSchema = z.object({
  protocol: z.literal("dreamboard.plugin.early-error"),
  version: z.literal(1),
  code: z.string().optional(),
  message: z.string(),
  stack: z.string().optional(),
});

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

async function renderUi(input: UiRenderInput): Promise<UiRenderResult> {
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
  let usesIframe = false;
  let ready = false;
  let frameSequence: number | undefined;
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

    // happy-dom resolves inherited CSS variables lazily without cycle detection,
    // which throws RangeError on valid parent/child re-bindings such as
    // `.db-table-table { --surface-card-w: var(--card-w, ...) }` +
    // `:where(.db-table-table > *) { --card-w: var(--surface-card-w); }`.
    const isRangeError = (error: unknown): boolean =>
      typeof error === "object" &&
      error !== null &&
      Reflect.get(error, "name") === "RangeError";
    const originalGetComputedStyle = win.getComputedStyle.bind(win);
    win.getComputedStyle = (...args) => {
      const style = originalGetComputedStyle(...args);
      return new Proxy(style, {
        get(target, prop) {
          try {
            const value: unknown = Reflect.get(target, prop, target);
            if (typeof value === "function") {
              return (...fnArgs: unknown[]) => {
                try {
                  return Reflect.apply(
                    value as (...args: unknown[]) => unknown,
                    target,
                    fnArgs,
                  );
                } catch (error) {
                  if (isRangeError(error)) return "";
                  throw error;
                }
              };
            }
            return value;
          } catch (error) {
            if (isRangeError(error)) return "";
            throw error;
          }
        },
      });
    };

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
        if (parsed.data.channelId !== SMOKE_CHANNEL_ID) return;
        usesIframe = true;
        const payload = parsed.data.payload;
        if (payload.type === "runtime.error") {
          capturedErrors.push({
            message: `${payload.code}: ${payload.message}`,
          });
        } else if (payload.type === "runtime.ready") {
          ready = true;
        } else if (
          payload.type === "runtime.ack" &&
          payload.sequence === frameSequence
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
    const { assetPaths } = input;
    const assets: Record<string, Blob> = {};
    for (const assetPath of assetPaths) {
      // eslint-disable-next-line no-restricted-syntax -- happy-dom's Blob is a cross-realm Blob compatible with the iframe window's instanceof Blob check.
      assets[assetPath] = new win.Blob([new Uint8Array([0])], {
        type: "application/octet-stream",
      }) as unknown as Blob;
    }

    const session: PluginSessionDescriptor = {
      sessionId: input.frame.basis.sessionId,
      players: input.playerIds.map((playerId, index) => ({
        playerId,
        displayName: `Player ${index + 1}`,
      })),
      ...(assetPaths.length > 0 ? { assets } : {}),
    };

    // Let pending browser tasks register a late iframe listener. A standalone
    // UI can proceed once those tasks finish without any protocol response.
    let bootIdle = false;
    void win.happyDOM.waitUntilComplete().then(
      () => {
        bootIdle = true;
      },
      (error: unknown) => {
        capturedErrors.push({
          message: errorMessageFrom(error, "UI boot failed"),
        });
      },
    );
    while (capturedErrors.length === 0 && !frameAcked) {
      if (!usesIframe) {
        sendToIframe({ type: "runtime.init", session });
      }
      if (ready && frameSequence === undefined) {
        frameSequence = hostSequence + 1;
        sendToIframe({ type: "gameplay.frame", frame: input.frame });
      }
      if (
        (bootIdle && !usesIframe) ||
        frameAcked ||
        capturedErrors.length > 0
      ) {
        break;
      }
      await sleep(15);
    }

    // Flush React layout/passive effects and animation frames after the first frame lands.
    await sleep(30);

    const firstError = capturedErrors[0];
    if (firstError) {
      return {
        kind: "failed",
        code: "ui_smoke_error",
        message: `Compiled UI crashed during first-frame render: ${firstError.message}`,
        details: firstError.details,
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
        code: "ui_smoke_empty_render",
        message: "Compiled UI rendered an empty #root on the first frame.",
      };
    }

    return { kind: "passed" };
  } catch (error) {
    return {
      kind: "failed",
      code: "ui_smoke_error",
      message: `Compiled UI smoke check threw: ${error instanceof Error ? error.message : String(error)}`,
      details: error instanceof Error ? error.stack : undefined,
    };
  } finally {
    await win.happyDOM.close();
  }
}

process.once("message", async (input: UiRenderInput) => {
  const result = await renderUi(input);
  process.send?.(result);
});
