import {
  AmbientCommandSchema,
  ambientCommandsEqual,
  type AmbientCommand,
} from "../../shared/ambient.js";
import type { TutorialProgress } from "../../shared/tutorial.js";
import {
  DREAMBOARD_PLUGIN_PROTOCOL,
  DREAMBOARD_PLUGIN_PROTOCOL_VERSION,
} from "../../shared/protocol/protocol.js";
import { HostToPluginEnvelopeSchema } from "../../shared/protocol/schema.js";
import { hydrateCompactGameplayFrame } from "../../shared/protocol/compact-frame.js";
import type { PluginToHostPayload } from "../../shared/protocol/protocol.js";
import { createSourceLifecycle } from "./lifecycle.js";
import { tableSource, type TableSnapshot } from "./table.js";
import type { CommandSource, PresentationStatus } from "./types.js";

import { createStore } from "@tanstack/store";
import type {
  PluginPreferences,
  PluginPlayerSummary,
  PluginLaunchMode,
} from "../../shared/protocol/frame.js";

export interface PluginPresentation {
  readonly mode: PluginLaunchMode;
  readonly preferences: PluginPreferences;
}

/** Pins its parent window, origin and channel at the first valid initialization. */
export function iframeSource<Game = unknown>(
  options: {
    timeoutMs?: number;
    ownsTurnFeedback?: boolean;
    hasVisualRules?: boolean;
    hasTutorial?: boolean;
    onTutorialProgress?(progress: TutorialProgress): void;
    /** Opt in to display and controller presentation. The display gets no seat frames. */
    onTableFrame?(
      snapshot: TableSnapshot<Game>,
      players: readonly PluginPlayerSummary[],
    ): void;
    onPresentationChange?(state: PluginPresentation): void;
    /** Trusted pass-and-play hosts may change seats without replacing the iframe. */
    followHostSeat?: boolean;
  } = {},
) {
  const presentation = createStore<PluginPresentation>({
    mode: "play",
    preferences: { muted: false, haptics: true },
  });
  function update(preferences?: PluginPreferences, mode?: PluginLaunchMode) {
    const previous = presentation.get();
    const next = {
      preferences: preferences ?? previous.preferences,
      mode: mode ?? previous.mode,
    };
    presentation.setState(() => next);
    options.onPresentationChange?.(next);
  }
  const target = window;
  const parent = target.parent;
  let channel: { id: string; origin: string } | null = null;
  let table: ReturnType<typeof tableSource<Game>> | undefined;
  let pendingRenderError: Error | null = null;
  let negotiated = false;
  let desiredAmbient: AmbientCommand | null | undefined = undefined;
  let lastSentAmbient: AmbientCommand | null | undefined = undefined;
  let sequence = 0;
  let receivedSequence = -1;
  const send = (payload: PluginToHostPayload) => {
    if (!channel) throw new Error("Iframe source is not initialized.");
    parent.postMessage(
      {
        protocol: DREAMBOARD_PLUGIN_PROTOCOL,
        version: DREAMBOARD_PLUGIN_PROTOCOL_VERSION,
        channelId: channel.id,
        sequence: ++sequence,
        payload,
      },
      channel.origin,
    );
  };
  const lifecycle = createSourceLifecycle({
    timeoutMs: options.timeoutMs,
    followHostSeat: options.followHostSeat,
    send,
    recover: (pendingClientActionId) =>
      send({ type: "runtime.resume", pendingClientActionId }),
    close: () => target.removeEventListener("message", receive),
  });
  const isOpen = () => {
    const { connection } = lifecycle.source.store.get();
    return connection !== "closed" && connection !== "failed";
  };
  function reportRenderError(error: Error) {
    if (!isOpen()) return;
    if (!channel) {
      pendingRenderError = error;
      return;
    }
    try {
      send({
        type: "runtime.error",
        code: "ui-render-error",
        message: error.message,
      });
    } finally {
      lifecycle.fail(error);
    }
  }
  function receive(event: MessageEvent) {
    if (event.source !== parent) return;
    const parsed = HostToPluginEnvelopeSchema.safeParse(event.data);
    if (!parsed.success) {
      const data: unknown = event.data;
      if (
        channel &&
        event.origin === channel.origin &&
        typeof data === "object" &&
        data !== null &&
        "channelId" in data &&
        data.channelId === channel.id
      ) {
        try {
          send({
            type: "runtime.error",
            code: "host-runtime-protocol-mismatch",
            message: "Iframe source received an invalid host envelope.",
          });
        } finally {
          lifecycle.fail(new Error("Invalid iframe host envelope."));
        }
      }
      return;
    }
    const envelope = parsed.data;
    const initialized = channel !== null;
    if (!channel) {
      if (envelope.payload.type !== "runtime.init") return;
      channel = { id: envelope.channelId, origin: event.origin };
    }
    if (
      channel.id !== envelope.channelId ||
      channel.origin !== event.origin ||
      envelope.sequence <= receivedSequence
    )
      return;
    receivedSequence = envelope.sequence;
    const payload = envelope.payload;
    if (payload.type === "runtime.init") {
      if (pendingRenderError) {
        reportRenderError(pendingRenderError);
        pendingRenderError = null;
        return;
      }
      const display = payload.session.mode === "display";
      if (initialized && display !== Boolean(table)) {
        lifecycle.fail(
          new Error("Cannot switch between a player and a display."),
        );
        return;
      }
      if (display && !table) {
        const render = options.onTableFrame;
        if (!render) {
          reportRenderError(new Error("This game has no table display."));
          return;
        }
        const { sessionId, players } = payload.session;
        const displaySource = tableSource<Game>(sessionId);
        displaySource.store.subscribe(() =>
          render(displaySource.store.get()!, players),
        );
        table = displaySource;
      }
      lifecycle.session(payload.session);
      if (isOpen()) {
        // Older hosts can ignore the capability and still receive ready.
        send({ type: "runtime.capabilities", compactGameplayFrames: true });
        const capabilities = {
          type: "runtime.capabilities",
          compactGameplayFrames: true,
          supportsPresentation: true,
          ...(options.ownsTurnFeedback !== undefined && {
            ownsTurnFeedback: options.ownsTurnFeedback,
          }),
          ...(options.hasVisualRules !== undefined && {
            hasVisualRules: options.hasVisualRules,
          }),
          ...(options.hasTutorial !== undefined && {
            hasTutorial: options.hasTutorial,
          }),
        } as const;
        send(capabilities);
        send({ ...capabilities, supportsFeedbackPreferences: true });
        if (options.followHostSeat)
          send({
            ...capabilities,
            supportsFeedbackPreferences: true,
            supportsAtomicSeatFollow: true,
          });
        if (options.onTableFrame)
          send({
            ...capabilities,
            supportsFeedbackPreferences: true,
            ...(options.followHostSeat && {
              supportsAtomicSeatFollow: true as const,
            }),
            supportsTable: true,
          });
        if (payload.session.preferences || payload.session.mode)
          update(payload.session.preferences, payload.session.mode);
        send({ type: "runtime.ready" });
        if (
          desiredAmbient !== undefined &&
          (lastSentAmbient === undefined ||
            !ambientCommandsEqual(lastSentAmbient, desiredAmbient))
        ) {
          send({ type: "runtime.ambient", ambient: desiredAmbient });
          lastSentAmbient = desiredAmbient;
        }
      }
    } else if (payload.type === "gameplay.table-frame") {
      if (!table)
        return lifecycle.fail(new Error("Table frame sent to a player."));
      try {
        table.receive(payload.frame);
      } catch (error) {
        reportRenderError(
          error instanceof Error ? error : new Error("Invalid table frame."),
        );
        return;
      }
    } else if (
      table &&
      (payload.type === "gameplay.frame" ||
        payload.type === "gameplay.compact-frame")
    ) {
      return lifecycle.fail(new Error("Seat frame sent to a display."));
    } else if (payload.type === "gameplay.frame")
      lifecycle.frame(payload.frame, payload.acknowledgedClientActionId);
    else if (payload.type === "gameplay.compact-frame")
      lifecycle.frame(
        hydrateCompactGameplayFrame(payload.frame),
        payload.acknowledgedClientActionId,
      );
    else if (
      payload.type === "runtime.tutorialProgress" &&
      isOpen() &&
      presentation.get().mode === "tutorial"
    )
      options.onTutorialProgress?.(payload);
    else if (payload.type === "runtime.preferences" && isOpen()) {
      if (payload.mode && (payload.mode === "display") !== Boolean(table))
        return lifecycle.fail(
          new Error("Cannot switch between a player and a display."),
        );
      negotiated = true;
      update(payload.preferences, payload.mode);
    } else if (payload.type === "interaction.result") lifecycle.result(payload);
    if (isOpen()) send({ type: "runtime.ack", sequence: envelope.sequence });
  }
  target.addEventListener("message", receive);
  return {
    ...lifecycle.source,
    reportRenderError,
    presentation,
    resolveAsset: lifecycle.resolveAsset,
    resolveAssetPath: lifecycle.resolveAssetPath,
    setAmbient(ambient: AmbientCommand | null) {
      const normalized =
        ambient === null ? null : AmbientCommandSchema.parse(ambient);
      if (
        desiredAmbient !== undefined &&
        ambientCommandsEqual(desiredAmbient, normalized)
      )
        return;
      desiredAmbient = normalized;
      if (!channel || !isOpen()) return;
      send({ type: "runtime.ambient", ambient: normalized });
      lastSentAmbient = normalized;
    },
    reportPresentation(status: PresentationStatus | null) {
      if (!channel || !isOpen()) return;
      const version =
        status?.version ?? lifecycle.source.store.get().snapshot?.version;
      if (version !== undefined)
        send({
          type: "runtime.presentation",
          version,
          busy: status?.busy ?? false,
        });
    },
    playHaptic(style) {
      if (!negotiated || !isOpen()) return false;
      send({ type: "runtime.haptic", style });
      return true;
    },
    nextTutorialStep() {
      if (isOpen() && presentation.get().mode === "tutorial")
        send({ type: "runtime.tutorialNext" });
    },
    prevTutorialStep() {
      if (isOpen() && presentation.get().mode === "tutorial")
        send({ type: "runtime.tutorialPrev" });
    },
    replayTutorial() {
      if (isOpen() && presentation.get().mode === "tutorial")
        send({ type: "runtime.tutorialReplay" });
    },
    exitMode() {
      if (isOpen() && presentation.get().mode !== "play")
        send({ type: "runtime.exitMode" });
    },
  } satisfies CommandSource & {
    presentation: typeof presentation;
    resolveAsset(path: string): string | undefined;
    resolveAssetPath(url: string): string | undefined;
    setAmbient(ambient: AmbientCommand | null): void;
    exitMode(): void;
    nextTutorialStep(): void;
    prevTutorialStep(): void;
    replayTutorial(): void;
  };
}
