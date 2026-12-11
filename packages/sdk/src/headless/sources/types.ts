import type { Store } from "@tanstack/store";
import type {
  CancelInteractionCommand,
  SubmitInteractionCommand,
} from "../../shared/protocol/protocol.js";
import type {
  PluginGameplayFrame,
  PluginPlayerSummary,
} from "../../shared/protocol/frame.js";
import type { RuntimeJson } from "../../shared/runtime-json.js";

export type SourceCommand = SubmitInteractionCommand | CancelInteractionCommand;
export interface SourceContext {
  readonly sessionId: string;
  readonly playerId: string;
}
export interface SourceSnapshot {
  readonly causedBy?: string;
  readonly me: string;
  readonly players: readonly PluginPlayerSummary[];
  readonly frame: Omit<PluginGameplayFrame, "basis">;
  readonly version: number;
}
export type SubmitResult =
  | { readonly accepted: true }
  | {
      readonly accepted: false;
      readonly errorCode: string;
      readonly message?: string;
    };
export interface SourceRequest {
  readonly clientActionId: string;
  readonly interactionId: string;
  readonly operation: "submit" | "cancel";
}
export type SourceState =
  | {
      readonly connection: "connecting";
      readonly snapshot: null;
      readonly request: null;
      readonly failure: null;
    }
  | {
      readonly connection: "ready";
      readonly snapshot: SourceSnapshot;
      readonly request: SourceRequest | null;
      readonly failure: null;
    }
  | {
      readonly connection: "recovering";
      readonly snapshot: SourceSnapshot | null;
      readonly request: SourceRequest | null;
      readonly failure: null;
    }
  | {
      readonly connection: "failed";
      readonly snapshot: SourceSnapshot | null;
      readonly request: null;
      /** Terminal diagnostic, retained locally. */
      readonly failure: Readonly<Error>;
    }
  | {
      readonly connection: "closed";
      readonly snapshot: SourceSnapshot | null;
      readonly request: null;
      readonly failure: null;
    };
export interface PresentationStatus {
  readonly version: number;
  readonly busy: boolean;
}
export interface GameSource {
  /** Notify the presentation host that the game UI cannot render. */
  reportRenderError?(error: Error): void;
  /** Resolve a repository asset path under `assets/` to its delivered runtime URL. */
  resolveAsset?(path: string): string | undefined;
  /** Resolve a delivered runtime asset URL back to its repository path under `assets/`. */
  resolveAssetPath?(url: string): string | undefined;
  playHaptic?(style: import("../../shared/haptics.js").HapticStyle): boolean;
  /** Request host-owned ambient music playback, or `null` to fade out. */
  setAmbient?(
    ambient: import("../../shared/ambient.js").AmbientCommand | null,
  ): void;
  /**
   * `usePresentation` reports whether the UI is still animating the frame at
   * `version`. Hosts hold bot turns until that frame is idle. Pass `null` when
   * the presenter stops observing frames.
   */
  reportPresentation?(status: PresentationStatus | null): void;
  readonly presentation?: Pick<
    Store<import("./iframe.js").PluginPresentation>,
    "get" | "subscribe"
  >;
  readonly store: Pick<Store<SourceState>, "get" | "subscribe">;
  dispose(): void;
}
export interface CommandSource extends GameSource {
  submit(interactionId: string, params: RuntimeJson): Promise<SubmitResult>;
  cancel(interactionId: string): Promise<SubmitResult>;
}
/** Testing-owned sources can add local actions without widening hosted sources. */
export interface ApplySource<Action, Result = void> extends GameSource {
  apply(action: Action): Result;
}
