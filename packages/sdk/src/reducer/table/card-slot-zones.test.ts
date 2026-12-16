import { describe, expect, test } from "vitest";
import {
  cardSlotHostId,
  compileManifest,
  createGame,
  createReducerBundle,
  defineTopologyManifest,
  materializeManifestTable,
  parseTopologyManifestJson,
  z,
} from "../../reducer.js";
import type { RuntimeJson } from "../../shared/runtime-json.js";

const TestTableSnapshotSchema = z.object({
  zones: z.record(z.string(), z.record(z.string(), z.array(z.string()))),
  dice: z.record(z.string(), z.object({ value: z.number().nullable() })),
});

function readTable(state: { domain: { table: RuntimeJson } }) {
  return TestTableSnapshotSchema.parse(state.domain.table);
}

function buildSlotManifest() {
  return defineTopologyManifest({
    players: { minPlayers: 1, maxPlayers: 2 },
    cardSets: [
      {
        id: "encounters",
        name: "Encounters",
        cardSchema: z.object({}),
        defaultHome: { type: "zone", zoneId: "table" },
        cards: [
          {
            id: "goblin",
            name: "Attack of Goblins",
            count: 1,
            cardType: "encounters",
            properties: {},
            slots: [
              {
                id: "dice-5-a",
                name: "Dice 5",
                rect: { x: 0.14, y: 0.72, width: 0.2, height: 0.15 },
                accepts: ["die"],
                capacity: 1,
              },
              {
                id: "dice-5-b",
                name: "Dice 5",
                rect: { x: 0.4, y: 0.72, width: 0.2, height: 0.15 },
                accepts: ["die", "piece"],
                capacity: 1,
              },
              {
                id: "buffs",
                name: "Buffs",
                rect: { x: 0.66, y: 0.72, width: 0.2, height: 0.15 },
              },
            ],
          },
          {
            id: "potion",
            name: "Healing Potion",
            count: 1,
            cardType: "encounters",
            properties: {},
          },
        ],
      },
    ],
    dieTypes: [{ id: "hero-d6", name: "Hero d6", sides: 6 }],
    dieSeeds: [
      {
        id: "die",
        typeId: "hero-d6",
        count: 2,
        home: { type: "zone", zoneId: "dice-tray" },
      },
    ],
    pieceTypes: [{ id: "wound", name: "Wound" }],
    pieceSeeds: [
      {
        id: "wound",
        typeId: "wound",
        count: 2,
        home: { type: "zone", zoneId: "token-tray" },
      },
    ],
    zones: [
      { id: "deck", name: "Deck", scope: "shared", visibility: "hidden" },
      { id: "table", name: "Table", scope: "shared", visibility: "public" },
      {
        id: "dice-tray",
        name: "Dice",
        scope: "shared",
        visibility: "public",
      },
      {
        id: "token-tray",
        name: "Tokens",
        scope: "shared",
        visibility: "public",
      },
      {
        id: "card-slots",
        name: "Card slots",
        attachedTo: { cardSet: "encounters" },
        visibility: "public",
      },
    ],
  });
}

describe("card-attached slot zones", () => {
  test("materializes heterogeneous per-card slots and enforces accepts, capacity, cycles, and die values", async () => {
    const manifest = buildSlotManifest();
    const contract = compileManifest(manifest);
    const model = createGame({
      manifest: contract,
      state: {
        public: z.object({}),
        private: z.object({}),
        hidden: z.object({}),
      },
      phases: { play: z.object({}) },
      errors: {},
    });
    const play = model.phase("play");
    const game = model.assemble({
      initial: {
        public: () => ({}),
        private: () => ({}),
        hidden: () => ({}),
      },
      initialPhase: "play",
      phases: {
        play: play.define({
          kind: "player",
          initialState: () => ({}),
          enter({ tx, event }) {
            if (event === "initialize") {
              const first = tx.q.player.order()[0];
              if (first) tx.setActivePlayers([first]);
            }
          },
          interactions: {
            rollAndPlace: play.interaction({
              inputs: {
                dieId: play.inputs.form.choice({
                  choices: [
                    { value: "die-1", label: "Die 1" },
                    { value: "die-2", label: "Die 2" },
                  ],
                  defaultValue: "die-1",
                }),
                slotId: play.inputs.form.choice({
                  choices: [
                    { value: "dice-5-a", label: "Slot A" },
                    { value: "dice-5-b", label: "Slot B" },
                    { value: "buffs", label: "Buffs" },
                  ],
                  defaultValue: "dice-5-a",
                }),
              },
              reduce({ tx, input }) {
                const dieId = contract.ids.dieId.parse(input.params.dieId);
                tx.roll(dieId);
                tx.moveComponentToZone({
                  componentId: dieId,
                  to: {
                    zoneId: "card-slots",
                    hostId: cardSlotHostId("goblin", input.params.slotId),
                  },
                });
              },
            }),
            setDie: play.interaction({
              inputs: {
                value: play.inputs.form.number({ min: 1, max: 6 }),
              },
              reduce({ tx, input }) {
                tx.setDieValue({
                  dieId: contract.ids.dieId.parse("die-1"),
                  value: input.params.value,
                });
              },
            }),
            placePiece: play.interaction({
              inputs: {
                slotId: play.inputs.form.choice({
                  choices: [
                    { value: "dice-5-a", label: "Slot A" },
                    { value: "dice-5-b", label: "Slot B" },
                    { value: "buffs", label: "Buffs" },
                  ],
                  defaultValue: "dice-5-a",
                }),
              },
              reduce({ tx, input }) {
                tx.moveComponentToZone({
                  componentId: contract.ids.pieceId.parse("wound-1"),
                  to: {
                    zoneId: "card-slots",
                    hostId: cardSlotHostId("goblin", input.params.slotId),
                  },
                });
              },
            }),
            attachCard: play.interaction({
              inputs: {
                cardId: play.inputs.form.choice({
                  choices: [
                    { value: "potion", label: "Potion" },
                    { value: "goblin", label: "Goblin" },
                  ],
                  defaultValue: "potion",
                }),
              },
              reduce({ tx, input }) {
                tx.moveComponentToZone({
                  componentId: contract.ids.cardId.parse(input.params.cardId),
                  to: {
                    zoneId: "card-slots",
                    hostId: cardSlotHostId("goblin", "buffs"),
                  },
                });
              },
            }),
            hideGoblin: play.interaction({
              inputs: {},
              reduce({ tx }) {
                tx.moveComponentToZone({
                  componentId: contract.ids.cardId.parse("goblin"),
                  to: { zoneId: "deck", hostId: "table" },
                });
              },
            }),
          },
        }),
      },
      view: model.view(({ state }) => ({
        dice: state.table.dice,
      })),
    });

    const bundle = createReducerBundle(game);
    const initialized = await bundle.initialize({
      table: materializeManifestTable({
        manifest: parseTopologyManifestJson(manifest),
        playerIds: ["p1"],
        shuffleItems: (items) => [...items],
      }) as RuntimeJson,
      playerIds: ["p1"],
      rngSeed: 42,
    });
    const hostA = cardSlotHostId("goblin", "dice-5-a");
    const hostB = cardSlotHostId("goblin", "dice-5-b");
    const hostBuffs = cardSlotHostId("goblin", "buffs");

    // Only goblin's 3 declared slots are materialized; potion has 0 slots.
    const initialZones = readTable(initialized.state).zones;
    expect(Object.keys(initialZones["card-slots"] ?? {}).sort()).toEqual(
      [hostA, hostB, hostBuffs].sort(),
    );

    const project = (state: typeof initialized.state, version: number) =>
      bundle.project({
        referenceBasis: { sessionId: "s1", version },
        state,
        playerIds: ["p1"],
      });

    const p0 = await project(initialized.state, 0);
    const goblinView = p0.seats.p1?.zones?.table?.table?.cardViewsById?.goblin;
    expect(goblinView?.slots).toHaveLength(3);
    expect(goblinView?.slots?.[0]?.id).toBe("dice-5-a");
    expect(p0.seats.p1?.zones?.["card-slots"]?.[hostA]).toBeDefined();

    const dispatch = async (
      state: typeof initialized.state,
      version: number,
      interactionId: string,
      params: Record<string, RuntimeJson>,
    ) => {
      const basis = {
        sessionId: "s1",
        version,
        actionSetVersion: "v1",
        perspectivePlayerId: "p1",
      };
      return bundle.dispatch({
        referenceBasis: { sessionId: "s1", version },
        state,
        input: {
          kind: "interaction",
          basis,
          playerId: "p1",
          interactionId,
          params,
        },
      });
    };

    // Roll die-1 and place into dice-5-a.
    const r1 = await dispatch(initialized.state, 0, "rollAndPlace", {
      dieId: "die-1",
      slotId: "dice-5-a",
    });
    expect(r1.kind).toBe("accept");
    if (r1.kind !== "accept") return;
    expect(readTable(r1.state).zones["card-slots"]?.[hostA]).toEqual(["die-1"]);
    const die1 = readTable(r1.state).dice["die-1"];
    expect(die1?.value).toBeGreaterThanOrEqual(1);
    expect(die1?.value).toBeLessThanOrEqual(6);

    // Manually set die-1 value to 5.
    const r2 = await dispatch(r1.state, 1, "setDie", { value: 5 });
    expect(r2.kind).toBe("accept");
    if (r2.kind !== "accept") return;
    expect(readTable(r2.state).dice["die-1"]?.value).toBe(5);

    // Capacity 1 rejects placing die-2 into occupied dice-5-a.
    await expect(
      dispatch(r2.state, 2, "rollAndPlace", {
        dieId: "die-2",
        slotId: "dice-5-a",
      }),
    ).rejects.toThrow(/capacity/i);

    // Accepts ["die"] rejects placing a piece into dice-5-a.
    await expect(
      dispatch(r2.state, 2, "placePiece", { slotId: "dice-5-a" }),
    ).rejects.toThrow(/not accepted/i);

    // Accepts ["die", "piece"] allows placing a piece into dice-5-b.
    const r3 = await dispatch(r2.state, 2, "placePiece", {
      slotId: "dice-5-b",
    });
    expect(r3.kind).toBe("accept");
    if (r3.kind !== "accept") return;
    expect(readTable(r3.state).zones["card-slots"]?.[hostB]).toEqual([
      "wound-1",
    ]);

    // Unbounded slot allows attaching another card (potion) onto goblin.
    const r4 = await dispatch(r3.state, 3, "attachCard", {
      cardId: "potion",
    });
    expect(r4.kind).toBe("accept");
    if (r4.kind !== "accept") return;
    expect(readTable(r4.state).zones["card-slots"]?.[hostBuffs]).toEqual([
      "potion",
    ]);

    // Self-containment cycle is rejected.
    await expect(
      dispatch(r4.state, 4, "attachCard", { cardId: "goblin" }),
    ).rejects.toThrow(/Containment cycle/i);

    // Moving goblin to hidden deck conceals its attached card-slots from seat disclosure.
    const r5 = await dispatch(r4.state, 4, "hideGoblin", {});
    expect(r5.kind).toBe("accept");
    if (r5.kind !== "accept") return;
    const p5 = await project(r5.state, 5);
    expect(p5.seats.p1?.zones?.["card-slots"]).toBeUndefined();
  });
});
