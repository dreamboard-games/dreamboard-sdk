import { computePluginActionSetVersion } from "../../shared/protocol/digest.js";
import { materializePluginGameplayFrame } from "../../shared/protocol/projection.js";
import {
  RuntimeJsonSchema,
  type RuntimeJson,
} from "../../shared/runtime-json.js";
import {
  DevScenarioCatalogSchema,
  DevScenarioSetupResultSchema,
} from "../../shared/runtime-schema.js";
import type * as Wire from "../../shared/runtime-types.js";
import type { ReducerBundleContract } from "../../shared/worker-contract.js";
import { tutorialRoster } from "../manifest/tutorial-initialization.js";
import type {
  AnyReducerGameDefinition,
  FlowState,
  GameStateOf,
  OptionsOfContract,
  PhaseNamesOfDefinition,
  PlayerIdOfState,
  ReducerGameContractLike,
} from "../model.js";

export const registeredDevScenarios: unique symbol = Symbol(
  "registeredDevScenarios",
);

export interface DevScenarioAction {
  /** 1-based seat index of the acting player. */
  readonly seat: number;
  readonly interactionId: string;
  readonly params?: Readonly<Record<string, RuntimeJson>>;
}

export type DevScenarioDomainState<Game> = GameStateOf<Game>;

export type DevScenarioStatePatch<Game> = {
  readonly publicState?: Partial<
    DevScenarioDomainState<Game> extends { publicState: infer Pub }
      ? Pub
      : Record<string, unknown>
  >;
  readonly privateState?: DevScenarioDomainState<Game> extends {
    privateState: Partial<Record<string, infer Entry>>;
  }
    ? Record<string, Partial<Entry>>
    : Record<string, Record<string, unknown>>;
  readonly hiddenState?: Partial<
    DevScenarioDomainState<Game> extends { hiddenState: infer HS }
      ? HS
      : Record<string, unknown>
  >;
  readonly flow?: Partial<
    FlowState<PhaseNamesOfDefinition<Game>, PlayerIdOfState<GameStateOf<Game>>>
  >;
  readonly phase?: Record<string, unknown>;
};

export interface DevScenarioDefinition<Game> {
  readonly id: string;
  readonly title: string;
  readonly description?: string;
  readonly players: number;
  readonly seed?: number;
  /** 1-based seat index to focus after setup (defaults to 1). */
  readonly seat?: number;
  readonly options?: Game extends AnyReducerGameDefinition<infer Contract>
    ? OptionsOfContract<Contract>
    : Record<string, RuntimeJson>;
  /** Optional scripted setup actions replayed after initialize. */
  readonly actions?: readonly DevScenarioAction[];
  /**
   * Optional state patch applied after initialize + actions.
   * Accepts a partial domain patch or a mutator function receiving a cloned domain state.
   */
  readonly patchState?:
    | DevScenarioStatePatch<Game>
    | ((
        domain: DevScenarioDomainState<Game>,
        ctx: { readonly playerIds: readonly string[] },
      ) => void | DevScenarioStatePatch<Game>);
  /** Optional queued RNG outcomes popped FIFO before falling back to PRNG. */
  readonly rngQueue?: readonly number[];
}

export type DefinedDevScenarios<Game> = {
  readonly [registeredDevScenarios]: readonly DevScenarioDefinition<Game>[];
};

/** Register typed developer playtest scenarios against a game definition. */
export function defineDevScenarios<
  Contract extends ReducerGameContractLike,
  const Game extends AnyReducerGameDefinition<Contract>,
>(
  game: Game & { readonly contract: Contract },
  scenarios: readonly DevScenarioDefinition<Game>[],
): DefinedDevScenarios<Game> {
  const seen = new Set<string>();
  for (const scenario of scenarios) {
    if (!scenario.id.trim()) {
      throw new Error("Dev scenario id must be non-empty.");
    }
    if (seen.has(scenario.id)) {
      throw new Error(`Duplicate dev scenario id '${scenario.id}'.`);
    }
    seen.add(scenario.id);
    if (!Number.isInteger(scenario.players) || scenario.players < 1) {
      throw new Error(
        `Dev scenario '${scenario.id}' players (${scenario.players}) must be a positive integer.`,
      );
    }
    tutorialRoster(game.contract.manifest.normalSetup, scenario.players);
    const seat = scenario.seat ?? 1;
    if (!Number.isInteger(seat) || seat < 1 || seat > scenario.players) {
      throw new Error(
        `Dev scenario '${scenario.id}' seat (${seat}) must be within [1, ${scenario.players}].`,
      );
    }
    if (scenario.rngQueue) {
      for (const value of scenario.rngQueue) {
        if (!Number.isSafeInteger(value)) {
          throw new Error(
            `Dev scenario '${scenario.id}' rngQueue entries must be safe integers.`,
          );
        }
      }
    }
  }
  return {
    [registeredDevScenarios]: [...scenarios],
  };
}

function applyDomainPatch(
  domain: Record<string, unknown>,
  patch: Record<string, unknown>,
): void {
  if (patch.publicState && typeof patch.publicState === "object") {
    domain.publicState = {
      ...(domain.publicState as Record<string, unknown>),
      ...(patch.publicState as Record<string, unknown>),
    };
  }
  if (patch.privateState && typeof patch.privateState === "object") {
    const current = (domain.privateState as Record<string, unknown>) ?? {};
    const next: Record<string, unknown> = { ...current };
    for (const [playerId, value] of Object.entries(
      patch.privateState as Record<string, unknown>,
    )) {
      if (value && typeof value === "object" && !Array.isArray(value)) {
        next[playerId] = {
          ...(current[playerId] ?? {}),
          ...(value as Record<string, unknown>),
        };
      } else {
        next[playerId] = value;
      }
    }
    domain.privateState = next;
  }
  if (patch.hiddenState && typeof patch.hiddenState === "object") {
    domain.hiddenState = {
      ...(domain.hiddenState as Record<string, unknown>),
      ...(patch.hiddenState as Record<string, unknown>),
    };
  }
  if (patch.flow && typeof patch.flow === "object") {
    domain.flow = {
      ...(domain.flow as Record<string, unknown>),
      ...(patch.flow as Record<string, unknown>),
    };
  }
  if (patch.phase && typeof patch.phase === "object") {
    domain.phase = {
      ...(domain.phase as Record<string, unknown>),
      ...(patch.phase as Record<string, unknown>),
    };
  }
}

export function createDevScenariosCapability<
  Contract extends ReducerGameContractLike,
  Game,
>(
  definition: { readonly contract: Contract },
  registration: DefinedDevScenarios<Game> | undefined,
  ops: {
    initialize: ReducerBundleContract["initialize"];
    dispatch: ReducerBundleContract["dispatch"];
    project: ReducerBundleContract["project"];
    validateState: (
      state: Wire.ReducerSessionState,
    ) => Wire.ReducerSessionState;
  },
): Pick<ReducerBundleContract, "devScenarios" | "setupDevScenario"> {
  if (!registration) return {};
  const scenarios = registration[registeredDevScenarios];
  if (!scenarios) {
    throw new TypeError(
      "Register dev scenarios with defineDevScenarios(game, scenarios).",
    );
  }
  if (!scenarios.length) return {};

  const devScenarios = DevScenarioCatalogSchema.parse(
    scenarios.map(({ id, title, description, players, seed, seat }) => ({
      id,
      title,
      ...(description !== undefined ? { description } : {}),
      players,
      seed: seed ?? 1,
      seat: seat ?? 1,
    })),
  );
  const byId = new Map(scenarios.map((scenario) => [scenario.id, scenario]));

  return {
    devScenarios,
    async setupDevScenario({ scenarioId }) {
      const scenario = byId.get(scenarioId);
      if (!scenario) {
        throw new Error(`Unknown dev scenario '${scenarioId}'.`);
      }
      const seed = scenario.seed ?? 1;
      const seat = scenario.seat ?? 1;
      const playerIds = tutorialRoster(
        definition.contract.manifest.normalSetup,
        scenario.players,
      );
      const table = RuntimeJsonSchema.parse(
        definition.contract.manifest.normalSetup.createInitialTable({
          playerIds,
        }),
      );
      const initResult = await ops.initialize({
        table,
        playerIds,
        rngSeed: seed,
        ...(scenario.options !== undefined
          ? { options: scenario.options }
          : {}),
      });

      let state = structuredClone(initResult.state);
      let terminal = initResult.terminal;
      const sessionId = `dev-scenario:${scenario.id}`;
      let version = 1;

      if (scenario.actions && scenario.actions.length > 0) {
        for (let index = 0; index < scenario.actions.length; index++) {
          const action = scenario.actions[index];
          const actorId = playerIds[action.seat - 1];
          if (!actorId) {
            throw new Error(
              `Dev scenario '${scenario.id}' action #${index + 1} references unknown seat ${action.seat}.`,
            );
          }
          const basis = { sessionId, version };
          const projection = ops.project({
            state,
            playerIds: [actorId],
            referenceBasis: basis,
          });
          const frame = materializePluginGameplayFrame({
            players: playerIds,
            currentPhase: state.domain.flow.currentPhase,
            activePlayers: state.domain.flow.activePlayers,
            dynamicProjection: projection,
            perspectivePlayerId: actorId,
            version,
            sessionId,
            actionSetVersion: "pending",
          });
          const actionSetVersion = computePluginActionSetVersion({
            version,
            availableInteractions: frame.availableInteractions,
          });
          const dispatched = await ops.dispatch({
            state,
            referenceBasis: basis,
            input: {
              kind: "interaction",
              basis: {
                sessionId,
                version,
                perspectivePlayerId: actorId,
                actionSetVersion,
              },
              playerId: actorId,
              interactionId: action.interactionId,
              params: (action.params ?? {}) as RuntimeJson,
            },
          });
          if (dispatched.kind === "reject") {
            throw new Error(
              `Dev scenario '${scenario.id}' action #${index + 1} (${action.interactionId}) was rejected: ${dispatched.errorCode}${dispatched.message ? ` — ${dispatched.message}` : ""}`,
            );
          }
          state = structuredClone(dispatched.state);
          terminal = dispatched.terminal;
          version += 1;
        }
      }

      if (scenario.patchState) {
        const domain = structuredClone(state.domain) as Record<string, unknown>;
        if (typeof scenario.patchState === "function") {
          const returned = scenario.patchState(
            domain as DevScenarioDomainState<Game>,
            { playerIds },
          );
          if (returned && typeof returned === "object") {
            applyDomainPatch(domain, returned);
          }
        } else {
          applyDomainPatch(domain, scenario.patchState);
        }
        state = {
          ...state,
          domain: domain as Wire.ReducerDomainState,
        };
      }

      if (scenario.rngQueue && scenario.rngQueue.length > 0) {
        state = {
          ...state,
          runtime: {
            ...state.runtime,
            rng: {
              ...state.runtime.rng,
              queue: [...scenario.rngQueue],
            },
          },
        };
      }

      const validatedState = ops.validateState(state);
      return DevScenarioSetupResultSchema.parse({
        state: validatedState,
        ...(terminal ? { terminal } : {}),
        playerIds,
        seat,
        seed,
      });
    },
  };
}
