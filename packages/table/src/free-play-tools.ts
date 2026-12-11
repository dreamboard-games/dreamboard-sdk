import {
  freePlayActionLabels,
  freePlayErrors,
  freePlayPlayer,
} from "./free-play-messages";
import {
  many,
  type ContractWithPhases,
  type PhaseAuthoring,
  type PositionTarget,
  type ReducerTransaction,
  type ResourceIdOf,
  type PhaseAction,
  type PhaseCardInput,
  type PhasePositionInput,
  type ManyInputCollector,
  type ChoiceInput,
  type z,
} from "@dreamboard-games/sdk/reducer";
import {
  slotList,
  trackedState,
  type FreePlayMove,
  type PhysicalState,
  type FreePlayState,
} from "./free-play-state";

type PhysicalTx = Pick<
  ReducerTransaction<PhysicalState>,
  | "state"
  | "moveComponentToZone"
  | "moveComponentToPosition"
  | "shuffle"
  | "flipCard"
  | "patchHiddenState"
  | "addResources"
  | "spendResources"
  | "deal"
>;

function track(
  tx: PhysicalTx,
  playerId: string,
  move: Omit<FreePlayMove, "number">,
  markers?: FreePlayState["markers"],
) {
  const state = trackedState(tx.state);
  if (!state) return;
  const number =
    1 + Math.max(0, ...Object.values(state.moves).map((entry) => entry.number));
  tx.patchHiddenState({
    freePlay: {
      markers: markers ?? state.markers,
      moves: { ...state.moves, [playerId]: { ...move, number } },
    },
  });
}

type Phase<C extends ContractWithPhases> = PhaseAuthoring<C, z.ZodType<object>>;
type ZoneOf<C extends ContractWithPhases> = Parameters<
  Phase<C>["inputs"]["card"]
>[0]["from"][number];
type CounterOf<C extends ContractWithPhases> = ResourceIdOf<Phase<C>>;
type Where<C extends ContractWithPhases> = Parameters<
  Phase<C>["inputs"]["card"]
>[0]["where"];
type Group<
  C extends ContractWithPhases,
  Z extends readonly string[],
> = ManyInputCollector<PhaseCardInput<C, Z>, { min: 1; distinct: true }>;
type GroupAction<C extends ContractWithPhases, S extends z.ZodType<object>> = <
  const Z extends readonly ZoneOf<C>[],
>(options: {
  zones: Z;
}) => PhaseAction<C, S, { cardIds: Group<C, Z> }>;
type CounterAction<
  C extends ContractWithPhases,
  S extends z.ZodType<object>,
> = (options: {
  counters: readonly CounterOf<C>[];
}) => PhaseAction<
  C,
  S,
  { counterId: ChoiceInput<CounterOf<C>>; playerId: ChoiceInput<string> }
>;
export interface FreePlayTools<
  C extends ContractWithPhases,
  S extends z.ZodType<object>,
> {
  playCard<const From extends ZoneOf<C>>(options: {
    from: From;
    to: ZoneOf<C>;
    where?: Where<C>;
  }): PhaseAction<C, S, { cardId: PhaseCardInput<C, readonly [From]> }>;
  reorder<const Z extends readonly ZoneOf<C>[]>(options: {
    zones: Z;
  }): PhaseAction<
    C,
    S,
    {
      cardId: PhaseCardInput<C, Z>;
      to: PhasePositionInput<C, Z>;
    }
  >;
  place<
    const From extends readonly ZoneOf<C>[],
    const To extends readonly ZoneOf<C>[],
  >(options: {
    from: From;
    to: To;
  }): PhaseAction<
    C,
    S,
    { cardId: PhaseCardInput<C, From>; to: PhasePositionInput<C, To> }
  >;
  shuffle(options: {
    zones: readonly ZoneOf<C>[];
  }): PhaseAction<C, S, { slot: ChoiceInput<string> }>;
  move<const Z extends readonly ZoneOf<C>[]>(options: {
    zones: Z;
    piles?: readonly Z[number][];
  }): PhaseAction<
    C,
    S,
    { cardIds: Group<C, Z>; destination: ChoiceInput<string> }
  >;
  draw(options: {
    zones: readonly ZoneOf<C>[];
  }): PhaseAction<
    C,
    S,
    { source: ChoiceInput<string>; destination: ChoiceInput<string> }
  >;
  refill(options: { zones: readonly ZoneOf<C>[] }): PhaseAction<
    C,
    S,
    {
      source: ChoiceInput<string>;
      destination: ChoiceInput<string>;
      target: ReturnType<Phase<C>["inputs"]["form"]["number"]>;
    }
  >;
  deal(options: { from: readonly ZoneOf<C>[]; to: ZoneOf<C> }): PhaseAction<
    C,
    S,
    {
      source: ChoiceInput<string>;
      cardsPerPlayer: ReturnType<Phase<C>["inputs"]["form"]["number"]>;
    }
  >;
  flip: GroupAction<C, S>;
  exhaust: GroupAction<C, S>;
  addDamage: GroupAction<C, S>;
  removeDamage: GroupAction<C, S>;
  increaseCounter: CounterAction<C, S>;
  decreaseCounter: CounterAction<C, S>;
}

/** Each builder creates one interaction. The authored phase decides its key and whether to register it. */
export function freePlayTools<
  C extends ContractWithPhases,
  S extends z.ZodType<object>,
>(phase: PhaseAuthoring<C, S>): FreePlayTools<C, S> {
  const { manifest } = phase;
  type CardOptions = Parameters<typeof phase.inputs.card>[0];
  type Zone = CardOptions["from"][number];
  type Zones = { zones: readonly Zone[] };
  type Resource = ResourceIdOf<typeof phase>;
  const group = <const Z extends readonly Zone[]>(zones: Z) =>
    many(phase.inputs.card({ from: zones }), { min: 1, distinct: true });
  function actorSlot(zoneId: string, hostId: string, playerId: string) {
    const definition = manifest.zoneDefinitions[zoneId];
    return (
      "scope" in definition &&
      (definition.scope === "shared" || hostId === playerId)
    );
  }
  const slots = (state: PhysicalState, zones: readonly Zone[]) =>
    slotList(state.table, zones, manifest);
  const choice = (zones: readonly Zone[], own: boolean, minimum = 0) =>
    phase.inputs.form.choice({
      choices: ({ state, playerId }) =>
        slots(state, zones)
          .filter(
            (slot) =>
              (!own || actorSlot(slot.zoneId, slot.hostId, playerId)) &&
              slot.count >= minimum,
          )
          .map((slot) => ({ value: slot.id, label: slot.label })),
      defaultValue: ({ choices }) => choices[0]?.value,
    });
  const slot = (state: PhysicalState, zones: readonly Zone[], id: string) =>
    slots(state, zones).find((slot) => slot.id === id)!;
  const own = (state: PhysicalState, zone: Zone, playerId: string) =>
    slots(state, [zone]).find((slot) =>
      actorSlot(slot.zoneId, slot.hostId, playerId),
    );
  const allowed = (state: PhysicalState, cardId: string, zoneId: string) => {
    const sets = manifest.zoneDefinitions[zoneId].allowedCardSetIds;
    return !sets.length || sets.includes(state.table.cards[cardId].cardSetId);
  };
  const markerAction = <const Z extends readonly Zone[]>(
    kind: "exhaust" | "addDamage" | "removeDamage",
    { zones }: { zones: Z },
  ) =>
    phase.interaction({
      presentation: {
        label: freePlayActionLabels.en[kind],
      },
      inputs: { cardIds: group(zones) },
      rules: [
        {
          id: "markers",
          errorCode: "INVALID_PARAMS",
          available: ({ state }) => Boolean(trackedState(state)),
          validate: ({ state, input }) =>
            Boolean(trackedState(state)) &&
            (kind !== "removeDamage" ||
              input.params.cardIds.every(
                (id) => (trackedState(state)?.markers[id]?.damage ?? 0) > 0,
              )),
        },
      ],
      reduce({ tx, input }) {
        const markers = { ...trackedState(tx.state)!.markers };
        const exhausted = !input.params.cardIds.every(
          (id) => markers[id]?.exhausted,
        );
        for (const id of input.params.cardIds) {
          const current = markers[id] ?? { exhausted: false, damage: 0 };
          markers[id] =
            kind === "exhaust"
              ? { ...current, exhausted }
              : {
                  ...current,
                  damage: current.damage + (kind === "addDamage" ? 1 : -1),
                };
        }
        track(tx, input.playerId, { kind }, markers);
      },
    });
  function counterAction(
    kind: "increaseCounter" | "decreaseCounter",
    { counters }: { counters: readonly Resource[] },
  ) {
    const counterId: ChoiceInput<Resource> = phase.inputs.form.choice({
      choices: counters.map((id) => ({
        value: id,
        label: manifest.literals.resourcePresentationById?.[id]?.label ?? id,
      })),
      defaultValue: ({ choices }) => choices[0]?.value,
    });
    const playerId: ChoiceInput<string> = phase.inputs.form.choice({
      choices: ({ state }) =>
        state.table.playerOrder.map((value, index) => ({
          value,
          label: freePlayPlayer.en(index),
        })),
      defaultValue: ({ playerId }) => playerId,
    });
    return phase.interaction({
      presentation: {
        label: freePlayActionLabels.en[kind],
      },
      inputs: { counterId, playerId },
      reduce({ tx, input }) {
        const actions: PhysicalTx = tx;
        const { counterId, playerId } = input.params;
        if (
          playerId !== input.playerId &&
          manifest.literals.ownerResourceIds?.includes(counterId)
        )
          return tx.reject("INVALID_PARAMS", freePlayErrors.counterOwner.en);
        if (
          kind === "decreaseCounter" &&
          Number(tx.state.table.resources[playerId][counterId] ?? 0) < 1
        )
          return tx.reject("INVALID_PARAMS", freePlayErrors.counterZero.en);
        const amount = { playerId, amounts: { [counterId]: 1 } };
        if (kind === "increaseCounter") actions.addResources(amount);
        else actions.spendResources(amount);
        track(actions, input.playerId, {
          kind,
          counterId,
          targetPlayerId: playerId,
        });
      },
    });
  }
  return {
    playCard({ from, to, where }) {
      return phase.interaction({
        presentation: { label: freePlayActionLabels.en.playCard },
        inputs: {
          cardId: phase.inputs.card({
            from: [from],
            where: [
              {
                id: "own-card",
                errorCode: "INVALID_PARAMS",
                test: ({ state, playerId, targetId }) => {
                  const location = state.table.componentLocations[targetId];
                  return (
                    location.type === "InZone" &&
                    actorSlot(location.zoneId, location.hostId, playerId) &&
                    !!own(state, to, playerId) &&
                    allowed(state, targetId, to)
                  );
                },
              },
              ...(where === undefined ? [] : "test" in where ? [where] : where),
            ],
          }),
        },
        reduce({ tx, input }) {
          const actions: PhysicalTx = tx;
          actions.moveComponentToZone({
            componentId: input.params.cardId,
            to: own(tx.state, to, input.playerId)!,
            playedBy: input.playerId,
          });
          track(actions, input.playerId, {
            kind: "playCard",
            cardId: input.params.cardId,
          });
        },
      });
    },
    reorder({ zones }) {
      return phase.interaction({
        presentation: { label: freePlayActionLabels.en.reorder },
        inputs: {
          cardId: phase.inputs.card({
            from: zones,
            where: {
              id: "own-slot",
              errorCode: "INVALID_PARAMS",
              test: ({ state, playerId, targetId }) => {
                const loc = state.table.componentLocations[targetId];
                return (
                  loc.type === "InZone" &&
                  actorSlot(loc.zoneId, loc.hostId, playerId)
                );
              },
            },
          }),
          to: phase.inputs.position({ zones, hosts: "sharedOrOwn" }),
        },
        reduce({ tx, input }) {
          const actions: PhysicalTx = tx;
          const to: PositionTarget = input.params.to;
          const loc = tx.state.table.componentLocations[input.params.cardId];
          if (
            loc.type !== "InZone" ||
            loc.zoneId !== to.zoneId ||
            loc.hostId !== to.hostId
          )
            return tx.reject("INVALID_PARAMS", freePlayErrors.reorder.en);
          actions.moveComponentToPosition({
            componentId: input.params.cardId,
            at: to,
          });
          track(actions, input.playerId, {
            kind: "reorder",
            cardId: input.params.cardId,
          });
        },
      });
    },
    place({ from, to }) {
      return phase.interaction({
        presentation: { label: freePlayActionLabels.en.place },
        inputs: {
          cardId: phase.inputs.card({ from }),
          to: phase.inputs.position({ zones: to }),
        },
        reduce({ tx, input }) {
          const actions: PhysicalTx = tx;
          const to: PositionTarget = input.params.to;
          const { cardId } = input.params;
          if (!allowed(tx.state, cardId, to.zoneId))
            return tx.reject("INVALID_PARAMS", freePlayErrors.place.en);
          actions.moveComponentToPosition({ componentId: cardId, at: to });
          track(actions, input.playerId, {
            kind: "move",
            cardId: input.params.cardId,
          });
        },
      });
    },
    shuffle({ zones }) {
      return phase.interaction({
        presentation: { label: freePlayActionLabels.en.shuffle },
        inputs: { slot: choice(zones, true, 2) },
        reduce({ tx, input }) {
          const actions: PhysicalTx = tx;
          actions.shuffle({ zone: slot(tx.state, zones, input.params.slot) });
          track(actions, input.playerId, { kind: "shuffle" });
        },
      });
    },
    move({ zones, piles = [] }) {
      return phase.interaction({
        presentation: { label: freePlayActionLabels.en.move },
        inputs: { cardIds: group(zones), destination: choice(zones, false) },
        rules: [
          {
            id: "destination",
            errorCode: "INVALID_PARAMS",
            validate: ({ state, input }) => {
              const dest = slot(state, zones, input.params.destination);
              return input.params.cardIds.every((id) =>
                allowed(state, id, dest.zoneId),
              );
            },
          },
        ],
        reduce({ tx, input }) {
          const actions: PhysicalTx = tx;
          const dest = slot(tx.state, zones, input.params.destination);
          const top = piles.some((zone) => zone === dest.zoneId);
          const ids = top
            ? [...input.params.cardIds].reverse()
            : input.params.cardIds;
          for (const id of ids)
            actions.moveComponentToZone({
              componentId: id,
              to: dest,
              position: top ? "top" : "bottom",
            });
          track(actions, input.playerId, {
            kind: "move",
            ...(ids.length === 1 ? { cardId: ids[0] } : {}),
          });
        },
      });
    },
    deal({ from, to }) {
      const sources: readonly string[] = from;
      const hand: string = to;
      const scope = (id: string) => {
        const zone = manifest.zoneDefinitions[id];
        return "scope" in zone ? zone.scope : undefined;
      };
      if (
        scope(hand) !== "perPlayer" ||
        sources.some((id) => scope(id) !== "shared")
      )
        throw new Error(
          "Deal requires shared source piles and a per-player destination.",
        );
      const maxRounds = (state: PhysicalState) =>
        sources.reduce(
          (max, id) =>
            Math.max(
              max,
              Math.floor(
                state.table.zones[id].table.length /
                  state.table.playerOrder.length,
              ),
            ),
          0,
        );
      return phase.interaction({
        presentation: { label: freePlayActionLabels.en.deal },
        inputs: {
          source: phase.inputs.form.choice<string>({
            choices: sources.map((id) => ({
              value: id,
              label: manifest.zoneDefinitions[id].name ?? id,
            })),
            defaultValue: ({ choices }) => choices[0]?.value,
          }),
          cardsPerPlayer: phase.inputs.form.number({
            min: 1,
            max: ({ state }) => Math.max(1, maxRounds(state)),
            defaultValue: 1,
          }),
        },
        rules: [
          {
            id: "full-rounds",
            errorCode: "INVALID_PARAMS",
            available: ({ state }) => maxRounds(state) > 0,
            validate: ({ state, input }) => {
              const stock = state.table.zones[input.params.source].table;
              const count =
                input.params.cardsPerPlayer * state.table.playerOrder.length;
              return (
                Number.isInteger(input.params.cardsPerPlayer) &&
                count <= stock.length &&
                stock.slice(0, count).every((id) => allowed(state, id, to))
              );
            },
          },
        ],
        reduce({ tx, input }) {
          const actions: PhysicalTx = tx;
          for (let round = 0; round < input.params.cardsPerPlayer; round++)
            for (const hostId of tx.state.table.playerOrder)
              actions.deal({
                from: { zoneId: input.params.source, hostId: "table" },
                to: { zoneId: hand, hostId },
                count: 1,
              });
          track(actions, input.playerId, { kind: "deal" });
        },
      });
    },
    draw({ zones }: Zones) {
      return phase.interaction({
        presentation: { label: freePlayActionLabels.en.draw },
        inputs: {
          source: choice(zones, true, 1),
          destination: choice(zones, false),
        },
        rules: [
          {
            id: "draw-destination",
            errorCode: "INVALID_PARAMS",
            validate: ({ state, input }) => {
              const from = slot(state, zones, input.params.source);
              const dest = slot(state, zones, input.params.destination);
              const id = state.table.zones[from.zoneId][from.hostId][0];
              return (
                from.id !== dest.id &&
                !!state.table.cards[id] &&
                allowed(state, id, dest.zoneId)
              );
            },
          },
        ],
        reduce({ tx, input }) {
          const actions: PhysicalTx = tx;
          actions.deal({
            from: slot(tx.state, zones, input.params.source),
            to: slot(tx.state, zones, input.params.destination),
            count: 1,
          });
          track(actions, input.playerId, { kind: "draw" });
        },
      });
    },
    refill({ zones }: Zones) {
      return phase.interaction({
        presentation: { label: freePlayActionLabels.en.refill },
        inputs: {
          source: choice(zones, true, 1),
          destination: choice(zones, false),
          target: phase.inputs.form.number({
            min: 1,
            max: 50,
            defaultValue: 1,
          }),
        },
        rules: [
          {
            id: "refill-destination",
            errorCode: "INVALID_PARAMS",
            validate: ({ state, input }) => {
              const from = slot(state, zones, input.params.source);
              const dest = slot(state, zones, input.params.destination);
              const target = input.params.target;
              if (
                from.id === dest.id ||
                !Number.isInteger(target) ||
                target < 1
              )
                return false;
              const stock = state.table.zones[from.zoneId][from.hostId];
              const existing = state.table.zones[dest.zoneId][dest.hostId];
              const needed = target - existing.length;
              if (needed <= 0 || stock.length === 0) return false;
              return stock
                .slice(0, Math.min(needed, stock.length))
                .every(
                  (id) =>
                    !!state.table.cards[id] && allowed(state, id, dest.zoneId),
                );
            },
          },
        ],
        reduce({ tx, input }) {
          const actions: PhysicalTx = tx;
          const from = slot(tx.state, zones, input.params.source);
          const dest = slot(tx.state, zones, input.params.destination);
          const stock = tx.state.table.zones[from.zoneId][from.hostId];
          const existing = tx.state.table.zones[dest.zoneId][dest.hostId];
          const needed = Math.min(
            input.params.target - existing.length,
            stock.length,
          );
          if (needed > 0) {
            actions.deal({ from, to: dest, count: needed });
            track(actions, input.playerId, { kind: "refill" });
          }
        },
      });
    },
    flip({ zones }) {
      return phase.interaction({
        presentation: { label: freePlayActionLabels.en.flip },
        inputs: { cardIds: group(zones) },
        reduce({ tx, input }) {
          const actions: PhysicalTx = tx;
          for (const cardId of input.params.cardIds)
            actions.flipCard({
              cardId,
              faceUp: !tx.state.table.visibility[cardId].faceUp,
            });
          track(actions, input.playerId, {
            kind: "flip",
            ...(input.params.cardIds.length === 1
              ? { cardId: input.params.cardIds[0] }
              : {}),
          });
        },
      });
    },
    exhaust: (options) => markerAction("exhaust", options),
    addDamage: (options) => markerAction("addDamage", options),
    removeDamage: (options) => markerAction("removeDamage", options),
    increaseCounter: (options: { counters: readonly Resource[] }) =>
      counterAction("increaseCounter", options),
    decreaseCounter: (options: { counters: readonly Resource[] }) =>
      counterAction("decreaseCounter", options),
  };
}
