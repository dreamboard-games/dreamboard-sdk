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
  describeFreePlayMove,
  FreePlayCardFace,
  FreePlayDealButton,
  FreePlaySeat,
  FreePlaySelectionBar,
  freePlayCopyCards,
  freePlaySlotId,
  freePlayStateSchema,
  freePlayTools,
  freePlayView,
  freePlayZoneProps,
  initialFreePlayState,
} from "@dreamboard-games/table/free-play";
import "@dreamboard-games/table/free-play.css";

const manifest = compileManifest({
  players: { minPlayers: 2, maxPlayers: 2 },
  zones: [
    { id: "deck", name: "North Stack", scope: "shared", visibility: "hidden" },
    {
      id: "hand",
      name: "Travel Cards",
      scope: "perPlayer",
      visibility: "ownerOnly",
    },
    {
      id: "reserve",
      name: "Reserve",
      scope: "perPlayer",
      visibility: "ownerOnly",
    },
    { id: "row", name: "Neon Dock", scope: "shared", visibility: "public" },
    { id: "market", name: "Depot", scope: "shared", visibility: "public" },
  ],
  cardSets: [
    {
      id: "cards",
      name: "City",
      defaultHome: { type: "zone", zoneId: "deck" },
      cards: [
        {
          id: "station",
          name: "Silver Station",
          cardType: "card",
          count: 8,
          properties: {},
        },
      ],
      cardSchema: z.object({}),
    },
    { ...freePlayCopyCards, cardSchema: z.object({}) },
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
const definition = model.assemble({
  initial: { hidden: initialFreePlayState },
  phases: {
    play: play.define({
      kind: "player",
      enter({ tx, q }) {
        tx.setActivePlayers(q.player.order());
      },
      interactions: {
        take: tools.draw(zones),
        deal: tools.deal({ from: ["deck"], to: "hand" }),
        move: tools.move(zones),
        flip: tools.flip(zones),
        rotateLeft: tools.rotateLeft(zones),
        rotateRight: tools.rotateRight(zones),
        sendToBack: tools.sendToBack(zones),
        addDamage: tools.addDamage(zones),
        removeDamage: tools.removeDamage(zones),
        addCounter: tools.addCounter(zones),
        removeCounter: tools.removeCounter(zones),
        createCopy: tools.createCopy(zones),
        removeCopy: tools.removeCopy(zones),
        reveal: play.interaction({
          presentation: { label: "Flip" },
          inputs: { cardId: play.inputs.card({ from: ["hand"] }) },
          reduce() {},
        }),
      },
    }),
  },
  view: model.view(freePlayView),
});
const table = createTable<typeof definition>();
const layout = {
  deck: { display: "pile" },
  hand: { display: "hand" },
  reserve: { display: "hand" },
  row: { display: "row" },
  market: { display: "row", section: "Market" },
} satisfies Record<string, ZoneLayout>;
const freePlayActions = {
  "play.take": "draw",
  "play.move": "move",
  "play.flip": "flip",
  "play.rotateLeft": "rotateLeft",
  "play.rotateRight": "rotateRight",
  "play.sendToBack": "sendToBack",
  "play.addDamage": "addDamage",
  "play.removeDamage": "removeDamage",
  "play.addCounter": "addCounter",
  "play.removeCounter": "removeCounter",
  "play.createCopy": "createCopy",
  "play.removeCopy": "removeCopy",
} as const;

function Board({ locale }: { locale?: TableLocale }) {
  const game = table.useGame();
  return (
    <table.GameTable
      className="db-free-play"
      layout={layout}
      status={describeFreePlayMove(game.view, game.players.getAll(), locale)}
      renderPlayer={(player) => (
        <FreePlaySeat player={player} view={game.view} layout={layout} />
      )}
      footer={<FreePlaySelectionBar />}
      renderZone={(zone, hostId) => (
        <table.TableZone
          zone={zone}
          hostId={hostId}
          {...freePlayZoneProps(zone, hostId, { move: "play.move" })}
          renderCard={(card, state, layout) => (
            <FreePlayCardFace
              card={card}
              state={state}
              layout={layout}
              view={game.view}
            />
          )}
          draw={
            zone.id === "deck" && game.me
              ? {
                  interaction: "play.take",
                  destinationZoneId: "hand",
                  destinationHostId: game.me.id,
                  params: {
                    source: freePlaySlotId(zone.id, hostId),
                    destination: freePlaySlotId("hand", game.me.id),
                  },
                  menu: (
                    <FreePlayDealButton interaction="play.deal" source="deck" />
                  ),
                }
              : undefined
          }
        />
      )}
    />
  );
}

function Example({ locale }: { locale?: TableLocale }) {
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
  const board = (
    <table.GameProvider source={source}>
      <Board locale={locale} />
    </table.GameProvider>
  );
  return locale ? (
    <TableLocaleProvider locale={locale} freePlayActions={freePlayActions}>
      {board}
    </TableLocaleProvider>
  ) : (
    board
  );
}

export default {
  title: "Table/Free Play locales",
  component: Example,
  parameters: { layout: "fullscreen" },
};
export const EnglishDefault = {};
export const Japanese = { args: { locale: "ja" } };
