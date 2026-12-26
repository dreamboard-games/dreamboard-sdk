import type { ReducerBundleContract } from "../../shared/worker-contract.js";
import type {
  AnyReducerGameDefinition,
  ReducerGameContractLike,
} from "../../reducer/model.js";
import { resolvePlayerRoster } from "../player-roster.js";
import { createStore } from "@tanstack/store";
import * as z from "zod";
import { createSourceLifecycle } from "../../headless/sources/lifecycle.js";
import { immutableCopy } from "../../shared/immutable.js";
import type {
  PresentationStatus,
  SourceState,
  SubmitResult,
} from "../../headless/sources/types.js";
import {
  ReducerSessionStateSchema,
  GameOutcomeSchema,
} from "../../shared/runtime-schema.js";
import type {
  GameInput,
  ReducerSessionState,
} from "../../shared/runtime-types.js";
import {
  RuntimeJsonSchema,
  type RuntimeJson,
} from "../../shared/runtime-json.js";
import { materializePluginGameplayFrame } from "../../shared/protocol/projection.js";
import { computePluginActionSetVersion } from "../../shared/protocol/digest.js";
import { createReducerTestingRuntime } from "../reducer-runtime.js";
import type { OptionsOfContract } from "../../reducer/model/extract.js";
import type { ScenarioCommandOf } from "../definitions.js";
import {
  projectScenarioCommandParams,
  resolveScenarioCommandParams,
  resolveScenarioSeatRef,
} from "../scenario-player-refs.js";
import type { LocalCheckpoint, LocalSource } from "./types.js";

const checkpointSchema = z
  .object({
    state: ReducerSessionStateSchema,
    terminal: GameOutcomeSchema.nullable(),
  })
  .strict();
type Runtime = ReturnType<typeof createReducerTestingRuntime>;
export async function localSource<
  Contract extends ReducerGameContractLike,
  const Game extends AnyReducerGameDefinition<Contract>,
>(
  game: Game & { readonly contract: Contract },
  options: {
    bundle?: ReducerBundleContract;
    players: number;
    seed: number;
    as?: string;
    options?: OptionsOfContract<Game["contract"]>;
    rngQueue?: readonly number[];
  },
): Promise<LocalSource<Game>> {
  const setup = game.contract.manifest.normalSetup;
  const playerIds = resolvePlayerRoster(game, options.players);
  const runtime = createReducerTestingRuntime(game, {}, options.bundle);
  const initial = await runtime.initialize({
    table: RuntimeJsonSchema.parse(setup.createInitialTable({ playerIds })),
    playerIds,
    rngSeed: options.seed,
    options: options.options,
  });
  const initialState =
    options.rngQueue && options.rngQueue.length > 0
      ? {
          ...initial.state,
          runtime: {
            ...initial.state.runtime,
            rng: {
              ...initial.state.runtime.rng,
              queue: [...options.rngQueue],
            },
          },
        }
      : initial.state;
  return createLocalProvider(
    game,
    runtime,
    playerIds,
    { state: initialState, terminal: initial.terminal ?? null },
    options.as ?? playerIds[0],
  );
}

/** Scenario materialization enters here without initializing/replaying on restore. */
export function createLocalProvider<
  Contract extends ReducerGameContractLike,
  Game extends AnyReducerGameDefinition<Contract>,
>(
  game: Game & { readonly contract: Contract },
  runtime: Runtime,
  playerIds: readonly string[],
  initial: LocalCheckpoint,
  selectedPlayerId: string,
): LocalSource<Game> {
  let checkpoint = immutableCopy(checkpointSchema.parse(initial));
  let revision = 1;
  let committedCause: { playerId: string; clientActionId: string } | undefined;
  let playerId = selectedPlayerId;
  let epoch = 0;
  let disposed = false;
  let inFlight = false;
  let disconnect = () => {};
  const session = {
    sessionId: crypto.randomUUID(),
    players: playerIds.map((id) => ({ playerId: id, displayName: id })),
  };
  const store = createStore<SourceState>({
    snapshot: null,
    connection: "connecting",
    request: null,
    failure: null,
  });
  let lifecycle: ReturnType<typeof createSourceLifecycle>;
  // A mounted usePresentation reports here; bot turns wait for it to finish.
  let presented: PresentationStatus | null = null;
  let settledWaiters: (() => void)[] = [];
  function isPresentationSettled() {
    const version = store.get().snapshot?.version;
    return (
      !presented ||
      version === undefined ||
      (!presented.busy && presented.version >= version)
    );
  }
  function presentationSettled() {
    if (isPresentationSettled()) return Promise.resolve();
    return new Promise<void>((resolve) => settledWaiters.push(resolve));
  }
  function releasePresentationWaiters() {
    for (const resolve of settledWaiters) resolve();
    settledWaiters = [];
  }
  function assertOpen() {
    if (disposed) throw new Error("Local source disposed.");
  }
  function assertIdle() {
    assertOpen();
    if (inFlight || store.get().request)
      throw new Error("A gameplay interaction is already pending.");
  }
  function makeFrame(
    state: ReducerSessionState = checkpoint.state,
    perspective = playerId,
  ) {
    const projection = runtime.project({
      state,
      playerIds: [perspective],
      referenceBasis: { sessionId: session.sessionId, version: revision },
    });
    const provisional = materializePluginGameplayFrame({
      players: (state.domain.table as { playerOrder: string[] }).playerOrder,
      causedBy:
        committedCause?.playerId === perspective
          ? committedCause.clientActionId
          : undefined,
      currentPhase: state.domain.flow.currentPhase,
      activePlayers: projection.schedulerFlow?.activePlayerIds ?? [],
      dynamicProjection: projection,
      perspectivePlayerId: perspective,
      sessionId: session.sessionId,
      version: revision,
      actionSetVersion: "pending",
    });
    return {
      ...provisional,
      basis: {
        ...provisional.basis,
        actionSetVersion: computePluginActionSetVersion({
          version: revision,
          availableInteractions: provisional.availableInteractions,
        }),
      },
    };
  }
  function publish(acknowledgedClientActionId?: string) {
    lifecycle.frame(makeFrame(), acknowledgedClientActionId);
  }
  async function execute(
    input: GameInput,
    authored = false,
    causedBy?: string,
  ): Promise<
    | Exclude<SubmitResult, { accepted: true }>
    | { accepted: true; version: number }
  > {
    assertOpen();
    if (inFlight) throw new Error("A gameplay interaction is already pending.");
    if (checkpoint.terminal)
      return { accepted: false, errorCode: "game-ended" };
    inFlight = true;
    const generation = epoch;
    try {
      const result = await (
        authored ? runtime.dispatch : runtime.dispatchClient
      )({
        state: checkpoint.state,
        input,
        referenceBasis: { sessionId: session.sessionId, version: revision },
      });
      if (disposed || generation !== epoch)
        throw new Error("Local source lifetime changed.");
      if (result.kind === "reject")
        return {
          accepted: false,
          errorCode: result.errorCode,
          ...(result.message === undefined ? {} : { message: result.message }),
        };
      checkpoint = immutableCopy({
        state: result.state,
        terminal: result.terminal ?? null,
      });
      revision++;
      committedCause =
        causedBy === undefined
          ? undefined
          : { playerId: input.playerId, clientActionId: causedBy };
      const version = revision;
      publish(causedBy);
      return { accepted: true, version };
    } finally {
      if (generation === epoch) inFlight = false;
    }
  }
  function replaceLifetime() {
    if (!playerIds.includes(playerId))
      throw new Error("Unknown local source seat.");
    epoch++;
    releasePresentationWaiters();
    inFlight = false;
    disconnect();
    lifecycle?.source.dispose();
    const generation = epoch;
    // One immutable lifecycle command may be retried while execution is pending.
    let submitted:
      { id: string; result: ReturnType<typeof execute> } | undefined;
    lifecycle = createSourceLifecycle({
      context: { sessionId: session.sessionId, playerId },
      send(command) {
        const current = lifecycle;
        const retry = submitted?.id === command.clientActionId;
        const result = retry
          ? submitted!.result
          : execute(
              command.type === "interaction.cancel"
                ? {
                    kind: "interaction.cancel",
                    basis: command.basis,
                    playerId,
                    interactionId: command.interactionId,
                  }
                : {
                    kind: "interaction",
                    basis: command.basis,
                    playerId,
                    interactionId: command.interactionId,
                    params: command.params,
                  },
              false,
              command.clientActionId,
            );
        submitted = { id: command.clientActionId, result };
        void result
          .then((result) => {
            if (generation === epoch && result.accepted && retry)
              publish(command.clientActionId);
            if (generation === epoch && !result.accepted)
              current.result({
                ...result,
                type: "interaction.result",
                clientActionId: command.clientActionId,
              });
          })
          .catch((error) => {
            if (generation === epoch)
              current.fail(
                error instanceof Error ? error : new Error(String(error)),
              );
          });
      },
      recover: () => publish(),
      close() {},
    });
    lifecycle.session(session);
    publish();
    store.setState(() => lifecycle.source.store.get());
    const subscription = lifecycle.source.store.subscribe(() =>
      store.setState(() => lifecycle.source.store.get()),
    );
    disconnect = () => subscription.unsubscribe();
  }
  replaceLifetime();
  return {
    store: {
      get: () => store.get(),
      subscribe: (listener) => store.subscribe(listener),
    },
    async submit(interactionId, params) {
      assertIdle();
      return lifecycle.source.submit(interactionId, params);
    },
    reportPresentation(status) {
      presented = status;
      if (isPresentationSettled()) releasePresentationWaiters();
    },
    async playBotTurn(strategyId, options) {
      assertOpen();
      const actor = options?.playerId ?? playerId;
      if (!playerIds.includes(actor))
        throw new Error(`Unknown local source seat '${actor}'.`);
      const generation = epoch;
      const version = revision;
      await presentationSettled();
      // A seat switch, restore or intervening move invalidates the queued turn.
      if (generation !== epoch || version !== revision) return null;
      assertIdle();
      if (!runtime.decideBot)
        throw new Error(
          "The local source requires a bundle with bot strategies.",
        );
      const actorFrame = makeFrame(checkpoint.state, actor);
      const decision = runtime.decideBot({ strategyId, frame: actorFrame });
      if (!decision) return null;
      if (actor === playerId) {
        const result = await lifecycle.source.submit(
          decision.interactionId,
          decision.params,
        );
        return { decision, result };
      }
      const executed = await execute(
        {
          kind: "interaction",
          basis: actorFrame.basis,
          playerId: actor,
          interactionId: decision.interactionId,
          params: decision.params,
        },
        false,
      );
      const result: SubmitResult = executed.accepted
        ? { accepted: true }
        : executed;
      return { decision, result };
    },
    async cancel(interactionId) {
      assertIdle();
      return lifecycle.source.cancel(interactionId);
    },
    async apply(command: ScenarioCommandOf<Game>) {
      assertIdle();
      const actor = resolveScenarioSeatRef({
        ref: command.actor,
        playerIds,
        path: "command.actor",
      });
      const currentSchema = runtime.currentAuthorParamSchema({
        referenceBasis: { sessionId: session.sessionId, version: revision },
        state: checkpoint.state,
        playerId: actor,
        interactionId: command.interactionId,
      }) as z.ZodTypeAny | null;
      const params = resolveScenarioCommandParams({
        game,
        currentSchema,
        phase: checkpoint.state.domain.flow.currentPhase,
        interactionId: command.interactionId,
        params: command.params,
        playerIds,
        path: "command",
      });
      const result = await execute(
        {
          kind: "interaction",
          basis: makeFrame(checkpoint.state, actor).basis,
          playerId: actor,
          interactionId: command.interactionId,
          params: params as RuntimeJson,
        },
        true,
      );
      return result.accepted ? { accepted: true } : result;
    },
    switchSeat(next) {
      assertOpen();
      if (!playerIds.includes(next))
        throw new Error("Unknown local source seat.");
      if (next === playerId) return;
      playerId = next;
      replaceLifetime();
    },
    checkpoint() {
      assertOpen();
      return structuredClone(checkpoint);
    },
    restore(value) {
      assertOpen();
      const next = checkpointSchema.parse(value);
      runtime.project({
        state: next.state,
        playerIds: [...playerIds],
        referenceBasis: { sessionId: session.sessionId, version: revision + 1 },
      });
      // Production projection validates the game-specific table before this read.
      const restoredRoster = (
        next.state.domain.table as { playerOrder: string[] }
      ).playerOrder;
      if (
        restoredRoster.length !== playerIds.length ||
        restoredRoster.some((id, index) => id !== playerIds[index])
      )
        throw new Error("Checkpoint roster does not match the local session.");
      checkpoint = immutableCopy(next);
      committedCause = undefined;
      revision++;
      replaceLifetime();
    },
    setRngQueue(queue) {
      assertOpen();
      const validated = z.array(z.number().int()).parse([...queue]);
      const nextRng = {
        ...checkpoint.state.runtime.rng,
        ...(validated.length > 0 ? { queue: validated } : {}),
      };
      if (validated.length === 0) delete nextRng.queue;
      checkpoint = immutableCopy({
        ...checkpoint,
        state: {
          ...checkpoint.state,
          runtime: {
            ...checkpoint.state.runtime,
            rng: nextRng,
          },
        },
      });
    },
    inspect() {
      assertOpen();
      return store.get().snapshot!;
    },
    async explore({ maxEvaluations }) {
      assertOpen();
      if (!Number.isSafeInteger(maxEvaluations) || maxEvaluations < 1)
        throw new Error("Enumeration budget must be a positive integer.");
      if (checkpoint.terminal) return [];
      const commands: ScenarioCommandOf<Game>[] = [];
      let remaining = maxEvaluations;
      const capturedState = checkpoint.state;
      const capturedEpoch = epoch;
      const capturedRevision = revision;
      for (const descriptor of store.get().snapshot!.frame
        .availableInteractions) {
        if (remaining <= 0) break;
        const result = runtime.enumerateInteractionParams({
          referenceBasis: { sessionId: session.sessionId, version: revision },
          state: checkpoint.state,
          playerId,
          interactionId: descriptor.interactionId,
          maxEvaluations: remaining,
        });
        if (!result.found || !result.visible || !result.enumeration) continue;
        remaining -= result.enumeration.evaluated;
        for (const params of result.enumeration.assignments) {
          const probe = await runtime.dispatch({
            state: structuredClone(capturedState),
            referenceBasis: {
              sessionId: session.sessionId,
              version: capturedRevision,
            },
            input: {
              kind: "interaction",
              basis: makeFrame(capturedState).basis,
              playerId,
              interactionId: descriptor.interactionId,
              params: params as RuntimeJson,
            },
          });
          if (
            disposed ||
            capturedEpoch !== epoch ||
            capturedRevision !== revision
          )
            throw new Error("Source changed during exploration.");
          if (probe.kind === "reject") continue;
          const projected = projectScenarioCommandParams({
            game,
            currentSchema: runtime.currentAuthorParamSchema({
              referenceBasis: {
                sessionId: session.sessionId,
                version: revision,
              },
              state: checkpoint.state,
              playerId,
              interactionId: descriptor.interactionId,
            }) as z.ZodTypeAny | null,
            phase: checkpoint.state.domain.flow.currentPhase,
            interactionId: descriptor.interactionId,
            params,
            playerIds,
            path: "explore",
          });
          commands.push({
            actor: { seat: playerIds.indexOf(playerId) },
            interactionId: descriptor.interactionId,
            params: projected,
          } as ScenarioCommandOf<Game>);
        }
      }
      return commands;
    },
    dispose() {
      if (disposed) return;
      disposed = true;
      epoch++;
      releasePresentationWaiters();
      lifecycle.source.dispose();
      disconnect();
    },
  };
}
