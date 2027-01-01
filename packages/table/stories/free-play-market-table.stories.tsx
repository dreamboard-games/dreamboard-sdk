import { useEffect, useState } from "react";
import { compileManifest, createGame, z } from "@dreamboard-games/sdk/reducer";
import { localSource, type LocalSource } from "@dreamboard-games/sdk/testing";
import { createTable, type ZoneLayout } from "@dreamboard-games/table";
import {
  applyFreePlaySetup,
  FreePlayCardFace,
  FreePlaySeat,
  freePlayStateSchema,
  freePlayTools,
  freePlayView,
  freePlayZoneProps,
  initialFreePlayState,
} from "@dreamboard-games/table/free-play";
import "@dreamboard-games/table/free-play.css";

const pile = <const Id extends string, const Name extends string>(
  id: Id,
  name: Name,
) => ({ id, name, scope: "shared", visibility: "public" }) as const;
const market = [
  pile("supply-01", "Angry Tree"),
  pile("supply-02", "Autumn Walk"),
  pile("supply-03", "Broom Flight"),
  pile("supply-04", "Dragon Banker"),
  pile("supply-05", "Gather Supplies"),
  pile("supply-06", "Magic Lantern"),
  pile("supply-07", "Master's Workshop"),
  pile("supply-08", "Potion Making"),
  pile("supply-09", "Rainy Day"),
  pile("supply-10", "Reading Nook"),
  pile("supply-11", "Smelly Bin"),
  pile("supply-12", "Trash"),
] as const;
const manifest = compileManifest({
  players: { minPlayers: 2, maxPlayers: 4 },
  zones: [
    ...market,
    { id: "deck", name: "Deck", scope: "perPlayer", visibility: "hidden" },
    { id: "hand", name: "Hand", scope: "perPlayer", visibility: "ownerOnly" },
    { id: "play", name: "In play", scope: "perPlayer", visibility: "public" },
    {
      id: "discard",
      name: "Discard pile",
      scope: "perPlayer",
      visibility: "public",
    },
    { id: "rules", name: "Rules", scope: "shared", visibility: "public" },
  ],
  resources: [{ id: "coins", name: "Coins", visibility: "public" }],
  cardSets: [
    {
      id: "cards",
      name: "Cards",
      cardSchema: z.object({}),
      defaultHome: { type: "zone", zoneId: "supply-12" },
      cards: [
        {
          id: "treasure",
          name: "Found Treasure",
          cardType: "card",
          count: 100,
          properties: {},
        },
        {
          id: "rules",
          name: "Rules",
          cardType: "card",
          count: 1,
          home: { type: "zone", zoneId: "rules" },
          properties: {},
        },
      ],
    },
  ],
});
const model = createGame({
  manifest,
  phases: { play: z.object({}) },
  state: {
    public: z.object({}),
    private: z.object({}),
    hidden: freePlayStateSchema(manifest),
  },
});
const play = model.phase("play");
const tools = freePlayTools(play);
const definition = model.assemble({
  initial: { hidden: initialFreePlayState },
  phases: {
    play: play.define({
      kind: "player",
      enter({ tx, q }) {
        applyFreePlaySetup(tx, { counters: { coins: 0 } });
        for (const { id } of market.slice(0, -1))
          tx.deal({
            from: { zoneId: "supply-12" },
            to: { zoneId: id },
            count: 5,
          });
        for (const playerId of q.player.order())
          for (const zoneId of ["hand", "deck"] as const)
            tx.deal({
              from: { zoneId: "supply-12" },
              to: { zoneId, hostId: playerId },
              count: 5,
            });
        tx.setActivePlayers([q.player.order()[0]]);
      },
      interactions: {
        move: tools.move({ zones: manifest.literals.zoneIds }),
        increaseCounter: tools.increaseCounter({ counters: ["coins"] }),
        decreaseCounter: tools.decreaseCounter({ counters: ["coins"] }),
        endTurn: play.interaction({
          presentation: { label: "End turn" },
          inputs: {},
          reduce({ tx }) {
            tx.advanceActivePlayer();
          },
        }),
      },
    }),
  },
  view: model.view(freePlayView),
});
const table = createTable<typeof definition>();
const layout: Record<string, ZoneLayout> = {
  ...Object.fromEntries(
    market.map(({ id }, index) => [
      id,
      { display: "pile", size: "compact", newRow: index === 6 },
    ]),
  ),
  deck: { display: "pile", size: "compact" },
  hand: { display: "hand" },
  play: { display: "row", size: "wide", prominence: "primary" },
  discard: { display: "pile", size: "compact" },
  rules: { display: "reference" },
};

function Board() {
  const game = table.useGame();
  return (
    <table.GameTable
      className="db-free-play"
      layout={layout}
      renderPlayer={(player) => (
        <FreePlaySeat player={player} view={game.view} layout={layout} />
      )}
      turn={
        <button
          type="button"
          {...game.interactions.find("play.endTurn")?.getSubmitProps()}
        >
          End turn
        </button>
      }
      renderZone={(zone, hostId) => (
        <table.TableZone
          zone={zone}
          hostId={hostId}
          {...freePlayZoneProps(zone, hostId, { move: "play.move" })}
          renderCard={(card, state, cardLayout) => (
            <FreePlayCardFace
              card={card}
              state={state}
              layout={cardLayout}
              view={game.view}
            />
          )}
        />
      )}
    />
  );
}

function Example({ players }: { readonly players: number }) {
  const [source, setSource] = useState<LocalSource<typeof definition>>();
  useEffect(() => {
    let cancelled = false;
    let created: LocalSource<typeof definition> | undefined;
    void localSource(definition, { players, seed: 3 }).then((value) => {
      if (cancelled) value.dispose();
      else {
        created = value;
        setSource(value);
      }
    });
    return () => {
      cancelled = true;
      created?.dispose();
    };
  }, [players]);
  if (!source) return <p>Loading…</p>;
  return (
    <table.GameProvider source={source}>
      <Board />
    </table.GameProvider>
  );
}

/** A deck-builder: twelve shared piles between two play rows, with no scrolling. */
export default {
  title: "Table/Free Play market table",
  component: Example,
  parameters: { layout: "fullscreen" },
};
export const TwoPlayers = { args: { players: 2 } };
export const FourPlayers = { args: { players: 4 } };
