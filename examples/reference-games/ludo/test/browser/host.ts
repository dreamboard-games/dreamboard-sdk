import {
  DREAMBOARD_PLUGIN_PROTOCOL,
  DREAMBOARD_PLUGIN_PROTOCOL_VERSION,
  computePluginActionSetVersion,
  type HostToPluginEnvelope,
  type HostToPluginPayload,
  type PluginToHostEnvelope,
  type SubmitInteractionCommand,
} from "@dreamboard-games/sdk";
import { createDevelopmentSource } from "../../ui/development-source";

// Only the host has a reducer. The real iframe receives the seat projection.
const query = new URLSearchParams(location.search);
const source = await createDevelopmentSource(query);
const initial = source.inspect();
const iframe = document.createElement("iframe");
iframe.style.cssText =
  "position: fixed; inset: 0; width: 100%; height: 100%; border: 0";
iframe.srcdoc =
  '<div id="root"></div><script type="module" src="/ui/index.tsx"></script>';
const sessionId = crypto.randomUUID();
let sequence = 0;
function send(payload: HostToPluginPayload) {
  iframe.contentWindow!.postMessage(
    {
      protocol: DREAMBOARD_PLUGIN_PROTOCOL,
      version: DREAMBOARD_PLUGIN_PROTOCOL_VERSION,
      channelId: sessionId,
      sequence: ++sequence,
      payload,
    } satisfies HostToPluginEnvelope,
    location.origin,
  );
}

let version = initial.version;
function publish(
  snapshot: typeof initial,
  causedBy?: string,
  acknowledge = false,
) {
  const { frame, me } = snapshot;
  send({
    type: "gameplay.frame",
    frame: {
      ...frame,
      causedBy,
      basis: {
        sessionId,
        perspectivePlayerId: me,
        version,
        actionSetVersion: computePluginActionSetVersion({
          version,
          availableInteractions: frame.availableInteractions,
        }),
      },
    },
    acknowledgedClientActionId: acknowledge ? causedBy : undefined,
  });
}

const commands: SubmitInteractionCommand[] = [];
const host = {
  commands,
  busy: false,
  ticks: 0,
  async commit(acknowledge = true) {
    const { interactionId, params, clientActionId } = commands.at(-1)!;
    const result = await source.submit(interactionId, params);
    if (!result.accepted) throw new Error(result.errorCode);
    version++;
    publish(source.inspect(), clientActionId, acknowledge);
  },
  acknowledge() {
    publish(source.inspect(), commands.at(-1)!.clientActionId, true);
  },
  unrelated() {
    version++;
    publish(initial);
  },
  reject() {
    send({
      type: "interaction.result",
      clientActionId: commands.at(-1)!.clientActionId,
      accepted: false,
      errorCode: "rejected",
      message: "Please retry your turn.",
    });
  },
};
declare global {
  interface Window {
    host: typeof host;
  }
}
window.host = host;
window.addEventListener(
  "message",
  ({ source, data }: MessageEvent<PluginToHostEnvelope>) => {
    if (source !== iframe.contentWindow || data.channelId !== sessionId) return;
    const { payload } = data;
    if (payload.type === "runtime.error") throw new Error(payload.message);
    if (payload.type === "runtime.haptic" && payload.style === "tick")
      host.ticks++;
    if (payload.type === "runtime.presentation") host.busy = payload.busy;
    if (payload.type === "interaction.submit") {
      commands.push(payload);
      if (query.has("delay")) {
        const delay = Number(query.get("delay"));
        if (delay) setTimeout(() => host.commit(), delay);
        else void host.commit();
      }
    }
  },
);
iframe.onload = () => {
  send({
    type: "runtime.init",
    session: { sessionId, players: initial.players },
  });
  send({
    type: "runtime.preferences",
    preferences: { muted: false, haptics: true },
  });
  publish(initial);
};
document.body.append(iframe);
