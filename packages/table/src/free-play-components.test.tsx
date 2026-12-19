import { TableLocaleProvider } from "./table-locale";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterAll, describe, expect, test, vi } from "vitest";
import {
  compileManifest,
  createGame,
  defineTopologyManifest,
  z,
} from "@dreamboard-games/sdk/reducer";
import { localSource } from "@dreamboard-games/sdk/testing";
import { createTable } from "./index";
import {
  applyFreePlaySetup,
  freePlayCardSlotTargetId,
  freePlayComponentTools,
  freePlaySlotId,
  freePlayStateSchema,
  freePlayTools,
  freePlayView,
  freePlayZoneProps,
  FreePlayCardFace,
  FreePlayComponentsProvider,
  FreePlayPlayerTray,
  FreePlaySeat,
  FreePlayTableTray,
  initialFreePlayState,
  type FreePlayView,
} from "./free-play";

vi.hoisted(async () => {
  const { GlobalRegistrator } = await import("@happy-dom/global-registrator");
  GlobalRegistrator.register();
  Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
});
afterAll(async () => {
  const { GlobalRegistrator } = await import("@happy-dom/global-registrator");
  await GlobalRegistrator.unregister();
  Reflect.deleteProperty(globalThis, "IS_REACT_ACT_ENVIRONMENT");
});

function buildFreePlayDiceGame(privateZone?: "deck" | "reserve") {
  const manifest = defineTopologyManifest({
    players: { minPlayers: 1, maxPlayers: 2 },
    cardSets: [
      {
        id: "monsters",
        name: "Monsters",
        cardSchema: z.object({}),
        defaultHome: { type: "zone", zoneId: "table" },
        cards: [
          {
            id: "goblin",
            name: "Attack of Goblins",
            count: 1,
            cardType: "monsters",
            properties: {},
            slots: [
              {
                id: "dice-5",
                name: "Dice 5",
                rect: { x: 0.14, y: 0.72, width: 0.2, height: 0.15 },
                rotation: 15,
                accepts: ["die"],
                capacity: 1,
              },
              {
                id: "damage",
                name: "Damage",
                rect: { x: 0.4, y: 0.72, width: 0.2, height: 0.15 },
                accepts: ["piece"],
              },
            ],
          },
        ],
      },
    ],
    dieTypes: [
      {
        id: "hero-d6",
        name: "Hero d6",
        sides: 6,
        fieldsSchema: z.object({ color: z.string().optional() }),
      },
    ],
    dieSeeds: [
      {
        id: "hero-d6",
        typeId: "hero-d6",
        count: 2,
        home: { type: "zone", zoneId: "dice-tray" },
        fields: { color: "#2563eb" },
      },
    ],
    pieceTypes: [
      {
        id: "wound",
        name: "Wound",
        fieldsSchema: z.object({
          icon: z.string().optional(),
          color: z.string().optional(),
        }),
      },
    ],
    pieceSeeds: [
      {
        id: "wound",
        typeId: "wound",
        count: 1,
        home: { type: "zone", zoneId: "token-tray" },
        fields: { icon: "♥", color: "#dc2626" },
      },
    ],
    zones: [
      { id: "deck", name: "Deck", scope: "shared", visibility: "hidden" },
      {
        id: "reserve",
        name: "Reserve",
        scope: "perPlayer",
        visibility: "ownerOnly",
      },
      { id: "table", name: "Table", scope: "shared", visibility: "public" },
      { id: "discard", name: "Discard", scope: "shared", visibility: "public" },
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
        attachedTo: { cardSet: "monsters" },
        visibility: "public",
      },
    ],
  });

  const layout = {
    deck: { display: "pile" as const },
    table: { display: "row" as const },
    discard: { display: "pile" as const },
    "dice-tray": { display: "tray" as const },
    "token-tray": { display: "tray" as const },
  };
  const contract = compileManifest(manifest);
  const model = createGame({
    manifest: contract,
    state: {
      public: z.object({}),
      private: z.object({}),
      hidden: freePlayStateSchema(contract),
    },
    phases: { play: z.object({}) },
    errors: {},
  });
  const play = model.phase("play");
  const tools = freePlayTools(play);
  const zones = ["deck", "table", "discard"] as const;
  const game = model.assemble({
    initial: {
      public: () => ({}),
      private: () => ({}),
      hidden: initialFreePlayState,
    },
    initialPhase: "play",
    phases: {
      play: play.define({
        kind: "player",
        initialState: () => ({}),
        enter(context) {
          if (context.event === "initialize") {
            const dieId = contract.ids.dieId.parse("hero-d6-1");
            if (privateZone) context.tx.setDieValue({ dieId, value: 5 });
            applyFreePlaySetup(context.tx, {});
            const first = context.tx.q.player.order()[0];
            if (first) context.tx.setActivePlayers([first]);
            if (privateZone && first) {
              for (const componentId of [
                dieId,
                contract.ids.pieceId.parse("wound"),
              ]) {
                if (privateZone === "deck") {
                  context.tx.moveComponentToZone({
                    componentId,
                    to: { zoneId: "deck" },
                  });
                } else {
                  context.tx.moveComponentToZone({
                    componentId,
                    to: { zoneId: "reserve", hostId: first },
                  });
                }
              }
            }
          }
        },
        interactions: {
          move: tools.move({ zones, piles: ["deck", "discard"] }),
          ...freePlayComponentTools(play),
        },
      }),
    },
    view: model.view((context) => ({
      ...freePlayView(context),
      layout,
    })),
  });
  return { game, layout };
}

async function flush() {
  await act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 25));
  });
}

describe("Free Play dice, tokens, and card play slots", () => {
  test("opening faces come from the game seed and agree across seats", async () => {
    const { game } = buildFreePlayDiceGame();
    const opening = async (seed: number) => {
      const source = await localSource(game, { players: 2, seed });
      try {
        const faces = () =>
          (source.inspect().frame.view as FreePlayView).dice?.map(
            (die) => die.value,
          );
        const values = faces();
        source.switchSeat("player-2");
        expect(faces()).toEqual(values);
        return values;
      } finally {
        source.dispose();
      }
    };
    const first = await opening(7);
    expect(await opening(7)).toEqual(first);
    expect(await opening(42)).not.toEqual(first);
  });

  test.each(["deck", "reserve"] as const)(
    "filters dice and tokens in %s by seat, including action choices",
    async (zone) => {
      const { game } = buildFreePlayDiceGame(zone);
      const source = await localSource(game, { players: 2, seed: 7 });
      try {
        const view = () => source.inspect().frame.view as FreePlayView;
        if (zone === "reserve") {
          expect(view().dice).toContainEqual(
            expect.objectContaining({ id: "hero-d6-1", value: 5 }),
          );
          expect(view().tokens?.map((token) => token.id)).toEqual(["wound"]);
        } else {
          expect(view().dice?.map((die) => die.id)).toEqual(["hero-d6-2"]);
          expect(view().tokens).toBeUndefined();
          expect(
            await source.submit("rollDie", { dieId: "hero-d6-1" }),
          ).toMatchObject({ accepted: false });
          expect(
            await source.submit("setDieValue", {
              dieId: "hero-d6-1",
              value: 4,
            }),
          ).toMatchObject({ accepted: false });
          expect(
            await source.submit("placeComponent", {
              componentId: "wound",
              target: freePlayCardSlotTargetId(
                "card-slots",
                "goblin",
                "damage",
              ),
            }),
          ).toMatchObject({ accepted: false });
          expect(
            await source.submit("rollTray", {
              tray: freePlaySlotId("deck", "table"),
            }),
          ).toMatchObject({ accepted: false });
        }
        source.switchSeat("player-2");
        expect(view().dice?.map((die) => die.id)).toEqual(["hero-d6-2"]);
        expect(view().tokens).toBeUndefined();
      } finally {
        source.dispose();
      }
    },
  );

  test("rolls dice, places dice and tokens onto card slots, and auto-returns them when host card is discarded", async () => {
    const { game, layout } = buildFreePlayDiceGame();
    const table = createTable<typeof game>();
    const source = await localSource(game, {
      players: 1,
      seed: 7,
    });

    const viewRef: { current: FreePlayView | null } = { current: null };

    function TestApp() {
      const g = table.useGame();
      viewRef.current = g.view;
      return (
        <table.GameTable
          layout={layout}
          tray={<FreePlayTableTray view={g.view} />}
          playerTray={<FreePlayPlayerTray view={g.view} />}
          renderPlayer={(player) => (
            <FreePlaySeat player={player} view={g.view} layout={layout} />
          )}
          renderZone={(zone, hostId) => (
            <table.TableZone
              zone={zone}
              hostId={hostId}
              {...freePlayZoneProps(zone, hostId, { move: "play.move" })}
              renderCard={(card, state, l) => (
                <FreePlayCardFace
                  card={card}
                  state={state}
                  layout={l}
                  view={g.view}
                />
              )}
            />
          )}
        />
      );
    }

    const host = document.createElement("div");
    document.body.appendChild(host);
    const root = createRoot(host);
    try {
      await act(async () => {
        root.render(
          <table.GameProvider source={source}>
            <TestApp />
          </table.GameProvider>,
        );
      });
      await flush();

      const opening = viewRef.current?.dice ?? [];
      expect(opening).toHaveLength(2);
      for (const die of opening) {
        expect(die.value).toBeGreaterThanOrEqual(1);
        expect(die.value).toBeLessThanOrEqual(die.sides);
        expect(die.rollCount).toBe(0);
      }
      expect(host.querySelector('[data-kind="dice"] .db-die-text')).toBeNull();

      // Roll all shared dice from the tray strip.
      const rollBtn = host.querySelector<HTMLButtonElement>(
        'button[aria-label="Roll all dice"]',
      );
      expect(rollBtn?.textContent).toBe("Roll all");
      await act(async () => {
        rollBtn!.click();
      });
      await flush();
      const rolledDice = viewRef.current?.dice ?? [];
      expect(rolledDice).toHaveLength(2);
      expect(
        rolledDice.every((die) => die.value !== null && die.rollCount === 1),
      ).toBe(true);

      // Native keyboard/assistive activation has no preceding pointer events.
      const dieButton = host.querySelector<HTMLButtonElement>(
        '[data-kind="dice"] button.db-die',
      )!;
      const tokenButton = host.querySelector<HTMLButtonElement>(
        'button[aria-label="Wound"]',
      )!;
      for (const button of [dieButton, tokenButton]) {
        button.focus();
        expect(document.activeElement).toBe(button);
        expect(button.getAttribute("aria-pressed")).toBe("false");
        await act(async () => button.click());
        expect(button.getAttribute("aria-pressed")).toBe("true");
        if (button === dieButton) {
          const popover = document.body.querySelector(
            '[aria-label="Adjust Hero d6"]',
          );
          expect(
            popover?.querySelector('[aria-label="Roll Hero d6"]')?.textContent,
          ).toBe("Roll");
          // Popover portals to document.body so the tray layout never shifts.
          expect(
            host.querySelector('[aria-label="Adjust Hero d6"]'),
          ).toBeNull();
        }
        const target = button === dieButton ? "dice-5" : "damage";
        expect(
          host.querySelector<HTMLElement>(`[data-slot-id="${target}"]`)
            ?.tabIndex,
        ).toBe(0);
        await act(async () => button.click());
        expect(button.getAttribute("aria-pressed")).toBe("false");
      }

      // Keyboard hotkeys work on a hovered tray die without clicking it.
      const firstDieItem = host.querySelector<HTMLElement>(
        '[data-kind="dice"] [data-free-play-component-id="hero-d6-1"]',
      )!;
      const beforeHotkeyRollCount =
        viewRef.current?.dice?.find((d) => d.id === "hero-d6-1")?.rollCount ??
        0;
      await act(async () => {
        firstDieItem.dispatchEvent(
          new PointerEvent("pointerover", { bubbles: true }),
        );
      });
      await act(async () => {
        document.dispatchEvent(
          new KeyboardEvent("keydown", { key: "r", bubbles: true }),
        );
      });
      await flush();
      expect(
        viewRef.current?.dice?.find((d) => d.id === "hero-d6-1")?.rollCount,
      ).toBe(beforeHotkeyRollCount + 1);

      const valueBeforeStep =
        viewRef.current?.dice?.find((d) => d.id === "hero-d6-1")?.value ?? 1;
      const stepKey = valueBeforeStep < 6 ? "+" : "-";
      const expectedAfterStep =
        valueBeforeStep < 6 ? valueBeforeStep + 1 : valueBeforeStep - 1;
      await act(async () => {
        document.dispatchEvent(
          new KeyboardEvent("keydown", { key: stepKey, bubbles: true }),
        );
      });
      await flush();
      expect(
        viewRef.current?.dice?.find((d) => d.id === "hero-d6-1")?.value,
      ).toBe(expectedAfterStep);
      await act(async () => {
        firstDieItem.dispatchEvent(
          new PointerEvent("pointerout", { bubbles: true }),
        );
      });

      // Pressing R while dragging a die rolls it mid-air!
      const dragStartRollCount =
        viewRef.current?.dice?.find((d) => d.id === "hero-d6-1")?.rollCount ??
        0;
      await act(async () => {
        firstDieItem.dispatchEvent(
          new PointerEvent("pointerdown", {
            bubbles: true,
            button: 0,
            clientX: 10,
            clientY: 10,
            pointerId: 7,
          }),
        );
        window.dispatchEvent(
          new PointerEvent("pointermove", {
            bubbles: true,
            clientX: 40,
            clientY: 40,
            pointerId: 7,
          }),
        );
      });
      await act(async () => {
        document.dispatchEvent(
          new KeyboardEvent("keydown", { key: "r", bubbles: true }),
        );
      });
      await flush();
      expect(
        viewRef.current?.dice?.find((d) => d.id === "hero-d6-1")?.rollCount,
      ).toBe(dragStartRollCount + 1);
      await act(async () => {
        window.dispatchEvent(
          new PointerEvent("pointercancel", { bubbles: true, pointerId: 7 }),
        );
      });

      // A pointer tap followed by its browser click toggles selection only once.
      async function tap(button: HTMLButtonElement) {
        const pointer = {
          bubbles: true,
          button: 0,
          clientX: 10,
          clientY: 10,
          pointerId: 1,
        };
        await act(async () => {
          button.dispatchEvent(new PointerEvent("pointerdown", pointer));
          button.dispatchEvent(new PointerEvent("pointerup", pointer));
        });
        await act(async () => {
          button.dispatchEvent(
            new MouseEvent("click", { bubbles: true, detail: 1 }),
          );
        });
        expect(button.getAttribute("aria-pressed")).toBe("true");
      }
      await tap(dieButton);
      const diceSlot = host.querySelector<HTMLElement>(
        '[data-slot-id="dice-5"]',
      );
      expect(diceSlot?.dataset.slotCompatible).toBe("true");
      expect(diceSlot?.dataset.slotRotation).toBe("15");
      expect(diceSlot?.style.rotate).toBe("15deg");
      await act(async () => {
        diceSlot!.click();
      });
      await flush();
      expect(
        viewRef.current?.cardSlotContents?.goblin?.["dice-5"]?.occupants,
      ).toEqual([{ kind: "die", id: "hero-d6-1" }]);
      // Placed die leaves a molded empty socket in the tray so tray dimensions stay locked.
      expect(
        host.querySelectorAll('.db-free-play-tray-socket[data-kind="die"]')
          .length,
      ).toBe(1);

      // Clicking a placed die on a card opens its floating menu instead of removing it.
      const placedDie = host.querySelector<HTMLElement>(
        '.db-free-play-slot-die[data-free-play-component-id="hero-d6-1"]',
      )!;
      expect(placedDie).not.toBeNull();
      await act(async () => {
        placedDie.click();
      });
      expect(
        viewRef.current?.cardSlotContents?.goblin?.["dice-5"]?.occupants,
      ).toEqual([{ kind: "die", id: "hero-d6-1" }]);
      // Placed die leaves a molded empty socket in the tray so tray dimensions stay locked.
      expect(
        host.querySelectorAll('.db-free-play-tray-socket[data-kind="die"]')
          .length,
      ).toBe(1);
      const slotPopover = document.body.querySelector(
        '[aria-label="Adjust Hero d6"]',
      )!;
      expect(slotPopover).not.toBeNull();
      const placedBefore =
        viewRef.current?.dice?.find((d) => d.id === "hero-d6-1")?.value ?? 1;
      const adjustBtn = slotPopover.querySelector<HTMLButtonElement>(
        placedBefore < 6
          ? 'button[aria-label="Increase die value"]'
          : 'button[aria-label="Decrease die value"]',
      )!;
      await act(async () => {
        adjustBtn.click();
      });
      await flush();
      expect(
        viewRef.current?.dice?.find((d) => d.id === "hero-d6-1")?.value,
      ).toBe(placedBefore < 6 ? placedBefore + 1 : placedBefore - 1);

      // Clicking a return-ready empty tray socket with real pointerdown/pointerup/click returns the die.
      const returnSocket = host.querySelector<HTMLElement>(
        '.db-free-play-tray-socket[data-return-ready="true"]',
      )!;
      expect(returnSocket).not.toBeNull();
      await act(async () => {
        returnSocket.dispatchEvent(
          new PointerEvent("pointerdown", {
            bubbles: true,
            button: 0,
            pointerId: 9,
          }),
        );
        returnSocket.dispatchEvent(
          new PointerEvent("pointerup", {
            bubbles: true,
            button: 0,
            pointerId: 9,
          }),
        );
        returnSocket.dispatchEvent(
          new MouseEvent("click", { bubbles: true, detail: 1 }),
        );
      });
      await flush();
      expect(
        viewRef.current?.dice?.find((d) => d.id === "hero-d6-1")?.location,
      ).toEqual({ kind: "tray", zoneId: "dice-tray", hostId: "table" });

      // Re-place hero-d6-1 onto the card slot so discard auto-return verifies both die and token.
      const restoredDieButton = host.querySelector<HTMLButtonElement>(
        '[data-free-play-component-id="hero-d6-1"] button.db-die',
      )!;
      await tap(restoredDieButton);
      await act(async () => {
        host.querySelector<HTMLElement>('[data-slot-id="dice-5"]')!.click();
      });
      await flush();
      expect(
        viewRef.current?.cardSlotContents?.goblin?.["dice-5"]?.occupants,
      ).toEqual([{ kind: "die", id: "hero-d6-1" }]);

      await tap(tokenButton);
      const damageSlot = host.querySelector<HTMLElement>(
        '[data-slot-id="damage"]',
      );
      expect(damageSlot?.dataset.slotCompatible).toBe("true");
      await act(async () => {
        damageSlot!.click();
      });
      await flush();
      expect(
        viewRef.current?.cardSlotContents?.goblin?.damage?.occupants,
      ).toEqual([{ kind: "piece", id: "wound" }]);
      // Placed token leaves a molded empty socket in the tray.
      expect(
        host.querySelectorAll('.db-free-play-tray-socket[data-kind="token"]')
          .length,
      ).toBe(1);

      // Discarding the host card returns both components to their trays.
      await act(async () => {
        await source.submit("move", {
          cardIds: ["goblin"],
          destination: freePlaySlotId("discard", "table"),
        });
      });
      await flush();
      expect(
        viewRef.current?.dice?.find((d) => d.id === "hero-d6-1")?.location,
      ).toEqual({ kind: "tray", zoneId: "dice-tray", hostId: "table" });
      expect(
        viewRef.current?.tokens?.find((t) => t.id === "wound")?.location,
      ).toEqual({ kind: "tray", zoneId: "token-tray", hostId: "table" });
    } finally {
      await act(async () => {
        root.unmount();
      });
      source.dispose();
      host.remove();
    }
  });

  test("localizes both the tray and its portalled die controls", async () => {
    const { game } = buildFreePlayDiceGame();
    const { GameProvider, useGame } = createTable<typeof game>();
    const source = await localSource(game, { players: 1, seed: 7 });
    function Tray() {
      const g = useGame();
      return (
        <FreePlayComponentsProvider>
          <FreePlayTableTray view={g.view} />
        </FreePlayComponentsProvider>
      );
    }
    const host = document.createElement("div");
    document.body.append(host);
    const root = createRoot(host);
    try {
      await act(async () =>
        root.render(
          <GameProvider source={source}>
            <TableLocaleProvider locale="ja">
              <Tray />
            </TableLocaleProvider>
          </GameProvider>,
        ),
      );
      expect(
        host.querySelector('[aria-label="ダイスをすべて振る"]')?.textContent,
      ).toBe("すべて振る");
      await act(async () =>
        host.querySelector<HTMLButtonElement>("button.db-die")!.click(),
      );
      const popup = document.querySelector('[aria-label="Hero d6の目を変更"]');
      expect(
        popup?.querySelector('[aria-label="Hero d6を振る"]')?.textContent,
      ).toBe("振る");
      expect(
        popup
          ?.querySelector('[aria-label="ダイスの目を増やす"]')
          ?.getAttribute("title"),
      ).toContain("ダイスの目を増やす");
    } finally {
      await act(async () => root.unmount());
      source.dispose();
      host.remove();
    }
  });

  test("yields R hotkey to a focused pile shortcut when falling back to a selected die", async () => {
    const { game } = buildFreePlayDiceGame();
    const { GameProvider, useGame } = createTable<typeof game>();
    const host = document.createElement("div");
    document.body.append(host);
    const root = createRoot(host);
    const source = await localSource(game, { players: 2, seed: 12 });
    const viewRef: { current: FreePlayView | null } = { current: null };

    function Harness() {
      const g = useGame();
      viewRef.current = g.view;
      return (
        <FreePlayComponentsProvider>
          <FreePlayTableTray view={g.view} />
          <div className="db-card-pile" data-zone-actions-root="true">
            <button type="button" data-testid="pile-focus">
              Deck
            </button>
          </div>
        </FreePlayComponentsProvider>
      );
    }

    try {
      await act(async () => {
        root.render(
          <GameProvider source={source}>
            <Harness />
          </GameProvider>,
        );
      });
      await flush();

      // Select hero-d6-1 so its popover opens (not hovered or dragged).
      const dieBtn = host.querySelector<HTMLButtonElement>(
        '[data-free-play-component-id="hero-d6-1"] button.db-die',
      )!;
      await act(async () => {
        dieBtn.dispatchEvent(
          new PointerEvent("pointerdown", {
            bubbles: true,
            button: 0,
            pointerId: 1,
          }),
        );
        dieBtn.dispatchEvent(
          new PointerEvent("pointerup", {
            bubbles: true,
            button: 0,
            pointerId: 1,
          }),
        );
        dieBtn.dispatchEvent(
          new MouseEvent("click", { bubbles: true, detail: 1 }),
        );
      });
      await flush();
      const rollsBefore =
        viewRef.current?.dice?.find((d) => d.id === "hero-d6-1")?.rollCount ??
        0;

      // Focus inside a deck pile and press R: should yield to the pile shortcut instead of rolling the selected die.
      const pileBtn = host.querySelector<HTMLButtonElement>(
        '[data-testid="pile-focus"]',
      )!;
      pileBtn.focus();
      const pileEvent = new KeyboardEvent("keydown", {
        key: "r",
        bubbles: true,
        cancelable: true,
      });
      await act(async () => {
        pileBtn.dispatchEvent(pileEvent);
      });
      await flush();
      expect(pileEvent.defaultPrevented).toBe(false);
      expect(
        viewRef.current?.dice?.find((d) => d.id === "hero-d6-1")?.rollCount,
      ).toBe(rollsBefore);

      // Pressing R while focus is outside a card/pile zone still rolls the selected die.
      const freeEvent = new KeyboardEvent("keydown", {
        key: "r",
        bubbles: true,
        cancelable: true,
      });
      await act(async () => {
        document.body.dispatchEvent(freeEvent);
      });
      await flush();
      expect(freeEvent.defaultPrevented).toBe(true);
      expect(
        viewRef.current?.dice?.find((d) => d.id === "hero-d6-1")?.rollCount,
      ).toBe(rollsBefore + 1);
    } finally {
      await act(async () => {
        root.unmount();
      });
      source.dispose();
      host.remove();
    }
  });
});
