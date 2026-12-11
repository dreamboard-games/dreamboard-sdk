import { z } from "zod";
import { createGame } from "../../authoring/game";
import { many } from "../../inputs/many";
import { compileManifest } from "../../manifest/compiler";
import { SeatTileRefSchema } from "../../../shared/domain/seat-reference";

const cardIds = ["ace", "two", "three", "four"] as const;

const manifest = compileManifest({
  players: { minPlayers: 1, maxPlayers: 2 },
  cardSets: [
    {
      id: "cards",
      name: "Cards",
      cardSchema: z.object({}),
      defaultHome: { type: "detached" },
      cards: cardIds.map((id) => ({
        id,
        name: id,
        cardType: "standard",
        count: 1,
        properties: {},
      })),
    },
  ],
  zones: [
    {
      id: "hand",
      name: "Hand",
      scope: "perPlayer",
      visibility: "ownerOnly",
      allowedCardSetIds: ["cards"],
    },
  ],
});

const state = z.object({});
const authoring = createGame({
  manifest,
  state: { public: state, private: state, hidden: state },
  phases: { play: state, passing: state },
});
const play = authoring.phase("play");
const passing = authoring.phase("passing");

const handCard = play.inputs.card({ from: ["hand"] });
const noop = () => undefined;
export const playerView = {
  shield: 3,
  hand: cardIds.map((id, index) => ({
    id: manifest.ids.cardId.parse(id),
    rank: index + 1,
  })),
};
const view = authoring.view(() => playerView);

const playPhase = play.define({
  kind: "player",
  initialState: () => ({}),
  interactions: {
    choose: play.interaction({
      inputs: { selectedCardId: handCard },
      reduce: noop,
    }),
    end: play.interaction({ inputs: {}, reduce: noop }),
    malformed: play.interaction({
      inputs: { cardIds: handCard },
      reduce: noop,
    }),
    reserved: play.interaction({
      inputs: { viewId: handCard },
      reduce: noop,
    }),
    staged: play.interaction({
      steps: play.steps().input("cardId", handCard),
      reduce: noop,
    }),
    multi: play.interaction({
      inputs: { cardId: handCard, otherCardId: handCard },
      reduce: noop,
    }),
    form: play.interaction({
      inputs: {
        cardId: play.inputs.form.choice({
          choices: [
            { value: "ace" as const, label: "Ace" },
            { value: "two" as const, label: "Two" },
          ],
          defaultValue: "ace" as const,
        }),
      },
      reduce: noop,
    }),
    choiceList: play.interaction({
      inputs: {
        suits: play.inputs.form.choiceList({
          choices: [
            { value: "hearts" as const, label: "Hearts" },
            { value: "spades" as const, label: "Spades" },
            { value: "clubs" as const, label: "Clubs" },
          ],
          min: 1,
          max: 2,
        }),
      },
      reduce: noop,
    }),
    wager: play.interaction({
      inputs: {
        amount: play.inputs.form.number({ min: 0, max: 6, step: 2 }),
      },
      reduce: noop,
    }),
    resourceForm: play.interaction({
      inputs: {
        offer: play.inputs.form.resourceMap({
          resources: [{ resourceId: "gold", max: 3 }],
        }),
      },
      reduce: noop,
    }),
    repeated: play.interaction({
      inputs: {
        cardIds: many(handCard, {
          count: 2,
        }),
      },
      reduce: noop,
    }),
    variable: play.interaction({
      inputs: {
        cardIds: many(handCard, {
          min: 1,
          max: 2,
          distinct: true,
        }),
      },
      reduce: noop,
    }),
  },
});
export const game = authoring.assemble({
  view,
  phases: {
    play: playPhase,
    passing: passing.define({
      kind: "simultaneousPlayer",
      actors: ({ q }) => q.player.order(),
      initialState: () => ({}),
      submit: {
        inputs: {
          cardIds: many(passing.inputs.card({ from: ["hand"] }), {
            count: 3,
            distinct: true,
          }),
        },
      },
      resolve: noop,
    }),
  },
});

export const stagedGame = authoring.assemble({
  view,
  phases: {
    play: playPhase,
    passing: passing.define({
      kind: "simultaneousPlayer",
      actors: ({ q }) => q.player.order(),
      initialState: () => ({}),
      submit: {
        steps: passing
          .steps()
          .input("cardId", passing.inputs.card({ from: ["hand"] })),
      },
      resolve: noop,
    }),
  },
});

const boardManifest = compileManifest({
  players: { minPlayers: 1, maxPlayers: 2 },
  cardSets: [],
  zones: [{ id: "bag", name: "Bag", scope: "shared", visibility: "public" }],
  boards: [
    {
      id: "frontier",
      name: "Frontier",
      layout: "hex",
      scope: "shared",
    },
    {
      id: "grid",
      name: "Grid",
      layout: "square",
      scope: "shared",
    },
    {
      id: "mat",
      name: "Player Mat",
      layout: "square",
      scope: "perPlayer",
    },
  ],
  tileTypes: [
    {
      id: "terrain",
      name: "Terrain",
      layout: "square",
      cells: [{ id: "center", at: { col: 0, row: 0 } }],
    },
  ],
  tileSeeds: [
    { id: "tile-a", typeId: "terrain", home: { type: "zone", zoneId: "bag" } },
    { id: "tile-b", typeId: "terrain", home: { type: "zone", zoneId: "bag" } },
  ],
});

const boardAuthoring = createGame({
  manifest: boardManifest,
  state: { public: state, private: state, hidden: state },
  phases: { play: state },
});
const boardPlay = boardAuthoring.phase("play");

export const boardTileRefs = [
  SeatTileRefSchema.parse(`tile-ref:sha256:${"a".repeat(64)}`),
  SeatTileRefSchema.parse(`tile-ref:sha256:${"b".repeat(64)}`),
] as const;

export const boardPlayerView = {
  bonus: 5,
  vertices: [
    { id: "v0", weight: 2 },
    { id: "v1", weight: 9 },
  ],
  edges: [
    { id: "e0", length: 1 },
    { id: "e1", length: 4 },
  ],
  spaces: [
    { id: "s0", yield: 3 },
    { id: "s1", yield: 7 },
  ],
  playerSpaces: [
    { boardId: "mat:player-1", spaceId: "r0c0", yield: 2 },
    { boardId: "mat:player-1", spaceId: "r0c1", yield: 8 },
  ],
  tiles: [
    { ref: boardTileRefs[0], power: 4 },
    { ref: boardTileRefs[1], power: 10 },
  ],
};

export const boardGame = boardAuthoring.assemble({
  view: boardAuthoring.view(() => boardPlayerView),
  phases: {
    play: boardPlay.define({
      kind: "player",
      initialState: () => ({}),
      interactions: {
        claimVertex: boardPlay.interaction({
          inputs: {
            intersectionId: boardPlay.inputs.board.vertex({
              boardId: "frontier",
            }),
          },
          reduce: noop,
        }),
        claimEdges: boardPlay.interaction({
          inputs: {
            edgeIds: many(
              boardPlay.inputs.board.edge({ boardId: "frontier" }),
              {
                min: 1,
                max: 2,
                distinct: true,
              },
            ),
          },
          reduce: noop,
        }),
        moveBandits: boardPlay.interaction({
          inputs: {
            hexId: boardPlay.inputs.board.space({ boardId: "grid" }),
          },
          reduce: noop,
        }),
        markMat: boardPlay.interaction({
          inputs: {
            spot: boardPlay.inputs.board.playerSpace({ boardId: "mat" }),
          },
          reduce: noop,
        }),
        pickTile: boardPlay.interaction({
          inputs: {
            selected: boardPlay.inputs.tile({ from: ["bag"] }),
          },
          reduce: noop,
        }),
        pickTiles: boardPlay.interaction({
          inputs: {
            tileIds: many(boardPlay.inputs.tile({ from: ["bag"] }), {
              count: 2,
              distinct: true,
            }),
          },
          reduce: noop,
        }),
        pass: boardPlay.interaction({ inputs: {}, reduce: noop }),
      },
    }),
  },
});

export const metadata = {
  id: "test",
  name: "Test",
  description: "Scores the available moves.",
};

export const skips = {
  "play.malformed": "skip",
  "play.reserved": "skip",
  "play.staged": "skip",
  "play.multi": "skip",
  "play.form": "skip",
  "play.choiceList": "skip",
  "play.wager": "skip",
  "play.resourceForm": "skip",
  "play.repeated": "skip",
  "play.variable": "skip",
} as const;
