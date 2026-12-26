import {
  computePluginActionSetVersion,
  materializePluginGameplayFrame,
} from "@dreamboard-games/sdk";
import {
  localSource,
  scenarioSource,
  type LocalSource,
} from "@dreamboard-games/sdk/testing";
import game from "../app/game";
import bundle from "../app/index";
import clash from "../test/scenarios/clash";

type SeatId = "player-1" | "player-2";

function resolveSeat(raw: string | null): SeatId {
  if (!raw || raw === "player-1") return "player-1";
  if (raw === "player-2") return "player-2";
  throw new Error(`Unknown seat '${raw}'. Expected 'player-1' or 'player-2'.`);
}

function resolveCheckpoint(raw: string | null): string | undefined {
  if (!raw) return undefined;
  return raw === "midRound" ? "mid-round" : raw;
}

function resolveSeed(raw: string | null, override?: number): number {
  if (override !== undefined) return override;
  if (!raw) return 1;
  const parsed = Number.parseInt(raw, 10);
  if (!Number.isSafeInteger(parsed)) {
    throw new Error(`Invalid seed '${raw}'. Expected an integer.`);
  }
  return parsed;
}

export function createDevelopmentSource(
  query: URLSearchParams,
  options?: { seed?: number },
): Promise<LocalSource<typeof game>> {
  const scenario = query.get("scenario");
  const as = resolveSeat(query.get("as"));
  const at = resolveCheckpoint(query.get("at"));
  const seed = resolveSeed(query.get("seed"), options?.seed);

  if (scenario && scenario !== "clash") {
    throw new Error(`Unknown scenario '${scenario}'.`);
  }

  return scenario
    ? scenarioSource(game, clash, {
        bundle,
        as,
        ...(at ? { at } : {}),
      })
    : localSource(game, { bundle, players: 2, seed, as });
}

export async function runBotStepForActiveSeat(
  source: LocalSource<typeof game>,
  expectedVersion: number,
  strategyId = "high-card",
): Promise<boolean> {
  const snapshot = source.inspect();
  if (snapshot.version !== expectedVersion) return false;

  const checkpoint = source.checkpoint();
  if (checkpoint.terminal) return false;

  const activeSeat = checkpoint.state.domain.flow.activePlayers[0];
  if (!activeSeat || activeSeat === snapshot.me) return false;

  const playerIds = snapshot.players.map((player) => player.playerId);
  const seatIndex = playerIds.indexOf(activeSeat);
  if (seatIndex < 0) return false;

  const sessionId = "local-dev-bot";
  const projection = bundle.project({
    state: checkpoint.state,
    playerIds: [activeSeat],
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
    perspectivePlayerId: activeSeat,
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

  if (!bundle.decideBot) return false;
  const decision = bundle.decideBot({ strategyId, frame });
  if (!decision) return false;

  if (source.inspect().version !== expectedVersion) return false;

  const result = await source.apply({
    actor: { seat: seatIndex },
    interactionId: decision.interactionId,
    params: decision.params,
  } as Parameters<LocalSource<typeof game>["apply"]>[0]);
  return result.accepted;
}
