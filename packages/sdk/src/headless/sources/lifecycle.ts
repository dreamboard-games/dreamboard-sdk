import { playerSeatColor } from "../../shared/protocol/players.js";
import { createStore } from "@tanstack/store";
import {
  PluginSessionDescriptorSchema,
  InteractionResultSchema,
  PluginToHostPayloadSchema,
} from "../../shared/protocol/schema.js";
import type {
  GameplayBasis,
  PluginGameplayFrame,
  PluginSessionDescriptor,
  PluginPlayerSummary,
} from "../../shared/protocol/frame.js";
import { immutableCopy } from "../../shared/immutable.js";
import type {
  CommandSource,
  SourceCommand,
  SourceContext,
  SourceState,
  SubmitResult,
} from "./types.js";

interface Pending {
  readonly command: SourceCommand;
  readonly resolve: (result: SubmitResult) => void;
  readonly reject: (error: Error) => void;
}

/** Adapter-private lifecycle. Transport callbacks must belong to this lifetime. */
export function createSourceLifecycle(options: {
  context?: SourceContext;
  send(command: SourceCommand): void;
  recover(pendingClientActionId?: string): void;
  close(): void;
  timeoutMs?: number;
  followHostSeat?: boolean;
}) {
  let context = options.context ? immutableCopy(options.context) : null;
  const store = createStore<SourceState>(
    Object.freeze({
      snapshot: null,
      connection: "connecting",
      request: null,
      failure: null,
    }),
  );
  let session: Omit<PluginSessionDescriptor, "assets"> | null = null;
  const assetUrls = new Map<string, string>();
  const assetPathsByUrl = new Map<string, string>();
  function deliverAsset(path: string, blob: Blob) {
    const url = URL.createObjectURL(blob);
    assetUrls.set(path, url);
    assetPathsByUrl.set(url, path);
    return url;
  }
  const playerSummaries = new Map<string, PluginPlayerSummary>();
  let basis: GameplayBasis | null = null;
  let pending: Pending | null = null;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let recovered = false;
  let closed = false;
  const clearTimer = () => {
    clearTimeout(timer);
    timer = undefined;
  };
  const publish = (state: SourceState) => {
    if (state.request) Object.freeze(state.request);
    store.setState(() => Object.freeze(state));
  };
  const recovering = () => {
    if (closed) return;
    publish({ ...store.get(), connection: "recovering", failure: null });
  };
  const close = (failure: Error | null) => {
    if (closed) return;
    closed = true;
    clearTimer();
    for (const url of assetUrls.values()) URL.revokeObjectURL(url);
    pending?.reject(failure ?? new Error("Gameplay source disposed."));
    pending = null;
    options.close();
    const snapshot = store.get().snapshot;
    publish(
      failure
        ? {
            connection: "failed",
            snapshot,
            request: null,
            failure: Object.freeze(failure),
          }
        : { connection: "closed", snapshot, request: null, failure: null },
    );
  };
  const fail = (error: Error) => close(error);
  const arm = () => {
    clearTimer();
    timer = setTimeout(() => {
      if (recovered) {
        fail(new Error("Gameplay source recovery timed out."));
        return;
      }
      recovered = true;
      recovering();
      try {
        options.recover(pending?.command.clientActionId);
        if (pending) options.send(pending.command);
        if (pending) arm();
      } catch (error) {
        fail(asError(error));
      }
    }, options.timeoutMs ?? 10_000);
  };
  const start = async (
    operation: "submit" | "cancel",
    interactionId: string,
    params?: unknown,
  ) => {
    const state = store.get();
    if (closed || state.connection !== "ready" || !basis)
      return Promise.reject(new Error("Gameplay source is not open."));
    if (pending)
      return Promise.reject(
        new Error("A gameplay interaction is already pending."),
      );
    const command = immutableCopy(
      PluginToHostPayloadSchema.parse({
        type:
          operation === "cancel" ? "interaction.cancel" : "interaction.submit",
        clientActionId: crypto.randomUUID(),
        basis,
        interactionId,
        ...(operation === "cancel" ? {} : { params }),
      }) as SourceCommand,
    );
    recovered = false;
    const promise = new Promise<SubmitResult>((resolve, reject) => {
      pending = { command, resolve, reject };
    });
    publish({
      ...state,
      request: {
        clientActionId: command.clientActionId,
        interactionId,
        operation,
      },
    });
    arm();
    try {
      options.send(command);
    } catch (error) {
      fail(asError(error));
    }
    return promise;
  };
  const resolveAsset = (path: string) =>
    closed ? undefined : assetUrls.get(path);
  const resolveAssetPath = (url: string) =>
    closed ? undefined : assetPathsByUrl.get(url);
  const source: CommandSource = {
    store: {
      get: () => store.get(),
      subscribe: (listener) => store.subscribe(listener),
    },
    resolveAsset,
    resolveAssetPath,
    submit: (interactionId, params) => start("submit", interactionId, params),
    cancel: (interactionId) => start("cancel", interactionId),
    dispose: () => close(null),
  };
  return {
    source,
    resolveAsset,
    resolveAssetPath,
    retry() {
      if (closed || !pending) return;
      try {
        options.send(pending.command);
      } catch (error) {
        fail(asError(error));
      }
    },
    fail,
    recovering,
    session(value: unknown) {
      if (closed) return;
      const { assets, ...parsed } = PluginSessionDescriptorSchema.parse(value);
      if (
        (context?.sessionId ?? session?.sessionId) &&
        parsed.sessionId !== (context?.sessionId ?? session?.sessionId)
      ) {
        fail(new Error("Gameplay session changed."));
        return;
      }
      // Hosts repeat initialization until ready; the first delivery wins.
      if (session) return;
      session = immutableCopy(parsed);
      for (const [path, blob] of Object.entries(assets ?? {}))
        deliverAsset(path, blob);
    },
    assets(updated: Readonly<Record<string, Blob>>) {
      if (closed) return;
      // Patch the current snapshot by its delivered URLs. Future frames still
      // use repository paths. No second copy of every gameplay frame is needed.
      const replacements = new Map<string, string>();
      for (const [path, blob] of Object.entries(updated)) {
        const previous = assetUrls.get(path);
        replacements.set(previous ?? path, deliverAsset(path, blob));
        if (previous) {
          assetPathsByUrl.delete(previous);
          URL.revokeObjectURL(previous);
        }
      }
      const current = store.get();
      if (current.snapshot && replacements.size) {
        publish({
          ...current,
          snapshot: Object.freeze({
            ...current.snapshot,
            frame: immutableCopy(
              withDeliveredAssetUrls(current.snapshot.frame, replacements),
            ),
          }),
        });
      }
    },
    // Transport adapters admit frames before entering this shared lifecycle.
    frame(parsed: PluginGameplayFrame, acknowledgedClientActionId?: string) {
      if (closed) return;
      if (!session) {
        fail(new Error("Gameplay frame arrived before session metadata."));
        return;
      }
      context ??= {
        sessionId: session.sessionId,
        playerId: parsed.basis.perspectivePlayerId,
      };
      if (parsed.basis.sessionId !== context.sessionId) {
        fail(new Error("Gameplay authority session changed."));
        return;
      }
      const changedSeat = parsed.basis.perspectivePlayerId !== context.playerId;
      if (changedSeat && !options.followHostSeat) {
        fail(new Error("Gameplay perspective changed."));
        return;
      }
      if (!parsed.players.includes(parsed.basis.perspectivePlayerId)) {
        fail(new Error("Gameplay seat is absent from session."));
        return;
      }
      const confirmed =
        pending && pending.command.clientActionId === acknowledgedClientActionId
          ? pending
          : null;
      if (changedSeat || confirmed) {
        clearTimer();
        if (changedSeat && !confirmed)
          pending?.reject(new Error("Gameplay perspective changed."));
        pending = null;
        recovered = false;
      }
      if (changedSeat)
        context = { ...context, playerId: parsed.basis.perspectivePlayerId };
      if (!changedSeat && basis && parsed.basis.version <= basis.version) {
        if (confirmed || store.get().connection === "recovering") {
          publish({
            ...store.get(),
            snapshot: store.get().snapshot!,
            request: confirmed ? null : store.get().request,
            connection: "ready",
            failure: null,
          });
        }
        confirmed?.resolve({ accepted: true });
        return;
      }
      const { basis: nextBasis, ...rawFrame } = parsed;
      basis = immutableCopy(nextBasis);
      const frame = immutableCopy(withDeliveredAssetUrls(rawFrame, assetUrls));
      publish({
        failure: null,
        request: changedSeat || confirmed ? null : store.get().request,
        snapshot: Object.freeze({
          me: context.playerId,
          players: Object.freeze(
            frame.players.map((playerId, index) => {
              let summary = playerSummaries.get(playerId);
              if (!summary) {
                const metadata = session!.players.find(
                  (player) => player.playerId === playerId,
                );
                summary = Object.freeze({
                  playerId,
                  displayName: metadata?.displayName ?? `Player ${index + 1}`,
                  color: metadata?.color ?? playerSeatColor(index),
                });
                playerSummaries.set(playerId, summary);
              }
              return summary;
            }),
          ),
          ...(frame.causedBy === undefined ? {} : { causedBy: frame.causedBy }),
          frame: Object.freeze(frame),
          version: basis.version,
        }),
        connection: "ready",
      });
      confirmed?.resolve({ accepted: true });
    },
    result(value: unknown) {
      if (closed) return;
      const result = InteractionResultSchema.parse(value);
      if (!pending || result.clientActionId !== pending.command.clientActionId)
        return;
      const rejected = pending;
      clearTimer();
      pending = null;
      publish({
        snapshot: store.get().snapshot!,
        request: null,
        connection: "ready",
        failure: null,
      });
      rejected.resolve(
        immutableCopy({
          accepted: false,
          errorCode: result.errorCode,
          ...(result.message === undefined ? {} : { message: result.message }),
        }),
      );
    },
  };
}
function asError(error: unknown): Error {
  return error instanceof Error ? error : new Error(String(error));
}

/** Replaces delivered repository asset paths in card views, backs, tiles and view data with runtime URLs. */
function withDeliveredAssetUrls(
  frame: Omit<PluginGameplayFrame, "basis">,
  urls: ReadonlyMap<string, string>,
): Omit<PluginGameplayFrame, "basis"> {
  if (urls.size === 0) return frame;
  return {
    ...frame,
    view: hydrateAssetPaths(frame.view, urls),
    zones: Object.fromEntries(
      Object.entries(frame.zones).map(([zoneId, hosts]) => [
        zoneId,
        Object.fromEntries(
          Object.entries(hosts).map(([hostId, zone]) => [
            hostId,
            {
              ...zone,
              tiles: zone.tiles.map((tile) =>
                tile.disclosure === "visible" && tile.frontImage !== undefined
                  ? {
                      ...tile,
                      frontImage: urls.get(tile.frontImage) ?? tile.frontImage,
                    }
                  : tile,
              ),
              cardViewsById: Object.fromEntries(
                Object.entries(zone.cardViewsById).map(([cardId, card]) => [
                  cardId,
                  {
                    ...card,
                    frontImage:
                      card.frontImage === undefined
                        ? undefined
                        : (urls.get(card.frontImage) ?? card.frontImage),
                    backImage:
                      card.backImage === undefined
                        ? undefined
                        : (urls.get(card.backImage) ?? card.backImage),
                  },
                ]),
              ),
              cardBacksById: Object.fromEntries(
                Object.entries(zone.cardBacksById).map(([cardId, path]) => [
                  cardId,
                  urls.get(path) ?? path,
                ]),
              ),
            },
          ]),
        ),
      ]),
    ),
  };
}

function hydrateAssetPaths(
  value: unknown,
  urls: ReadonlyMap<string, string>,
): unknown {
  if (typeof value === "string") {
    return urls.get(value) ?? value;
  }
  if (Array.isArray(value)) {
    let changed = false;
    const mapped = value.map((item) => {
      const next = hydrateAssetPaths(item, urls);
      if (next !== item) changed = true;
      return next;
    });
    return changed ? mapped : value;
  }
  if (value !== null && typeof value === "object") {
    let changed = false;
    const entries = Object.entries(value as Record<string, unknown>);
    const next: Record<string, unknown> = {};
    for (const [key, item] of entries) {
      const hydrated = hydrateAssetPaths(item, urls);
      if (hydrated !== item) changed = true;
      next[key] = hydrated;
    }
    return changed ? next : value;
  }
  return value;
}
