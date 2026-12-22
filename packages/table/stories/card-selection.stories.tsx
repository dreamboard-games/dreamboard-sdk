import { useEffect, useRef, useState } from "react";
import { z } from "zod";
import { createTable } from "@dreamboard-games/table";
import {
  freePlayStateSchema,
  initialFreePlayState,
  freePlayTools,
  freePlayView,
  FreePlaySelectionBar,
} from "@dreamboard-games/table/free-play";
import "@dreamboard-games/table/free-play.css";
import { cardSelectionFeature, dragFeature } from "@dreamboard-games/sdk";
import {
  createGameHook,
  useMarqueeSelection,
} from "@dreamboard-games/sdk/react";
import {
  compileManifest,
  createGame,
  many,
} from "@dreamboard-games/sdk/reducer";
import { localSource } from "@dreamboard-games/sdk/testing";
const manifest = compileManifest({
  players: { minPlayers: 1, maxPlayers: 1 },
  cardSets: [
    {
      id: "cards",
      name: "Cards",
      cardSchema: z.object({}),
      cards: ["red", "blue", "green"].map((id) => ({
        id,
        cardType: "card",
        name: id,
        count: 1,
        properties: {},
      })),
      defaultHome: { type: "zone", zoneId: "table" },
    },
  ],
  zones: [
    { id: "table", name: "Table", scope: "shared", visibility: "public" },
    { id: "discard", name: "Discard", scope: "shared", visibility: "public" },
  ],
});
const model = createGame({
  manifest,
  phases: { play: z.object({}) },
  state: {
    public: z.object({ moves: z.number() }),
    private: z.object({}),
    hidden: freePlayStateSchema(manifest),
  },
});
const play = model.phase("play");
const manual = freePlayTools(play);
const manualZones = { zones: ["table", "discard"] as const };
const game = model.assemble({
  initial: {
    public: () => ({ moves: 0 }),
    private: () => ({}),
    hidden: () => initialFreePlayState(),
  },
  phases: {
    play: play.define({
      kind: "player",
      initialState: () => ({}),
      enter({ tx, q }) {
        tx.setActivePlayers(q.player.order());
      },
      interactions: {
        move: manual.move(manualZones),
        flip: manual.flip(manualZones),
        exhaust: manual.exhaust(manualZones),
        addDamage: manual.addDamage(manualZones),
        removeDamage: manual.removeDamage(manualZones),
        addCounter: manual.addCounter(manualZones),
        removeCounter: manual.removeCounter(manualZones),
        groupDrop: play.interaction({
          inputs: {
            cards: many(play.inputs.card({ from: ["table"] }), {
              min: 1,
              distinct: true,
            }),
            destination: play.inputs.form.choice({
              choices: [{ value: "discard", label: "Discard" }],
              defaultValue: "discard",
            }),
          },
          reduce({ tx, state, input }) {
            for (const id of input.params.cards)
              tx.moveComponentToZone({
                componentId: id,
                to: { zoneId: input.params.destination },
              });
            tx.patchPublicState({ moves: state.publicState.moves + 1 });
          },
        }),
      },
    }),
  },
  view: model.view((context) => ({
    ...freePlayView(context),
    moves: context.state.publicState.moves,
  })),
});
const { GameProvider, useGame, useCardGesture, useDropArea, useDragOverlay } =
  createGameHook<typeof game>()({
    features(core, context) {
      const selection = cardSelectionFeature(core, context);
      return {
        selection,
        drag: dragFeature(core, context, {
          getSelection: (id) => {
            const ids = selection.root.cardSelection.cardIds;
            return ids.includes(id) ? ids : undefined;
          },
        }),
      };
    },
  });
function Card({ id }: { id: string }) {
  const game = useGame();
  const gesture = useCardGesture(id, {
    drag: { interaction: "play.groupDrop" },
  });
  return (
    <button
      {...gesture.props}
      data-test-card={id}
      aria-pressed={game.cardSelection.cardIds.includes(id)}
      onClick={() => game.cardSelection.toggle(id)}
      style={{
        ...gesture.props.style,
        width: 64,
        height: 90,
        border: "2px solid",
        background: game.cardSelection.cardIds.includes(id) ? "#cde" : "white",
      }}
    >
      {id}
    </button>
  );
}
function Table() {
  const game = useGame();
  const surface = useRef<HTMLDivElement>(null);
  const marquee = useMarqueeSelection({
    enabled: true,
    getCards: () =>
      Array.from(
        surface.current!.querySelectorAll<HTMLElement>("[data-test-card]"),
      ).map((element) => ({ id: element.dataset.testCard!, element })),
    onSelect: (ids, additive) =>
      game.cardSelection.set(
        additive ? [...game.cardSelection.cardIds, ...ids] : ids,
      ),
  });
  const area = useDropArea({
    interaction: "play.groupDrop",
    params: { destination: "discard" },
  });
  const overlay = useDragOverlay();
  return (
    <div style={{ padding: 12 }}>
      <div
        ref={surface}
        {...marquee.props}
        data-testid="selection-area"
        style={{
          display: "flex",
          gap: 12,
          padding: 24,
          border: "1px solid",
          width: 288,
          maxWidth: "100%",
          boxSizing: "border-box",
        }}
      >
        {game.zones
          .get("table", "table")
          .getCards()
          .map((card) => (
            <Card key={card.id} id={card.id} />
          ))}
      </div>
      <div
        {...area.props}
        data-testid="group-drop"
        style={{ height: 100, marginTop: 30, background: "#ddd" }}
      >
        Discard: {game.zones.get("discard", "table").count}
      </div>
      <output data-testid="group-moves">{game.view?.moves}</output>
      <output data-testid="group-selection">
        {game.cardSelection.cardIds.length}
      </output>
      {marquee.bounds && (
        <div
          data-testid="marquee"
          style={{
            ...marquee.bounds,
            position: "fixed",
            pointerEvents: "none",
            border: "1px solid blue",
          }}
        />
      )}
      {overlay && (
        <div
          ref={overlay.ref}
          data-testid="group-overlay"
          style={{
            position: "fixed",
            pointerEvents: "none",
            background: "#cde",
            padding: 10,
          }}
        >
          {overlay.cardIds.length} cards
        </div>
      )}
    </div>
  );
}
const createSource = () => localSource(game, { players: 1, seed: 3 });
const table = createTable<typeof game>();
function Example({ toolbar = false }: { toolbar?: boolean }) {
  const [source, setSource] = useState<Awaited<
    ReturnType<typeof createSource>
  > | null>(null);
  useEffect(() => {
    let cancelled = false;
    void createSource().then((value) => {
      if (cancelled) value.dispose();
      else setSource(value);
    });
    return () => {
      cancelled = true;
    };
  }, []);
  if (toolbar && source)
    return (
      <table.GameProvider source={source}>
        <table.GameTable
          cardActionsLayout="toolbar"
          renderZone={(zone, hostId) => (
            <table.TableZone zone={zone} hostId={hostId} selectable />
          )}
          footer={<FreePlaySelectionBar />}
        />
      </table.GameProvider>
    );
  return source ? (
    <GameProvider source={source}>
      <Table />
    </GameProvider>
  ) : (
    <div>Loading…</div>
  );
}
export default { title: "Card selection", component: Example };
export const MarqueeAndGroupDrop = {};
export const SelectionToolbar = {
  args: { toolbar: true },
  parameters: { layout: "fullscreen" },
};
