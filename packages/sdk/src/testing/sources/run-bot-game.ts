import type { ReducerBundleContract } from "../../shared/worker-contract.js";
import type {
  AnyReducerGameDefinition,
  ReducerGameContractLike,
} from "../../reducer/model.js";
import type { OptionsOfContract } from "../../reducer/model/extract.js";
import type { BotDecision, GameOutcome } from "../../shared/runtime-types.js";
import { localSource } from "./local-source.js";
import type { LocalCheckpoint } from "./types.js";

export type BotSeatStrategies =
  string | readonly string[] | Readonly<Record<string, string>>;

export interface BotGameStep {
  readonly step: number;
  readonly playerId: string;
  readonly strategyId: string;
  readonly decision: NonNullable<BotDecision>;
}

export interface RunBotGameResult {
  readonly completed: boolean;
  readonly steps: number;
  readonly terminal: GameOutcome | null;
  readonly stalled: boolean;
  readonly looped: boolean;
  readonly checkpoint: LocalCheckpoint;
  readonly error?: Error;
}

function isStrategyList(
  strategies: BotSeatStrategies,
): strategies is readonly string[] {
  return Array.isArray(strategies);
}

function strategyForSeat(
  strategies: BotSeatStrategies,
  playerIds: readonly string[],
  playerId: string,
  index: number,
): string {
  if (typeof strategies === "string") return strategies;
  if (isStrategyList(strategies)) {
    const id = strategies[index];
    if (!id) {
      throw new Error(
        `Missing bot strategy for seat index ${index} (${playerId}).`,
      );
    }
    return id;
  }
  const id = strategies[playerId];
  if (!id) {
    throw new Error(`Missing bot strategy for player '${playerId}'.`);
  }
  return id;
}

/**
 * Play a full or bounded local match driven by registered bot strategies.
 * Detects stalls (no bot can act) and state cycles (revisiting an identical
 * authoritative game state) before exhausting `maxSteps`.
 */
export async function runBotGame<
  Contract extends ReducerGameContractLike,
  const Game extends AnyReducerGameDefinition<Contract>,
>(
  game: Game & { readonly contract: Contract },
  options: {
    bundle: ReducerBundleContract;
    strategies: BotSeatStrategies;
    seed: number;
    players?: number;
    maxSteps?: number;
    detectCycles?: boolean;
    options?: OptionsOfContract<Game["contract"]>;
    onStep?: (step: BotGameStep) => void;
  },
): Promise<RunBotGameResult> {
  const maxSteps = options.maxSteps ?? 1000;
  if (!Number.isSafeInteger(maxSteps) || maxSteps < 0) {
    throw new Error("runBotGame maxSteps must be a nonnegative integer.");
  }
  const detectCycles = options.detectCycles ?? true;
  const players =
    options.players ?? game.contract.manifest.normalSetup.minPlayers;
  const source = await localSource(game, {
    bundle: options.bundle,
    players,
    seed: options.seed,
    options: options.options,
  });
  let steps = 0;
  const seenStates = new Set<string>();
  try {
    if (detectCycles) {
      seenStates.add(JSON.stringify(source.checkpoint().state.domain));
    }
    const roster = source.inspect().players.map((p) => p.playerId);
    while (steps < maxSteps && !source.checkpoint().terminal) {
      let acted = false;
      for (let index = 0; index < roster.length; index += 1) {
        const playerId = roster[index];
        source.switchSeat(playerId);
        const frame = source.inspect().frame;
        if (
          !frame.availableInteractions.some(
            (interaction) => interaction.availability.status === "available",
          )
        ) {
          continue;
        }
        const strategyId = strategyForSeat(
          options.strategies,
          roster,
          playerId,
          index,
        );
        const outcome = await source.playBotTurn(strategyId);
        if (!outcome) continue;
        if (!outcome.result.accepted) {
          const message =
            "message" in outcome.result && outcome.result.message
              ? `${outcome.result.errorCode}: ${outcome.result.message}`
              : outcome.result.errorCode;
          throw new Error(
            `Bot '${strategyId}' for '${playerId}' submitted a rejected move (${outcome.decision.interactionId}): ${message}`,
          );
        }
        steps += 1;
        options.onStep?.({
          step: steps,
          playerId,
          strategyId,
          decision: outcome.decision,
        });
        acted = true;
        if (source.checkpoint().terminal) break;
        if (detectCycles) {
          const fingerprint = JSON.stringify(source.checkpoint().state.domain);
          if (seenStates.has(fingerprint)) {
            const checkpoint = source.checkpoint();
            return {
              completed: false,
              steps,
              terminal: checkpoint.terminal,
              stalled: false,
              looped: true,
              checkpoint,
            };
          }
          seenStates.add(fingerprint);
        }
        break;
      }
      if (!acted) {
        const checkpoint = source.checkpoint();
        return {
          completed: false,
          steps,
          terminal: checkpoint.terminal,
          stalled: true,
          looped: false,
          checkpoint,
        };
      }
    }
    const checkpoint = source.checkpoint();
    return {
      completed: checkpoint.terminal !== null,
      steps,
      terminal: checkpoint.terminal,
      stalled: false,
      looped: false,
      checkpoint,
    };
  } catch (error) {
    const checkpoint = source.checkpoint();
    return {
      completed: false,
      steps,
      terminal: checkpoint.terminal,
      stalled: false,
      looped: false,
      checkpoint,
      error: error instanceof Error ? error : new Error(String(error)),
    };
  } finally {
    source.dispose();
  }
}
