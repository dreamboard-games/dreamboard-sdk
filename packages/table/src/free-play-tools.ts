import {
  freePlayActionLabels,
  freePlayErrors,
  freePlayPlayer,
} from "./free-play-messages";
import { freePlayCopyCards, isFreePlayCopy } from "./free-play-copies";
import {
  cardSlotHostId,
  many,
  parseCardSlotHostId,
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
  cardFaceVisibleTo,
  freePlayCardRotation,
  freePlayCardSlotTargetId,
  parseFreePlayCardSlotTargetId,
  resolveComponentLocation,
  visibleCardSlot,
  slotList,
  spareCopies,
  trackedState,
  type FreePlayLook,
  type FreePlayMove,
  type PhysicalState,
  type FreePlayState,
} from "./free-play-state";
import { freePlaySlotId } from "./free-play-slot";

type PhysicalTx = Pick<
  ReducerTransaction<PhysicalState>,
  | "state"
  | "moveComponentToZone"
  | "moveComponentToPosition"
  | "moveComponentToDetached"
  | "shuffle"
  | "flipCard"
  | "copyCardFace"
  | "roll"
  | "setDieValue"
  | "patchHiddenState"
  | "addResources"
  | "spendResources"
  | "deal"
>;

function track(
  tx: PhysicalTx,
  playerId: string,
  move: Omit<FreePlayMove, "number">,
  patch?: Partial<
    Pick<FreePlayState, "markers" | "rollCounts" | "componentHomes" | "looks">
  >,
) {
  const state = trackedState(tx.state);
  if (!state) return;
  const number =
    1 + Math.max(0, ...Object.values(state.moves).map((entry) => entry.number));
  // A card that left its deck leaves the look for good, even if it returns.
  const { looks: before, ...rest } = state;
  const looks = Object.fromEntries(
    Object.entries(patch?.looks ?? before ?? {}).flatMap(([looker, look]) => {
      const deck: readonly string[] =
        tx.state.table.zones[look.zoneId][look.hostId];
      const cardIds = look.cardIds.filter((id) => deck.includes(id));
      return cardIds.length ? [[looker, { ...look, cardIds }]] : [];
    }),
  );
  tx.patchHiddenState({
    freePlay: {
      ...rest,
      ...(Object.keys(looks).length ? { looks } : {}),
      ...(patch?.markers ? { markers: patch.markers } : {}),
      ...(patch?.rollCounts ? { rollCounts: patch.rollCounts } : {}),
      ...(patch?.componentHomes
        ? { componentHomes: patch.componentHomes }
        : {}),
      moves: { ...state.moves, [playerId]: { ...move, number } },
    },
  });
}

function resolveComponentHome(
  state: PhysicalState,
  manifest: ContractWithPhases["manifest"],
  componentId: string,
): { zoneId: string; hostId: string } | null {
  const tracked = trackedState(state)?.componentHomes?.[componentId];
  if (
    tracked &&
    state.table.zones[tracked.zoneId] &&
    Object.hasOwn(state.table.zones[tracked.zoneId], tracked.hostId)
  ) {
    return tracked;
  }
  const ownerId =
    state.table.dice[componentId]?.ownerId ??
    state.table.pieces[componentId]?.ownerId ??
    null;
  for (const [zoneId, def] of Object.entries(manifest.zoneDefinitions)) {
    if (!("scope" in def)) continue;
    if (
      ownerId &&
      def.scope === "perPlayer" &&
      state.table.zones[zoneId]?.[ownerId]
    ) {
      return { zoneId, hostId: ownerId };
    }
    if (
      !ownerId &&
      def.scope === "shared" &&
      state.table.zones[zoneId]?.table
    ) {
      return { zoneId, hostId: "table" };
    }
  }
  return null;
}

/**
 * Return any dice or pieces sitting on a card's attached slot zones back to
 * their recorded home trays. Call when a card leaves the public table.
 */
export function returnCardSlotComponents(
  tx: Pick<
    ReducerTransaction<PhysicalState>,
    "state" | "moveComponentToZone" | "moveComponentToDetached"
  >,
  manifest: ContractWithPhases["manifest"],
  cardId: string,
): number {
  let returned = 0;
  for (const [zoneId, def] of Object.entries(manifest.zoneDefinitions)) {
    if (!("attachedTo" in def) || !("cardSet" in def.attachedTo)) continue;
    const hosts = tx.state.table.zones[zoneId];
    if (!hosts) continue;
    for (const [hostId, occupantIds] of Object.entries(hosts)) {
      const parsed = parseCardSlotHostId(hostId);
      if (!parsed || parsed.cardId !== cardId || occupantIds.length === 0)
        continue;
      for (const componentId of [...occupantIds]) {
        if (
          !Object.hasOwn(tx.state.table.dice, componentId) &&
          !Object.hasOwn(tx.state.table.pieces, componentId)
        )
          continue;
        const home = resolveComponentHome(tx.state, manifest, componentId);
        if (home) {
          tx.moveComponentToZone({ componentId, to: home });
        } else {
          tx.moveComponentToDetached({ componentId });
        }
        returned += 1;
      }
    }
  }
  return returned;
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
type CardAction<C extends ContractWithPhases, S extends z.ZodType<object>> = <
  const Z extends readonly ZoneOf<C>[],
>(options: {
  zones: Z;
}) => PhaseAction<C, S, { cardId: PhaseCardInput<C, Z> }>;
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
  rotateLeft: GroupAction<C, S>;
  rotateRight: GroupAction<C, S>;
  sendToBack: GroupAction<C, S>;
  addDamage: GroupAction<C, S>;
  removeDamage: GroupAction<C, S>;
  addCounter: GroupAction<C, S>;
  removeCounter: GroupAction<C, S>;
  /**
   * Copies a face-up public card onto a blank card beside it. Needs
   * `freePlayCopyCards` in the manifest; without it the action stays hidden.
   */
  createCopy: CardAction<C, S>;
  removeCopy: CardAction<C, S>;
  /**
   * Shows the player the top cards of their own or a shared deck. The cards
   * stay in the deck, which everyone can keep using. Shuffling it ends the look.
   */
  lookAtTop(options: { zones: readonly ZoneOf<C>[] }): PhaseAction<
    C,
    S,
    {
      source: ChoiceInput<string>;
      count: ReturnType<Phase<C>["inputs"]["form"]["number"]>;
    }
  >;
  /** Puts one looked-at card on top, on the bottom, or in the discard zone. */
  placeLookedCard(options?: {
    discard?: ZoneOf<C>;
  }): PhaseAction<
    C,
    S,
    { card: ChoiceInput<string>; to: ChoiceInput<"top" | "bottom" | "discard"> }
  >;
  /** Ends the look. Cards not placed stay where they are. */
  finishLooking(): PhaseAction<C, S, Record<never, never>>;
  /**
   * Shows the player every card in their own or a shared deck, sorted by name
   * so the search does not reveal the deck's order.
   */
  searchDeck(options: {
    zones: readonly ZoneOf<C>[];
  }): PhaseAction<C, S, { source: ChoiceInput<string> }>;
  /** Takes one card from the search into the player's zone and ends it. */
  takeSearchedCard(options: {
    to: ZoneOf<C>;
  }): PhaseAction<
    C,
    S,
    { card: ChoiceInput<string>; shuffle: ChoiceInput<"yes" | "no"> }
  >;
  /** Ends the search without taking a card. */
  finishSearching(): PhaseAction<C, S, { shuffle: ChoiceInput<"yes" | "no"> }>;
  increaseCounter: CounterAction<C, S>;
  decreaseCounter: CounterAction<C, S>;
  rollDie(): PhaseAction<C, S, { dieId: ChoiceInput<string> }>;
  rollTray(): PhaseAction<C, S, { tray: ChoiceInput<string> }>;
  setDieValue(): PhaseAction<
    C,
    S,
    {
      dieId: ChoiceInput<string>;
      value: ReturnType<Phase<C>["inputs"]["form"]["number"]>;
    }
  >;
  placeComponent(): PhaseAction<
    C,
    S,
    { componentId: ChoiceInput<string>; target: ChoiceInput<string> }
  >;
  returnComponent(): PhaseAction<C, S, { componentId: ChoiceInput<string> }>;
}

/** Each builder creates one interaction. The authored phase decides its key and whether to register it. */
export function freePlayTools<
  C extends ContractWithPhases,
  S extends z.ZodType<object>,
>(phase: PhaseAuthoring<C, S>): FreePlayTools<C, S> {
  const { manifest } = phase;
  const hasCopies = manifest.literals.cardSetIds.some(
    (id: string) => id === freePlayCopyCards.id,
  );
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
  /** Looks that survive this deck being shuffled. */
  const looksOutside = (
    state: PhysicalState,
    deck: { zoneId: string; hostId: string },
  ) =>
    Object.fromEntries(
      Object.entries(trackedState(state)?.looks ?? {}).filter(
        ([, look]) =>
          look.zoneId !== deck.zoneId || look.hostId !== deck.hostId,
      ),
    );
  /** Names a card by its place in the player's own look, never by its id. */
  const lookedCard = (kind: FreePlayLook["kind"]) =>
    phase.inputs.form.choice<string>({
      choices: ({ state, playerId }) => {
        const look = trackedState(state)?.looks?.[playerId];
        return look?.kind === kind
          ? look.cardIds.map((_, index) => ({
              value: String(index),
              label: String(index + 1),
            }))
          : [];
      },
      defaultValue: ({ choices }) => choices[0]?.value,
    });
  /** A searched deck is shuffled unless the player says otherwise. */
  const shuffleAfter = () =>
    phase.inputs.form.choice<"yes" | "no">({
      choices: [
        { value: "yes", label: "Shuffle" },
        { value: "no", label: "Don't shuffle" },
      ],
      defaultValue: "yes",
    });
  function endSearch(
    tx: PhysicalTx,
    playerId: string,
    shuffle: "yes" | "no",
    move: Omit<FreePlayMove, "number">,
  ) {
    const { [playerId]: search, ...others } = trackedState(tx.state)!.looks!;
    if (shuffle === "yes")
      tx.shuffle({ zone: { zoneId: search.zoneId, hostId: search.hostId } });
    track(tx, playerId, move, {
      looks: shuffle === "yes" ? looksOutside(tx.state, search) : others,
    });
  }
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
  const usableDice = (state: PhysicalState, playerId: string) =>
    Object.values(state.table.dice).filter(
      (die) =>
        (!die.ownerId || die.ownerId === playerId) &&
        resolveComponentLocation(state.table, manifest, die.id, playerId),
    );
  const dieChoices = (state: PhysicalState, playerId: string) =>
    usableDice(state, playerId).map((die) => ({
      value: die.id,
      label: die.dieName ?? die.id,
    }));
  const componentChoices = (state: PhysicalState, playerId: string) => [
    ...dieChoices(state, playerId),
    ...Object.values(state.table.pieces)
      .filter(
        (piece) =>
          (!piece.ownerId || piece.ownerId === playerId) &&
          resolveComponentLocation(state.table, manifest, piece.id, playerId),
      )
      .map((piece) => ({
        value: piece.id,
        label: piece.pieceName ?? piece.id,
      })),
  ];
  const markerAction = <const Z extends readonly Zone[]>(
    kind:
      | "exhaust"
      | "rotateLeft"
      | "rotateRight"
      | "addDamage"
      | "removeDamage"
      | "addCounter"
      | "removeCounter",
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
            ((kind !== "removeDamage" && kind !== "removeCounter") ||
              input.params.cardIds.every((id) => {
                const current = trackedState(state)?.markers[id];
                const count =
                  kind === "removeDamage" ? current?.damage : current?.counters;
                return (count ?? 0) > 0;
              })),
        },
      ],
      reduce({ tx, input }) {
        const markers = { ...trackedState(tx.state)!.markers };
        const exhausted = !input.params.cardIds.every(
          (id) => markers[id]?.exhausted,
        );
        for (const id of input.params.cardIds) {
          const current = markers[id] ?? { exhausted: false, damage: 0 };
          if (kind === "exhaust") {
            // Exhausting replaces a free rotation but keeps the card's tallies.
            const { damage, counters } = current;
            markers[id] = {
              exhausted,
              damage,
              ...(counters === undefined ? {} : { counters }),
            };
          } else if (kind === "rotateLeft" || kind === "rotateRight") {
            const delta = kind === "rotateRight" ? 90 : -90;
            markers[id] = {
              ...current,
              exhausted: false,
              rotation: freePlayCardRotation(current) + delta,
            };
          } else if (kind === "addDamage" || kind === "removeDamage") {
            markers[id] = {
              ...current,
              damage: current.damage + (kind === "addDamage" ? 1 : -1),
            };
          } else {
            markers[id] = {
              ...current,
              counters:
                (current.counters ?? 0) + (kind === "addCounter" ? 1 : -1),
            };
          }
        }
        track(
          tx,
          input.playerId,
          {
            kind,
            ...(input.params.cardIds.length === 1
              ? { cardId: input.params.cardIds[0] }
              : {}),
          },
          { markers },
        );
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
          const dest = own(tx.state, to, input.playerId)!;
          if (manifest.zoneDefinitions[dest.zoneId].visibility !== "public") {
            returnCardSlotComponents(actions, manifest, input.params.cardId);
          }
          actions.moveComponentToZone({
            componentId: input.params.cardId,
            to: dest,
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
          if (manifest.zoneDefinitions[to.zoneId].visibility !== "public") {
            returnCardSlotComponents(actions, manifest, cardId);
          }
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
          const deck = slot(tx.state, zones, input.params.slot);
          actions.shuffle({ zone: deck });
          track(
            actions,
            input.playerId,
            { kind: "shuffle" },
            { looks: looksOutside(tx.state, deck) },
          );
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
          const leavesPublicSurface =
            top ||
            manifest.zoneDefinitions[dest.zoneId].visibility !== "public";
          for (const id of ids) {
            if (leavesPublicSurface) {
              returnCardSlotComponents(actions, manifest, id);
            }
            actions.moveComponentToZone({
              componentId: id,
              to: dest,
              position: top ? "top" : "bottom",
            });
          }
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
          const from = slot(tx.state, zones, input.params.source);
          const dest = slot(tx.state, zones, input.params.destination);
          const topCardId = tx.state.table.zones[from.zoneId][from.hostId][0];
          if (
            topCardId &&
            manifest.zoneDefinitions[dest.zoneId].visibility !== "public"
          ) {
            returnCardSlotComponents(actions, manifest, topCardId);
          }
          actions.deal({
            from,
            to: dest,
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
    rotateLeft: (options) => markerAction("rotateLeft", options),
    rotateRight: (options) => markerAction("rotateRight", options),
    sendToBack({ zones }) {
      return phase.interaction({
        presentation: { label: freePlayActionLabels.en.sendToBack },
        inputs: { cardIds: group(zones) },
        reduce({ tx, input }) {
          const actions: PhysicalTx = tx;
          const ordered = input.params.cardIds
            .map((cardId) => {
              const loc = tx.state.table.componentLocations[cardId];
              if (loc?.type !== "InZone") return null;
              const list = tx.state.table.zones[loc.zoneId]?.[loc.hostId] ?? [];
              return {
                cardId,
                zoneId: loc.zoneId,
                hostId: loc.hostId,
                index: list.indexOf(cardId),
              };
            })
            .filter((entry): entry is NonNullable<typeof entry> =>
              Boolean(entry),
            )
            .sort((a, b) => a.index - b.index);
          for (const { cardId, zoneId, hostId } of ordered) {
            actions.moveComponentToZone({
              componentId: cardId,
              to: { zoneId, hostId },
              position: "bottom",
            });
          }
          track(actions, input.playerId, {
            kind: "sendToBack",
            ...(input.params.cardIds.length === 1
              ? { cardId: input.params.cardIds[0] }
              : {}),
          });
        },
      });
    },
    addDamage: (options) => markerAction("addDamage", options),
    removeDamage: (options) => markerAction("removeDamage", options),
    addCounter: (options) => markerAction("addCounter", options),
    removeCounter: (options) => markerAction("removeCounter", options),
    createCopy({ zones }) {
      return phase.interaction({
        presentation: { label: freePlayActionLabels.en.createCopy },
        inputs: {
          cardId: phase.inputs.card({
            from: zones,
            where: {
              id: "copyable",
              errorCode: "INVALID_PARAMS",
              test: ({ state, targetId }) => {
                const loc = state.table.componentLocations[targetId];
                // A copy is public, so its original must be face up for everyone.
                return (
                  hasCopies &&
                  loc.type === "InZone" &&
                  manifest.zoneDefinitions[loc.zoneId].visibility ===
                    "public" &&
                  state.table.visibility[targetId]?.faceUp !== false
                );
              },
            },
          }),
        },
        reduce({ tx, input }) {
          const actions: PhysicalTx = tx;
          const { table }: PhysicalState = tx.state;
          const cardId: string = input.params.cardId;
          const copyId = spareCopies(table, manifest)[0];
          if (copyId === undefined)
            return tx.reject("INVALID_PARAMS", freePlayErrors.copyLimit.en);
          const loc = table.componentLocations[cardId];
          if (loc.type !== "InZone" || !allowed(tx.state, copyId, loc.zoneId))
            return tx.reject("INVALID_PARAMS", freePlayErrors.place.en);
          const { zoneId, hostId } = loc;
          actions.copyCardFace({ from: cardId, to: copyId });
          actions.moveComponentToZone({
            componentId: copyId,
            to: { zoneId, hostId },
            position: table.zones[zoneId][hostId].indexOf(cardId) + 1,
          });
          track(actions, input.playerId, { kind: "createCopy", cardId });
        },
      });
    },
    removeCopy({ zones }) {
      return phase.interaction({
        presentation: { label: freePlayActionLabels.en.removeCopy },
        inputs: {
          cardId: phase.inputs.card({
            from: zones,
            where: {
              id: "copy",
              errorCode: "INVALID_PARAMS",
              // Offering this on a hidden card would reveal that it is a copy.
              test: ({ state, playerId, targetId }) =>
                isFreePlayCopy(state.table.cards[targetId]) &&
                cardFaceVisibleTo(state.table, manifest, targetId, playerId),
            },
          }),
        },
        reduce({ tx, input }) {
          const actions: PhysicalTx = tx;
          const cardId: string = input.params.cardId;
          actions.moveComponentToDetached({ componentId: cardId });
          const markers = { ...trackedState(tx.state)?.markers };
          delete markers[cardId];
          track(actions, input.playerId, { kind: "removeCopy" }, { markers });
        },
      });
    },
    lookAtTop({ zones }) {
      const size = (state: PhysicalState, playerId: string) =>
        Math.max(
          1,
          ...slots(state, zones)
            .filter((deck) => actorSlot(deck.zoneId, deck.hostId, playerId))
            .map((deck) => deck.count),
        );
      return phase.interaction({
        presentation: { label: freePlayActionLabels.en.lookAtTop },
        inputs: {
          source: choice(zones, true, 1),
          count: phase.inputs.form.number({
            min: 1,
            max: ({ state, playerId }) => size(state, playerId),
            defaultValue: 1,
          }),
        },
        rules: [
          {
            id: "look",
            errorCode: "INVALID_PARAMS",
            available: ({ state }) => trackedState(state) !== undefined,
            validate: ({ state, input }) =>
              input.params.count <=
              slot(state, zones, input.params.source).count,
          },
        ],
        reduce({ tx, input }) {
          const actions: PhysicalTx = tx;
          const { zoneId, hostId } = slot(tx.state, zones, input.params.source);
          const { count } = input.params;
          const cardIds = actions.state.table.zones[zoneId][hostId].slice(
            0,
            count,
          );
          track(
            actions,
            input.playerId,
            { kind: "lookAtTop", count },
            {
              looks: {
                ...trackedState(tx.state)?.looks,
                [input.playerId]: {
                  kind: "top",
                  zoneId,
                  hostId,
                  count,
                  cardIds,
                },
              },
            },
          );
        },
      });
    },
    placeLookedCard({ discard } = {}) {
      return phase.interaction({
        presentation: { label: freePlayActionLabels.en.placeLookedCard },
        inputs: {
          card: lookedCard("top"),
          to: phase.inputs.form.choice<"top" | "bottom" | "discard">({
            choices: [
              { value: "top", label: "Top" },
              { value: "bottom", label: "Bottom" },
              ...(discard
                ? [{ value: "discard" as const, label: "Discard" }]
                : []),
            ],
            defaultValue: "top",
          }),
        },
        reduce({ tx, input }) {
          const actions: PhysicalTx = tx;
          const looks = trackedState(tx.state)!.looks!;
          const look = looks[input.playerId];
          const index = Number(input.params.card);
          const componentId = look.cardIds[index];
          const { to } = input.params;
          if (to === "discard") {
            const zoneId: string = discard!;
            if (!allowed(tx.state, componentId, zoneId))
              return tx.reject("INVALID_PARAMS", freePlayErrors.place.en);
            // A personal deck discards to its owner, a shared deck to the actor.
            const hosts = actions.state.table.zones[zoneId];
            const hostId =
              [look.hostId, input.playerId].find((id) =>
                Object.hasOwn(hosts, id),
              ) ?? "table";
            actions.moveComponentToZone({
              componentId,
              to: { zoneId, hostId },
              position: "top",
            });
          } else
            actions.moveComponentToZone({
              componentId,
              to: { zoneId: look.zoneId, hostId: look.hostId },
              position: to,
            });
          track(
            actions,
            input.playerId,
            {
              kind: (
                {
                  top: "putOnTop",
                  bottom: "putOnBottom",
                  discard: "discardLooked",
                } as const
              )[to],
              count: 1,
            },
            {
              looks: {
                ...looks,
                [input.playerId]: {
                  ...look,
                  cardIds: look.cardIds.filter((_, i) => i !== index),
                },
              },
            },
          );
        },
      });
    },
    finishLooking() {
      return phase.interaction({
        presentation: { label: freePlayActionLabels.en.finishLooking },
        inputs: {},
        rules: [
          {
            id: "looking",
            errorCode: "INVALID_PARAMS",
            validate: ({ state, input }) =>
              trackedState(state)?.looks?.[input.playerId]?.kind === "top",
          },
        ],
        reduce({ tx, input }) {
          const actions: PhysicalTx = tx;
          const looks = { ...trackedState(tx.state)?.looks };
          delete looks[input.playerId];
          track(actions, input.playerId, { kind: "finishLooking" }, { looks });
        },
      });
    },
    searchDeck({ zones }) {
      return phase.interaction({
        presentation: { label: freePlayActionLabels.en.searchDeck },
        inputs: { source: choice(zones, true, 1) },
        rules: [
          {
            id: "search",
            errorCode: "INVALID_PARAMS",
            available: ({ state }) => trackedState(state) !== undefined,
          },
        ],
        reduce({ tx, input }) {
          const actions: PhysicalTx = tx;
          const { zoneId, hostId } = slot(tx.state, zones, input.params.source);
          const { table }: PhysicalState = tx.state;
          const key = (id: string) => `${table.cards[id].name ?? ""}\0${id}`;
          // Plain string order, so a replay sorts the same way everywhere.
          const cardIds = [...table.zones[zoneId][hostId]].sort(
            (a: string, b: string) => (key(a) < key(b) ? -1 : 1),
          );
          const count = cardIds.length;
          track(
            actions,
            input.playerId,
            { kind: "searchDeck", count },
            {
              looks: {
                ...trackedState(tx.state)?.looks,
                [input.playerId]: {
                  kind: "search",
                  zoneId,
                  hostId,
                  count,
                  cardIds,
                },
              },
            },
          );
        },
      });
    },
    takeSearchedCard({ to }) {
      return phase.interaction({
        presentation: { label: freePlayActionLabels.en.takeSearchedCard },
        inputs: { card: lookedCard("search"), shuffle: shuffleAfter() },
        reduce({ tx, input }) {
          const actions: PhysicalTx = tx;
          const zoneId: string = to;
          const search = trackedState(tx.state)!.looks![input.playerId];
          const componentId = search.cardIds[Number(input.params.card)];
          if (!allowed(tx.state, componentId, zoneId))
            return tx.reject("INVALID_PARAMS", freePlayErrors.place.en);
          const hosts = actions.state.table.zones[zoneId];
          actions.moveComponentToZone({
            componentId,
            to: {
              zoneId,
              hostId: Object.hasOwn(hosts, input.playerId)
                ? input.playerId
                : "table",
            },
          });
          endSearch(actions, input.playerId, input.params.shuffle, {
            kind: "takeSearchedCard",
            count: 1,
          });
        },
      });
    },
    finishSearching() {
      return phase.interaction({
        presentation: { label: freePlayActionLabels.en.finishSearching },
        inputs: { shuffle: shuffleAfter() },
        rules: [
          {
            id: "searching",
            errorCode: "INVALID_PARAMS",
            validate: ({ state, input }) =>
              trackedState(state)?.looks?.[input.playerId]?.kind === "search",
          },
        ],
        reduce({ tx, input }) {
          endSearch(tx, input.playerId, input.params.shuffle, {
            kind: "finishSearching",
          });
        },
      });
    },
    increaseCounter: (options: { counters: readonly Resource[] }) =>
      counterAction("increaseCounter", options),
    decreaseCounter: (options: { counters: readonly Resource[] }) =>
      counterAction("decreaseCounter", options),
    rollDie() {
      const dieId: ChoiceInput<string> = phase.inputs.form.choice({
        choices: ({ state, playerId }) => dieChoices(state, playerId),
        defaultValue: ({ choices }) => choices[0]?.value,
      });
      return phase.interaction({
        presentation: { label: freePlayActionLabels.en.rollDie },
        inputs: { dieId },
        rules: [
          {
            id: "has-dice",
            errorCode: "INVALID_PARAMS",
            available: ({ state, input }) =>
              usableDice(state, input.playerId).length > 0,
            validate: ({ state, input }) =>
              Object.hasOwn(state.table.dice, input.params.dieId),
          },
        ],
        reduce({ tx, input }) {
          const actions: PhysicalTx = tx;
          const id = input.params.dieId;
          actions.roll(id);
          const prevCounts = trackedState(tx.state)?.rollCounts ?? {};
          track(
            actions,
            input.playerId,
            { kind: "rollDie" },
            { rollCounts: { ...prevCounts, [id]: (prevCounts[id] ?? 0) + 1 } },
          );
        },
      });
    },
    rollTray() {
      const trayChoices = (state: PhysicalState, playerId: string) => {
        const trayMap = new Map<string, string>();
        for (const die of Object.values(state.table.dice)) {
          const loc = state.table.componentLocations[die.id];
          if (loc?.type !== "InZone") continue;
          const def = manifest.zoneDefinitions[loc.zoneId];
          if (!def || !("scope" in def) || def.visibility === "hidden")
            continue;
          if (def.scope === "perPlayer" && loc.hostId !== playerId) continue;
          const id = freePlaySlotId(loc.zoneId, loc.hostId);
          if (!trayMap.has(id)) {
            trayMap.set(id, def.name ?? loc.zoneId);
          }
        }
        return [...trayMap.entries()].map(([value, label]) => ({
          value,
          label,
        }));
      };
      const tray: ChoiceInput<string> = phase.inputs.form.choice({
        choices: ({ state, playerId }) => trayChoices(state, playerId),
        defaultValue: ({ choices }) => choices[0]?.value,
      });
      return phase.interaction({
        presentation: { label: freePlayActionLabels.en.rollTray },
        inputs: { tray },
        rules: [
          {
            id: "has-tray-dice",
            errorCode: "INVALID_PARAMS",
            available: ({ state, input }) =>
              trayChoices(state, input.playerId).length > 0,
          },
        ],
        reduce({ tx, input }) {
          const actions: PhysicalTx = tx;
          const nextCounts = { ...(trackedState(tx.state)?.rollCounts ?? {}) };
          let rolled = 0;
          for (const die of Object.values(tx.state.table.dice)) {
            const loc = tx.state.table.componentLocations[die.id];
            if (loc?.type !== "InZone") continue;
            if (freePlaySlotId(loc.zoneId, loc.hostId) !== input.params.tray)
              continue;
            actions.roll(die.id);
            nextCounts[die.id] = (nextCounts[die.id] ?? 0) + 1;
            rolled += 1;
          }
          if (rolled > 0) {
            track(
              actions,
              input.playerId,
              { kind: "rollTray" },
              { rollCounts: nextCounts },
            );
          }
        },
      });
    },
    setDieValue() {
      const dieId: ChoiceInput<string> = phase.inputs.form.choice({
        choices: ({ state, playerId }) => dieChoices(state, playerId),
        defaultValue: ({ choices }) => choices[0]?.value,
      });
      const value = phase.inputs.form.number({
        min: 1,
        max: ({ state, playerId }) =>
          Math.max(6, ...usableDice(state, playerId).map((die) => die.sides)),
        defaultValue: 1,
      });
      return phase.interaction({
        presentation: { label: freePlayActionLabels.en.setDieValue },
        inputs: { dieId, value },
        rules: [
          {
            id: "valid-die-face",
            errorCode: "INVALID_PARAMS",
            available: ({ state, input }) =>
              usableDice(state, input.playerId).length > 0,
            validate: ({ state, input }) => {
              const die = state.table.dice[input.params.dieId];
              return (
                Boolean(die) &&
                Number.isInteger(input.params.value) &&
                input.params.value >= 1 &&
                input.params.value <= die.sides
              );
            },
          },
        ],
        reduce({ tx, input }) {
          const actions: PhysicalTx = tx;
          actions.setDieValue({
            dieId: input.params.dieId,
            value: input.params.value,
          });
          track(actions, input.playerId, { kind: "setDieValue" });
        },
      });
    },
    placeComponent() {
      const cardSlotZoneIds = Object.entries(manifest.zoneDefinitions)
        .filter(([, def]) => "attachedTo" in def && "cardSet" in def.attachedTo)
        .map(([id]) => id);
      const componentId: ChoiceInput<string> = phase.inputs.form.choice({
        choices: ({ state, playerId }) => componentChoices(state, playerId),
        defaultValue: ({ choices }) => choices[0]?.value,
      });
      const target: ChoiceInput<string> = phase.inputs.form.choice({
        choices: ({ state, playerId }) => {
          const options: Array<{ value: string; label: string }> = [];
          for (const zoneId of cardSlotZoneIds) {
            for (const hostId of Object.keys(state.table.zones[zoneId] ?? {})) {
              const parsed = visibleCardSlot(
                state.table,
                manifest,
                zoneId,
                hostId,
                playerId,
              );
              if (!parsed) continue;
              const card = state.table.cards[parsed.cardId];
              const slotDef = card?.slots?.find((s) => s.id === parsed.slotId);
              options.push({
                value: freePlayCardSlotTargetId(
                  zoneId,
                  parsed.cardId,
                  parsed.slotId,
                ),
                label: `${card?.name ?? parsed.cardId} · ${slotDef?.name ?? parsed.slotId}`,
              });
            }
          }
          return options;
        },
        defaultValue: ({ choices }) => choices[0]?.value,
      });
      return phase.interaction({
        presentation: { label: freePlayActionLabels.en.placeComponent },
        inputs: { componentId, target },
        rules: [
          {
            id: "place-component-slot",
            errorCode: "INVALID_PARAMS",
            available: ({ state, input }) =>
              cardSlotZoneIds.length > 0 &&
              componentChoices(state, input.playerId).length > 0,
            validate: ({ state, input }) => {
              const parsed = parseFreePlayCardSlotTargetId(input.params.target);
              if (!parsed) return false;
              const id = input.params.componentId;
              const kind = Object.hasOwn(state.table.dice, id)
                ? "die"
                : Object.hasOwn(state.table.pieces, id)
                  ? "piece"
                  : null;
              if (!kind) return false;
              const card = state.table.cards[parsed.cardId];
              const slotDef = card?.slots?.find((s) => s.id === parsed.slotId);
              if (!slotDef) return false;
              if (slotDef.accepts?.length && !slotDef.accepts.includes(kind))
                return false;
              const hostId = cardSlotHostId(parsed.cardId, parsed.slotId);
              const occupants = state.table.zones[parsed.zoneId]?.[hostId];
              if (!occupants) return false;
              if (
                slotDef.capacity !== undefined &&
                !occupants.includes(id) &&
                occupants.length >= slotDef.capacity
              )
                return false;
              return true;
            },
          },
        ],
        reduce({ tx, input }) {
          const actions: PhysicalTx = tx;
          const parsed = parseFreePlayCardSlotTargetId(input.params.target);
          if (!parsed)
            return tx.reject(
              "INVALID_PARAMS",
              freePlayErrors.slotIncompatible.en,
            );
          const hostId = cardSlotHostId(parsed.cardId, parsed.slotId);
          actions.moveComponentToZone({
            componentId: input.params.componentId,
            to: { zoneId: parsed.zoneId, hostId },
          });
          track(actions, input.playerId, {
            kind: "placeComponent",
            cardId: parsed.cardId,
          });
        },
      });
    },
    returnComponent() {
      const placedChoices = (state: PhysicalState, playerId: string) =>
        componentChoices(state, playerId).filter(({ value }) => {
          const loc = state.table.componentLocations[value];
          if (loc?.type !== "InZone") return false;
          const def = manifest.zoneDefinitions[loc.zoneId];
          return "attachedTo" in def && "cardSet" in def.attachedTo;
        });
      const componentId: ChoiceInput<string> = phase.inputs.form.choice({
        choices: ({ state, playerId }) => placedChoices(state, playerId),
        defaultValue: ({ choices }) => choices[0]?.value,
      });
      return phase.interaction({
        presentation: { label: freePlayActionLabels.en.returnComponent },
        inputs: { componentId },
        rules: [
          {
            id: "return-component-from-slot",
            errorCode: "INVALID_PARAMS",
            available: ({ state, input }) =>
              placedChoices(state, input.playerId).length > 0,
          },
        ],
        reduce({ tx, input }) {
          const actions: PhysicalTx = tx;
          const home = resolveComponentHome(
            tx.state,
            manifest,
            input.params.componentId,
          );
          if (!home)
            return tx.reject(
              "INVALID_PARAMS",
              freePlayErrors.noComponentHome.en,
            );
          actions.moveComponentToZone({
            componentId: input.params.componentId,
            to: home,
          });
          track(actions, input.playerId, { kind: "returnComponent" });
        },
      });
    },
  };
}

/** Convenience helper registering dice, token, and card-slot Free Play tools when declared in the manifest. */
export function freePlayComponentTools<
  C extends ContractWithPhases,
  S extends z.ZodType<object>,
>(phase: PhaseAuthoring<C, S>) {
  const { manifest } = phase;
  const tools = freePlayTools(phase);
  const hasDice = manifest.literals.dieIds.length > 0;
  const hasPieces = manifest.literals.pieceIds.length > 0;
  const hasCardSlots = Object.values(manifest.zoneDefinitions).some(
    (def) => "attachedTo" in def && "cardSet" in def.attachedTo,
  );
  return {
    ...(hasDice
      ? {
          rollDie: tools.rollDie(),
          rollTray: tools.rollTray(),
          setDieValue: tools.setDieValue(),
        }
      : {}),
    ...(hasCardSlots && (hasDice || hasPieces)
      ? {
          placeComponent: tools.placeComponent(),
          returnComponent: tools.returnComponent(),
        }
      : {}),
  };
}
