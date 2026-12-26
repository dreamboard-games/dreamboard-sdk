import {
  computePluginActionSetVersion,
  materializePluginGameplayFrame,
} from "@dreamboard-games/sdk";
import { localSource, scenarioSource } from "@dreamboard-games/sdk/testing";
import game from "../app/game";
import bundle from "../app/index";
import { ids } from "../app/manifest";
import ludoScenario from "../test/scenarios/ludo.scenario";

export const SCENARIOS = {
  ludo: ludoScenario,
} as const;

export type LudoDevelopmentSource = Awaited<
  ReturnType<typeof createDevelopmentSource>
>;

export async function createDevelopmentSource(query: URLSearchParams) {
  const name = query.get("scenario");
  const scenario = Object.entries(SCENARIOS).find(
    ([key, value]) => key === name || value.id === name,
  )?.[1];
  if (name && !scenario) {
    throw new Error(`Unknown Ludo scenario '${name}'.`);
  }
  const as = query.get("as") ?? "player-1";
  const at = query.get("at");
  const seedParam = query.get("seed");
  const parsedSeed = seedParam !== null ? Number(seedParam) : Number.NaN;
  const seed = Number.isInteger(parsedSeed) && parsedSeed >= 0 ? parsedSeed : 2;
  return scenario
    ? scenarioSource(game, scenario, {
        bundle,
        as,
        ...(at ? { at } : {}),
      })
    : localSource(game, { bundle, players: 4, seed, as });
}

export async function createFreshLiveSource(
  as = "player-1",
  seed = Math.floor(Math.random() * 1_000_000) + 1,
) {
  return localSource(game, { bundle, players: 4, seed, as });
}

/**
 * Execute one tactical bot decision for the currently active non-human seat
 * without switching the local human player's perspective.
 */
export async function runBotStepForActiveSeat(
  source: LudoDevelopmentSource,
  expectedVersion?: number,
  strategyId = "tactical",
): Promise<boolean> {
  if (!bundle.decideBot) return false;
  const snapshot = source.inspect();
  if (expectedVersion !== undefined && snapshot.version !== expectedVersion) {
    return false;
  }
  const phase = snapshot.frame.flow.currentPhase;
  if (phase === "gameOver" || phase === "setup") return false;
  const activeId = snapshot.frame.flow.activePlayers[0];
  if (!activeId || activeId === snapshot.me) return false;

  const playerIds = snapshot.players.map((player) => player.playerId);
  const seatIndex = playerIds.indexOf(activeId);
  if (seatIndex < 0) return false;

  const sessionId = "local-bot-projection";
  const checkpoint = source.checkpoint();
  const projection = bundle.project({
    state: checkpoint.state,
    playerIds: [activeId],
    referenceBasis: {
      sessionId,
      version: snapshot.version,
    },
  });
  const provisional = materializePluginGameplayFrame({
    players: playerIds,
    currentPhase: checkpoint.state.domain.flow.currentPhase,
    activePlayers: projection.schedulerFlow?.activePlayerIds ?? [],
    dynamicProjection: projection,
    perspectivePlayerId: activeId,
    sessionId,
    version: snapshot.version,
    actionSetVersion: "pending",
  });
  const frame = {
    ...provisional,
    basis: {
      ...provisional.basis,
      actionSetVersion: computePluginActionSetVersion({
        version: snapshot.version,
        availableInteractions: provisional.availableInteractions,
      }),
    },
  };

  const decision = bundle.decideBot({ strategyId, frame });
  if (!decision) return false;

  if (
    decision.interactionId === "roll" ||
    decision.interactionId === "rolling.roll"
  ) {
    const result = await source.apply({
      actor: { seat: seatIndex },
      interactionId: "roll",
      params: {},
    });
    return result.accepted;
  }

  if (
    (decision.interactionId === "moveToken" ||
      decision.interactionId === "moving.moveToken") &&
    typeof decision.params === "object" &&
    decision.params !== null &&
    "tokenId" in decision.params
  ) {
    const parsedTokenId = ids.pieceId.safeParse(decision.params.tokenId);
    if (!parsedTokenId.success) return false;
    const result = await source.apply({
      actor: { seat: seatIndex },
      interactionId: "moveToken",
      params: { tokenId: parsedTokenId.data },
    });
    return result.accepted;
  }

  return false;
}
