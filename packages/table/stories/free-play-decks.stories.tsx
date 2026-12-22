import { useEffect, useState } from "react";
import { compileManifest, createGame, z } from "@dreamboard-games/sdk/reducer";
import { localSource, type LocalSource } from "@dreamboard-games/sdk/testing";
import {
  createTable,
  TableLocaleProvider,
  type TableLocale,
  type ZoneLayout,
} from "@dreamboard-games/table";
import {
  applyFreePlaySetup,
  describeFreePlayMove,
  FreePlayCardFace,
  FreePlayLookButton,
  FreePlayLookDialog,
  FreePlaySearchButton,
  FreePlaySeat,
  FreePlaySelectionBar,
  freePlaySlotId,
  freePlayStateSchema,
  freePlayTools,
  freePlayView,
  freePlayZoneProps,
  initialFreePlayState,
} from "@dreamboard-games/table/free-play";
import "@dreamboard-games/table/free-play.css";

const names = [
  "Ash Warden",
  "Birch Scout",
  "Cedar Sage",
  "Dune Fox",
  "Ember Moth",
  "Fern Giant",
  "Gale Harrier",
  "Hollow Stag",
];
const manifest = compileManifest({
  players: { minPlayers: 2, maxPlayers: 2 },
  zones: [
    { id: "deck", name: "Deck", scope: "shared", visibility: "hidden" },
    { id: "discard", name: "Discard", scope: "shared", visibility: "public" },
    { id: "hand", name: "Hand", scope: "perPlayer", visibility: "ownerOnly" },
  ],
  cardSets: [
    {
      id: "cards",
      name: "Cards",
      cardSchema: z.object({}),
      defaultHome: { type: "zone", zoneId: "deck" },
      cards: names.map((name) => ({
        id: name.toLowerCase().replace(" ", "-"),
        cardType: "card",
        name,
        count: 1,
        properties: {},
      })),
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
        applyFreePlaySetup(tx, { shuffle: ["deck"] });
        tx.setActivePlayers(q.player.order());
      },
      interactions: {
        draw: tools.draw(zones),
        move: tools.move({ ...zones, piles: ["deck", "discard"] }),
        shuffle: tools.shuffle(decks),
        lookAtTop: tools.lookAtTop(decks),
        placeLookedCard: tools.placeLookedCard({ discard: "discard" }),
        finishLooking: tools.finishLooking(),
        searchDeck: tools.searchDeck(decks),
        takeSearchedCard: tools.takeSearchedCard({ to: "hand" }),
        finishSearching: tools.finishSearching(),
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
} satisfies Record<string, ZoneLayout>;
const freePlayActions = {
  "play.draw": "draw",
  "play.move": "move",
  "play.shuffle": "shuffle",
  "play.lookAtTop": "lookAtTop",
  "play.placeLookedCard": "placeLookedCard",
  "play.finishLooking": "finishLooking",
  "play.searchDeck": "searchDeck",
  "play.takeSearchedCard": "takeSearchedCard",
  "play.finishSearching": "finishSearching",
} as const;

function Board({ locale }: { locale: TableLocale }) {
  const game = table.useGame();
  return (
    <>
      <table.GameTable
        className="db-free-play"
        layout={layout}
        status={describeFreePlayMove(game.view, game.players.getAll(), locale)}
        renderPlayer={(player) => (
          <FreePlaySeat player={player} view={game.view} layout={layout} />
        )}
        footer={
          <>
            <FreePlaySelectionBar />
            <FreePlayLookDialog />
          </>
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
            shuffle={
              zone.id === "deck"
                ? {
                    interaction: "play.shuffle",
                    params: { slot: freePlaySlotId(zone.id, hostId) },
                  }
                : undefined
            }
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
                          source="deck"
                        />
                        <FreePlaySearchButton
                          interaction="play.searchDeck"
                          source="deck"
                        />
                      </>
                    ),
                  }
                : undefined
            }
          />
        )}
      />
    </>
  );
}

/** One game seen from either seat: `opponentLooks` starts a look by the other player. */
function Example({
  locale = "en",
  opponentLooks = false,
}: {
  locale?: TableLocale;
  opponentLooks?: boolean;
}) {
  const [source, setSource] = useState<LocalSource<typeof definition>>();
  useEffect(() => {
    let cancelled = false;
    let created: LocalSource<typeof definition> | undefined;
    async function start() {
      const value = await localSource(definition, { players: 2, seed: 3 });
      if (opponentLooks)
        await value.apply({
          actor: { seat: 1 },
          interactionId: "lookAtTop",
          params: { source: freePlaySlotId("deck", "table"), count: 3 },
        });
      if (cancelled) value.dispose();
      else {
        created = value;
        setSource(value);
      }
    }
    void start();
    return () => {
      cancelled = true;
      created?.dispose();
    };
  }, [opponentLooks]);
  if (!source) return <p>Loading…</p>;
  return (
    <TableLocaleProvider locale={locale} freePlayActions={freePlayActions}>
      <table.GameProvider source={source}>
        <Board locale={locale} />
      </table.GameProvider>
    </TableLocaleProvider>
  );
}

export default {
  title: "Table/Free Play decks",
  component: Example,
  parameters: { layout: "fullscreen" },
};
export const Looking = {};
export const LookingJapanese = { args: { locale: "ja" } };
export const OpponentLooks = { args: { opponentLooks: true } };
export const OpponentLooksJapanese = {
  args: { locale: "ja", opponentLooks: true },
};
