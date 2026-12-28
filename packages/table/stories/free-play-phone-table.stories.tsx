import { useEffect, useState } from "react";
import { compileManifest, createGame, z } from "@dreamboard-games/sdk/reducer";
import { localSource, type LocalSource } from "@dreamboard-games/sdk/testing";
import { createTable, type ZoneLayout } from "@dreamboard-games/table";
import {
  applyFreePlaySetup,
  FreePlayCardFace,
  FreePlayLookButton,
  FreePlaySearchButton,
  FreePlaySeat,
  freePlaySlotId,
  freePlayStateSchema,
  freePlayTools,
  freePlayView,
  freePlayZoneProps,
  initialFreePlayState,
} from "@dreamboard-games/table/free-play";
import "@dreamboard-games/table/free-play.css";

const counters = ["energy", "health", "maximum"] as const;
const manifest = compileManifest({
  players: { minPlayers: 2, maxPlayers: 2 },
  zones: [
    { id: "deck", name: "Deck", scope: "perPlayer", visibility: "hidden" },
    {
      id: "discard",
      name: "Discard pile",
      scope: "perPlayer",
      visibility: "public",
    },
    { id: "hand", name: "Hand", scope: "perPlayer", visibility: "ownerOnly" },
    {
      id: "battlefield",
      name: "Battlefield",
      scope: "shared",
      visibility: "public",
    },
    {
      id: "rules",
      name: "Rules reference",
      scope: "shared",
      visibility: "public",
    },
  ],
  resources: [
    { id: "energy", name: "Energy", visibility: "public" },
    { id: "health", name: "Health", visibility: "public" },
    { id: "maximum", name: "Maximum energy", visibility: "public" },
  ],
  cardSets: [
    {
      id: "cards",
      name: "Cards",
      cardSchema: z.object({}),
      defaultHome: { type: "zone", zoneId: "battlefield" },
      cards: [
        {
          id: "warden",
          name: "Flame Warden",
          cardType: "card",
          count: 18,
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
const zones = { zones: manifest.literals.zoneIds };
const decks = { zones: ["deck"] as const };
const definition = model.assemble({
  initial: { hidden: initialFreePlayState },
  phases: {
    play: play.define({
      kind: "player",
      enter({ tx, q }) {
        applyFreePlaySetup(tx, {
          counters: { energy: 0, health: 15, maximum: 1 },
        });
        for (const playerId of q.player.order())
          for (const [zoneId, count] of [
            ["hand", 5],
            ["deck", 4],
          ] as const)
            tx.deal({
              from: { zoneId: "battlefield" },
              to: { zoneId, hostId: playerId },
              count,
            });
        tx.setActivePlayers(q.player.order());
      },
      interactions: {
        draw: tools.draw(zones),
        move: tools.move(zones),
        shuffle: tools.shuffle(decks),
        lookAtTop: tools.lookAtTop(decks),
        searchDeck: tools.searchDeck(decks),
        increaseCounter: tools.increaseCounter({ counters }),
        decreaseCounter: tools.decreaseCounter({ counters }),
      },
    }),
  },
  view: model.view(freePlayView),
});
const table = createTable<typeof definition>();
const layout = {
  deck: { display: "pile" },
  discard: { display: "pile" },
  hand: { display: "hand" },
  battlefield: { display: "row", size: "wide" },
  rules: { display: "reference" },
} satisfies Record<string, ZoneLayout>;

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
          style={{
            minHeight: "2.75rem",
            paddingInline: "1.25rem",
            border: 0,
            borderRadius: "var(--radius-control)",
            background: "var(--turn)",
            color: "#2b1a10",
            fontSize: "0.9375rem",
            fontWeight: 800,
          }}
        >
          End turn
        </button>
      }
      renderZone={(zone, hostId) => (
        <table.TableZone
          zone={zone}
          hostId={hostId}
          {...freePlayZoneProps(zone, hostId, {
            move: "play.move",
            shuffle: "play.shuffle",
          })}
          renderCard={(card, state, cardLayout) => (
            <FreePlayCardFace
              card={card}
              state={state}
              layout={cardLayout}
              view={game.view}
            />
          )}
          draw={
            zone.id === "deck" && game.me
              ? {
                  interaction: "play.draw",
                  destinationZoneId: "hand",
                  destinationHostId: game.me.id,
                  params: {
                    source: freePlaySlotId(zone.id, hostId),
                    destination: freePlaySlotId("hand", game.me.id),
                  },
                  menu: (
                    <>
                      <FreePlayLookButton
                        interaction="play.lookAtTop"
                        source={zone.id}
                      />
                      <FreePlaySearchButton
                        interaction="play.searchDeck"
                        source={zone.id}
                      />
                    </>
                  ),
                }
              : undefined
          }
        />
      )}
    />
  );
}

function Example() {
  const [source, setSource] = useState<LocalSource<typeof definition>>();
  useEffect(() => {
    let cancelled = false;
    let created: LocalSource<typeof definition> | undefined;
    void localSource(definition, { players: 2, seed: 3 }).then((value) => {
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
  }, []);
  if (!source) return <p>Loading…</p>;
  return (
    <table.GameProvider source={source}>
      <Board />
    </table.GameProvider>
  );
}

/** A two-player card battler: piles, counters and turn controls beside a hand. */
export default {
  title: "Table/Free Play phone table",
  component: Example,
  parameters: { layout: "fullscreen" },
};
export const CardBattler = {};
