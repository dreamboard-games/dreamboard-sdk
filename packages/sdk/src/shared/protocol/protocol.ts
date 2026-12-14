import type { AmbientCommand } from "../ambient.js";
import type { HapticStyle } from "../haptics.js";
import type { TutorialProgress } from "../tutorial.js";
import type {
  GameplayBasis,
  PluginPreferences,
  PluginLaunchMode,
  InteractionDescriptor,
  PluginGameplayFrame,
  PluginSessionDescriptor,
} from "./frame.js";
import type { TableFrame } from "../runtime-types.js";
import type { RuntimeJson } from "../runtime-json.js";
import type { CompactGameplayFrame } from "./compact-frame.js";

export const DREAMBOARD_PLUGIN_PROTOCOL = "dreamboard-plugin" as const;
export const DREAMBOARD_PLUGIN_PROTOCOL_VERSION = 11 as const;

export type InteractionResult =
  | {
      readonly clientActionId: string;
      readonly accepted: true;
    }
  | {
      readonly type: "interaction.result";
      readonly clientActionId: string;
      readonly accepted: false;
      readonly errorCode: string;
      readonly message?: string;
    };

export interface SubmitInteractionCommand {
  readonly type: "interaction.submit";
  readonly clientActionId: string;
  readonly basis: GameplayBasis;
  readonly interactionId: string;
  readonly params: RuntimeJson;
}

export interface CancelInteractionCommand {
  readonly type: "interaction.cancel";
  readonly clientActionId: string;
  readonly basis: GameplayBasis;
  readonly interactionId: string;
}

export type HostToPluginPayload =
  | {
      readonly type: "runtime.init";
      readonly session: PluginSessionDescriptor;
    }
  | {
      readonly type: "runtime.preferences";
      readonly preferences: PluginPreferences;
      readonly mode?: PluginLaunchMode;
    }
  | { readonly type: "gameplay.table-frame"; readonly frame: TableFrame }
  | {
      readonly type: "gameplay.frame";
      readonly frame: PluginGameplayFrame;
      /** Confirms a durable action covered by this frame. Independent of causedBy. */
      readonly acknowledgedClientActionId?: string;
    }
  | {
      readonly type: "gameplay.compact-frame";
      readonly frame: CompactGameplayFrame;
      readonly acknowledgedClientActionId?: string;
    }
  | ({ readonly type: "runtime.tutorialProgress" } & TutorialProgress)
  | Extract<InteractionResult, { accepted: false }>;

export type PluginToHostPayload =
  | { readonly type: "runtime.ready" }
  | {
      readonly type: "runtime.capabilities";
      readonly compactGameplayFrames: true;
      readonly supportsPresentation?: true;
      readonly supportsFeedbackPreferences?: true;
      readonly supportsAtomicSeatFollow?: true;
      readonly supportsTable?: true;
      readonly ownsTurnFeedback?: boolean;
      readonly hasVisualRules?: boolean;
      readonly hasTutorial?: boolean;
    }
  | { readonly type: "runtime.tutorialNext" }
  | { readonly type: "runtime.tutorialPrev" }
  | { readonly type: "runtime.tutorialReplay" }
  | { readonly type: "runtime.exitMode" }
  | { readonly type: "runtime.haptic"; readonly style: HapticStyle }
  | {
      readonly type: "runtime.ambient";
      readonly ambient: AmbientCommand | null;
    }
  | {
      /** The game UI is (or is no longer) animating the frame at `version`. Hosts hold bot turns until it is idle. */
      readonly type: "runtime.presentation";
      readonly version: number;
      readonly busy: boolean;
    }
  | { readonly type: "runtime.resume"; readonly pendingClientActionId?: string }
  | {
      readonly type: "runtime.ack";
      /** Echoes the host envelope sequence. It is delivery order only. */
      readonly sequence: number;
      readonly clientReceivedAtMs?: number;
      readonly clientRenderedAtMs?: number;
    }
  | SubmitInteractionCommand
  | CancelInteractionCommand
  | {
      readonly type: "runtime.error";
      readonly message: string;
      readonly code?: string;
    };

export interface PluginProtocolEnvelope<Payload> {
  readonly protocol: typeof DREAMBOARD_PLUGIN_PROTOCOL;
  readonly version: typeof DREAMBOARD_PLUGIN_PROTOCOL_VERSION;
  readonly channelId: string;
  /** Delivery order only. It is not a game revision. */
  readonly sequence: number;
  readonly payload: Payload;
}

export type HostToPluginEnvelope = PluginProtocolEnvelope<HostToPluginPayload>;
export type PluginToHostEnvelope = PluginProtocolEnvelope<PluginToHostPayload>;

export type ActionSetVersionInput = {
  readonly version: number;
  readonly availableInteractions: readonly InteractionDescriptor[];
};
