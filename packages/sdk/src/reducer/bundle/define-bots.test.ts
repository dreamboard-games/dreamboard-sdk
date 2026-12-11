import { describe, expect, test, vi } from "vitest";
import { createReducerBundle, defineBots } from "../../reducer";
import { frame } from "../../headless/sources/__fixtures__/frames";
import type {
  InteractionDescriptor,
  InteractionInputDescriptor,
  PluginGameplayFrame,
} from "../../shared/protocol/frame";
import type { InteractionKey } from "../../headless/model";
import {
  boardGame,
  boardPlayerView,
  boardTileRefs,
  game,
  metadata,
  playerView,
  skips,
} from "./__fixtures__/scored-bot-game";

type Game = typeof game;
type View = typeof playerView;
type Card = View["hand"][number];
type PassScore = (args: { cards: readonly Card[]; view: View }) => number;
type PassHandler =
  | PassScore
  | {
      candidates(context: {
        view: View;
        eligible: { cards: readonly Card[] };
        selection: { cards: { count: number } };
      }): Iterable<{ cards: readonly Card[] }>;
      score: PassScore;
    };

function offer(
  interactionKey: InteractionKey<Game>,
  inputs: readonly InteractionInputDescriptor[] = [],
): InteractionDescriptor<InteractionKey<Game>> {
  const [phaseName, interactionId] = interactionKey.split(".");
  return {
    phaseName,
    interactionKey,
    interactionId,
    label: interactionId,
    kind: "action",
    availability: { status: "available" },
    commit: { mode: "manual" },
    inputs,
  };
}

function cardInput(
  key: string,
  eligibleTargets: readonly string[],
  selection?: InteractionInputDescriptor["domain"]["selection"],
): InteractionInputDescriptor {
  return {
    key,
    kind: "card",
    domain: {
      type: "cardTarget",
      projection: "resolved",
      targetKind: "card",
      zoneIds: ["hand"],
      eligibleTargets,
      selection,
    },
  };
}

const playCard = offer("play.choose", [
  cardInput("selectedCardId", ["two", "ace"]),
]);
const passCards = offer("passing.submit", [
  cardInput("cardIds", ["four", "three", "two", "ace"], {
    mode: "many",
    min: 3,
    max: 3,
    distinct: true,
  }),
]);
const end = offer("play.end");

function seat(
  availableInteractions: readonly InteractionDescriptor<InteractionKey<Game>>[],
  view: View | null = playerView,
): PluginGameplayFrame {
  return { ...frame(), availableInteractions, view };
}

function setup({
  resolve = (view: View) => view.hand,
  choose = ({ selectedCard }: { selectedCard: Card; view: View }) =>
    -selectedCard.rank,
  pass = ({ cards }: { cards: readonly Card[] }) =>
    cards.reduce((total, card) => total + card.rank, 0),
  empty = ({ view }: { view: View }) => -view.shield,
}: {
  resolve?: (view: View) => readonly Card[];
  choose?: (args: { selectedCard: Card; view: View }) => number;
  pass?: PassHandler;
  empty?: (args: { view: View }) => number;
} = {}) {
  const registered = defineBots(game, {
    resolve: { card: resolve },
    strategies: [
      {
        ...metadata,
        score: {
          ...skips,
          "play.end": empty,
          "play.choose": choose,
          "passing.submit": pass,
        },
      },
    ],
  });
  const { decideBot } = createReducerBundle(game, {
    botStrategies: registered,
  });
  return (frame: PluginGameplayFrame) =>
    decideBot?.({ strategyId: metadata.id, frame });
}

describe("defineBots", () => {
  test("compares card and empty actions including negative scores", () => {
    expect(setup()(seat([end, playCard]))).toEqual({
      interactionId: "choose",
      params: { selectedCardId: "ace" },
    });
    expect(setup({ empty: () => 0 })(seat([playCard, end]))).toEqual({
      interactionId: "end",
      params: {},
    });
  });

  test("uses projected order for ties and supplies the original objects", () => {
    const resolve = vi.fn((view: View) => [...view.hand].reverse());
    const choose = vi.fn<(args: { selectedCard: Card; view: View }) => number>(
      () => 0,
    );
    const empty = vi.fn(() => 0);
    const decide = setup({ resolve, choose, empty });
    expect(decide(seat([playCard, end]))).toEqual({
      interactionId: "choose",
      params: { selectedCardId: "two" },
    });
    expect(choose.mock.calls).toHaveLength(2);
    const [first] = choose.mock.calls;
    expect(first[0].selectedCard).toBe(playerView.hand[1]);
    expect(first[0].view).toBe(playerView);
    expect(resolve).toHaveBeenCalledExactlyOnceWith(playerView);
    expect(decide(seat([end, playCard]))).toEqual({
      interactionId: "end",
      params: {},
    });
  });

  test("streams fixed unordered combinations in projected order", () => {
    const resolve = vi.fn((view: View) => view.hand);
    const pass = vi.fn(({ cards }: { cards: readonly Card[] }) =>
      cards.reduce((sum, card) => sum + card.rank, 0),
    );
    expect(setup({ resolve, pass })(seat([passCards]))).toEqual({
      interactionId: "submit",
      params: { cardIds: ["four", "three", "two"] },
    });
    expect(resolve).toHaveBeenCalledTimes(1);
    expect(
      pass.mock.calls.map(([{ cards }]) => cards.map(({ id }) => id)),
    ).toEqual([
      ["four", "three", "two"],
      ["four", "three", "ace"],
      ["four", "two", "ace"],
      ["three", "two", "ace"],
    ]);
  });

  test("does not enumerate duplicate card IDs from aliased offers", () => {
    const score = vi.fn(() => 0);
    const repeated = offer("passing.submit", [
      cardInput("cardIds", ["four", "three", "four", "two"], {
        mode: "many",
        min: 3,
        max: 3,
        distinct: true,
      }),
    ]);
    expect(setup({ pass: score })(seat([repeated]))).toEqual({
      interactionId: "submit",
      params: { cardIds: ["four", "three", "two"] },
    });
    expect(score).toHaveBeenCalledTimes(1);
  });

  test("scores only proposals and restores projected order before scoring", () => {
    const score = vi.fn(({ cards }: { cards: readonly Card[] }) =>
      cards.reduce((sum, card) => sum + card.rank, 0),
    );
    const decide = setup({
      pass: {
        *candidates({ eligible, selection, view }) {
          expect(view).toBe(playerView);
          expect(eligible.cards.map(({ id }) => id)).toEqual([
            "four",
            "three",
            "two",
            "ace",
          ]);
          yield {
            cards: [...eligible.cards]
              .reverse()
              .slice(-selection.cards.count)
              .map((card) => ({ ...card, rank: -1 })),
          };
        },
        score,
      },
    });
    expect(decide(seat([passCards]))).toEqual({
      interactionId: "submit",
      params: { cardIds: ["four", "three", "two"] },
    });
    expect(score).toHaveBeenCalledExactlyOnceWith({
      view: playerView,
      cards: [playerView.hand[3], playerView.hand[2], playerView.hand[1]],
    });
  });

  test("retains proposal yield order on ties", () => {
    expect(
      setup({
        pass: {
          *candidates({ eligible }) {
            yield { cards: eligible.cards.slice(1) };
            yield { cards: eligible.cards.slice(0, 3) };
          },
          score: () => 0,
        },
      })(seat([passCards])),
    ).toEqual({
      interactionId: "submit",
      params: { cardIds: ["three", "two", "ace"] },
    });
  });

  test("continues with other offers when a generator yields no proposals", () => {
    const score = vi.fn(() => 0);
    const decide = setup({ pass: { candidates: () => [], score } });
    expect(decide(seat([passCards]))).toBeNull();
    expect(decide(seat([passCards, end]))).toEqual({
      interactionId: "end",
      params: {},
    });
    expect(score).not.toHaveBeenCalled();
  });

  test.each([
    ["wrong count", (cards: readonly Card[]) => cards.slice(0, 2)],
    [
      "duplicate card",
      (cards: readonly Card[]) => [cards[0], cards[0], cards[1]],
    ],
    [
      "ineligible card ID",
      (cards: readonly Card[]) => [
        { ...cards[0], id: "four-99" as const },
        cards[1],
        cards[2],
      ],
    ],
  ])("rejects a proposal with %s before scoring", (_, propose) => {
    const score = vi.fn(() => 0);
    const decide = setup({
      pass: {
        candidates: ({ eligible }) => [{ cards: propose(eligible.cards) }],
        score,
      },
    });
    expect(() => decide(seat([passCards]))).toThrow(
      expect.objectContaining({
        category: "invalid_candidate",
        interactionKey: "passing.submit",
      }),
    );
    expect(score).not.toHaveBeenCalled();
  });

  test("reports generator iteration failures without the exception value", () => {
    const decide = setup({
      pass: {
        *candidates({ eligible }) {
          yield { cards: eligible.cards.slice(0, 3) };
          throw new Error("private generator data");
        },
        score: () => 0,
      },
    });
    expect(() => decide(seat([passCards]))).toThrow(
      expect.objectContaining({
        category: "candidate_generator_failed",
        interactionKey: "passing.submit",
        message: "Bot candidate generator failed.",
      }),
    );
  });

  test("skips unavailable actions, explicit skips and null views", () => {
    const resolve = vi.fn((view: View) => view.hand);
    const empty = vi.fn(() => 0);
    const decide = setup({ resolve, empty });
    expect(decide(seat([playCard, end], null))).toBeNull();
    expect(
      decide(
        seat([
          offer("play.form"),
          {
            ...playCard,
            availability: { status: "notYourTurn", reason: "Other seat" },
          },
        ]),
      ),
    ).toBeNull();
    expect(resolve).not.toHaveBeenCalled();
    expect(empty).not.toHaveBeenCalled();
  });

  test("rejects a negative fixed selection count on direct decision calls", () => {
    const invalidPass = offer("passing.submit", [
      cardInput("cardIds", ["four", "three", "two", "ace"], {
        mode: "many",
        min: -1,
        max: -1,
        distinct: true,
      }),
    ]);
    expect(() => setup()(seat([invalidPass]))).toThrow(
      "Combination count must be a nonnegative integer.",
    );
  });

  test.each([
    {
      resolve: () => {
        throw new Error("private resolver data");
      },
      category: "resolver_failed",
      message:
        "Bot target resolver failed. Every eligible target must resolve exactly once.",
    },
    {
      choose: () => {
        throw { private: "private scorer data" };
      },
      category: "scorer_failed",
      message: "Bot scorer failed.",
    },
  ])(
    "reports $category without the callback exception",
    ({ category, message, ...handlers }) => {
      expect(() => setup(handlers)(seat([playCard]))).toThrow(
        expect.objectContaining({
          name: "BotStrategyError",
          category,
          interactionKey: "play.choose",
          message,
        }),
      );
    },
  );

  test.each([NaN, Infinity, -Infinity])(
    "rejects non-finite score %s",
    (value) => {
      expect(() => setup({ empty: () => value })(seat([end]))).toThrow(
        "Bot score must be finite",
      );
    },
  );

  test.each([
    (view: View) => view.hand.slice(0, 1),
    (view: View) => [...view.hand, view.hand[1]],
  ])("requires each eligible card to resolve exactly once", (resolve) => {
    expect(() => setup({ resolve })(seat([playCard]))).toThrow(
      "Every eligible target must resolve exactly once",
    );
  });

  test("scores form.choice options, skips disabled options, and supports null", () => {
    const choiceOffer = offer("play.form", [
      {
        key: "cardId",
        kind: "form",
        domain: {
          type: "choice",
          choices: [
            { value: "ace", label: "Ace", disabled: true },
            { value: "two", label: "Two" },
            { value: null, label: "None" },
          ],
        },
      },
    ]);
    const registered = defineBots(game, {
      resolve: { card: (view) => view.hand },
      strategies: [
        {
          ...metadata,
          score: {
            ...skips,
            "play.end": "skip",
            "play.choose": "skip",
            "passing.submit": "skip",
            "play.form": ({ cardId }) =>
              cardId === null ? 10 : cardId === "ace" ? 100 : 1,
          },
        },
      ],
    });
    const { decideBot } = createReducerBundle(game, {
      botStrategies: registered,
    });
    expect(
      decideBot?.({ strategyId: metadata.id, frame: seat([choiceOffer]) }),
    ).toEqual({
      interactionId: "form",
      params: { cardId: null },
    });
  });

  test("scores form.choiceList exhaustively and with custom candidates", () => {
    const choiceListOffer = offer("play.choiceList", [
      {
        key: "suits",
        kind: "form",
        domain: {
          type: "choiceList",
          choices: [
            { value: "hearts", label: "Hearts" },
            { value: "spades", label: "Spades", disabled: true },
            { value: "clubs", label: "Clubs" },
          ],
          min: 1,
          max: 2,
        },
      },
    ]);
    const exhaustive = createReducerBundle(game, {
      botStrategies: defineBots(game, {
        resolve: { card: (view) => view.hand },
        strategies: [
          {
            ...metadata,
            score: {
              ...skips,
              "play.end": "skip",
              "play.choose": "skip",
              "passing.submit": "skip",
              "play.choiceList": ({ suits }) => suits.length,
            },
          },
        ],
      }),
    });
    expect(
      exhaustive.decideBot?.({
        strategyId: metadata.id,
        frame: seat([choiceListOffer]),
      }),
    ).toEqual({
      interactionId: "choiceList",
      params: { suits: ["hearts", "clubs"] },
    });

    const custom = createReducerBundle(game, {
      botStrategies: defineBots(game, {
        resolve: { card: (view) => view.hand },
        strategies: [
          {
            ...metadata,
            score: {
              ...skips,
              "play.end": "skip",
              "play.choose": "skip",
              "passing.submit": "skip",
              "play.choiceList": {
                *candidates({ eligible, selection }) {
                  expect(selection.suits).toEqual({ min: 1, max: 2 });
                  yield { suits: [eligible.suits[1]] };
                },
                score: ({ suits }) => suits.length,
              },
            },
          },
        ],
      }),
    });
    expect(
      custom.decideBot?.({
        strategyId: metadata.id,
        frame: seat([choiceListOffer]),
      }),
    ).toEqual({
      interactionId: "choiceList",
      params: { suits: ["clubs"] },
    });
  });

  test("scores boundedNumber exhaustively, with custom candidates, and rejects out-of-step proposals", () => {
    const wagerOffer = offer("play.wager", [
      {
        key: "amount",
        kind: "form",
        domain: { type: "boundedNumber", min: 0, max: 6, step: 2 },
      },
    ]);
    const visited: number[] = [];
    const exhaustive = createReducerBundle(game, {
      botStrategies: defineBots(game, {
        resolve: { card: (view) => view.hand },
        strategies: [
          {
            ...metadata,
            score: {
              ...skips,
              "play.end": "skip",
              "play.choose": "skip",
              "passing.submit": "skip",
              "play.wager": ({ amount }) => {
                visited.push(amount);
                return amount === 4 ? 10 : amount;
              },
            },
          },
        ],
      }),
    });
    expect(
      exhaustive.decideBot?.({
        strategyId: metadata.id,
        frame: seat([wagerOffer]),
      }),
    ).toEqual({
      interactionId: "wager",
      params: { amount: 4 },
    });
    expect(visited).toEqual([0, 2, 4, 6]);

    const invalid = createReducerBundle(game, {
      botStrategies: defineBots(game, {
        resolve: { card: (view) => view.hand },
        strategies: [
          {
            ...metadata,
            score: {
              ...skips,
              "play.end": "skip",
              "play.choose": "skip",
              "passing.submit": "skip",
              "play.wager": {
                *candidates() {
                  yield { amount: 3 };
                },
                score: () => 1,
              },
            },
          },
        ],
      }),
    });
    expect(() =>
      invalid.decideBot?.({
        strategyId: metadata.id,
        frame: seat([wagerOffer]),
      }),
    ).toThrow(
      expect.objectContaining({
        category: "invalid_candidate",
        interactionKey: "play.wager",
      }),
    );
  });

  test("enumerates variable-size distinct card combinations across min..max", () => {
    const variableOffer = offer("play.variable", [
      cardInput("cardIds", ["ace", "two", "three"], {
        mode: "many",
        min: 1,
        max: 2,
        distinct: true,
      }),
    ]);
    const seen: string[][] = [];
    const bundle = createReducerBundle(game, {
      botStrategies: defineBots(game, {
        resolve: { card: (view) => view.hand },
        strategies: [
          {
            ...metadata,
            score: {
              ...skips,
              "play.end": "skip",
              "play.choose": "skip",
              "passing.submit": "skip",
              "play.variable": ({ cards }) => {
                seen.push(cards.map((c) => c.id));
                return cards.reduce((total, c) => total + c.rank, 0);
              },
            },
          },
        ],
      }),
    });
    expect(
      bundle.decideBot?.({
        strategyId: metadata.id,
        frame: seat([variableOffer]),
      }),
    ).toEqual({
      interactionId: "variable",
      params: { cardIds: ["two", "three"] },
    });
    expect(seen).toEqual([
      ["ace"],
      ["two"],
      ["three"],
      ["ace", "two"],
      ["ace", "three"],
      ["two", "three"],
    ]);
  });

  test("scores board vertices, edges, spaces, player spaces, and tiles both raw and resolved", () => {
    const boardOffer = <Key extends InteractionKey<typeof boardGame>>(
      interactionKey: Key,
      inputs: readonly InteractionInputDescriptor[] = [],
    ): InteractionDescriptor<Key> => {
      const [phaseName, interactionId] = interactionKey.split(".");
      return {
        phaseName,
        interactionKey,
        interactionId,
        label: interactionId,
        kind: "action",
        availability: { status: "available" },
        commit: { mode: "manual" },
        inputs,
      };
    };
    const boardFrame = (
      availableInteractions: readonly InteractionDescriptor<
        InteractionKey<typeof boardGame>
      >[],
    ): PluginGameplayFrame => ({
      ...frame(),
      availableInteractions,
      view: boardPlayerView,
    });

    const vertexOffer = boardOffer("play.claimVertex", [
      {
        key: "intersectionId",
        kind: "board-vertex",
        domain: {
          type: "boardTarget",
          projection: "resolved",
          targetKind: "vertex",
          boardId: "frontier",
          valueKind: "board-id",
          eligibleTargets: ["v0", "v1"],
        },
      },
    ]);
    const edgeOffer = boardOffer("play.claimEdges", [
      {
        key: "edgeIds",
        kind: "board-edge",
        domain: {
          type: "boardTarget",
          projection: "resolved",
          targetKind: "edge",
          boardId: "frontier",
          valueKind: "board-id",
          eligibleTargets: ["e0", "e1"],
          selection: { mode: "many", min: 1, max: 2, distinct: true },
        },
      },
    ]);
    const matOffer = boardOffer("play.markMat", [
      {
        key: "spot",
        kind: "board-space",
        domain: {
          type: "boardTarget",
          projection: "resolved",
          targetKind: "space",
          boardBaseId: "mat",
          valueKind: "board-space",
          eligibleTargets: [
            { boardId: "mat:player-1", spaceId: "r0c0" },
            { boardId: "mat:player-1", spaceId: "r0c1" },
          ],
        },
      },
    ]);
    const tileOffer = boardOffer("play.pickTile", [
      {
        key: "selected",
        kind: "tile",
        domain: {
          type: "tileTarget",
          projection: "resolved",
          targetKind: "tile",
          zoneIds: ["bag"],
          boardIds: [],
          eligibleTargets: [...boardTileRefs],
        },
      },
    ]);

    const rawBundle = createReducerBundle(boardGame, {
      botStrategies: defineBots(boardGame, {
        strategies: [
          {
            ...metadata,
            score: {
              "play.claimVertex": ({ intersectionId }) =>
                intersectionId === "v1" ? 5 : 1,
              "play.claimEdges": ({ edgeIds }) => edgeIds.length * 3,
              "play.moveBandits": "skip",
              "play.markMat": ({ spot }) => (spot.spaceId === "r0c1" ? 9 : 2),
              "play.pickTile": ({ selected }) =>
                selected === boardTileRefs[1] ? 7 : 1,
              "play.pickTiles": "skip",
              "play.pass": () => 0,
            },
          },
        ],
      }),
    });
    expect(
      rawBundle.decideBot?.({
        strategyId: metadata.id,
        frame: boardFrame([vertexOffer]),
      }),
    ).toEqual({
      interactionId: "claimVertex",
      params: { intersectionId: "v1" },
    });
    expect(
      rawBundle.decideBot?.({
        strategyId: metadata.id,
        frame: boardFrame([edgeOffer]),
      }),
    ).toEqual({
      interactionId: "claimEdges",
      params: { edgeIds: ["e0", "e1"] },
    });
    expect(
      rawBundle.decideBot?.({
        strategyId: metadata.id,
        frame: boardFrame([matOffer]),
      }),
    ).toEqual({
      interactionId: "markMat",
      params: { spot: { boardId: "mat:player-1", spaceId: "r0c1" } },
    });
    expect(
      rawBundle.decideBot?.({
        strategyId: metadata.id,
        frame: boardFrame([tileOffer]),
      }),
    ).toEqual({
      interactionId: "pickTile",
      params: { selected: boardTileRefs[1] },
    });

    const resolvedBundle = createReducerBundle(boardGame, {
      botStrategies: defineBots(boardGame, {
        resolve: {
          vertex: (view) => view.vertices,
          edge: (view) => view.edges,
          space: (view) => view.playerSpaces,
          tile: (view) => view.tiles,
        },
        strategies: [
          {
            ...metadata,
            score: {
              "play.claimVertex": ({ intersection }) => intersection.weight,
              "play.claimEdges": ({ edges }) =>
                edges.reduce((sum, edge) => sum + edge.length, 0),
              "play.moveBandits": "skip",
              "play.markMat": ({ spot }) => spot.yield,
              "play.pickTile": ({ selected }) => selected.power,
              "play.pickTiles": "skip",
              "play.pass": () => 0,
            },
          },
        ],
      }),
    });
    expect(
      resolvedBundle.decideBot?.({
        strategyId: metadata.id,
        frame: boardFrame([vertexOffer, edgeOffer, matOffer, tileOffer]),
      }),
    ).toEqual({
      interactionId: "pickTile",
      params: { selected: boardTileRefs[1] },
    });
    expect(
      resolvedBundle.decideBot?.({
        strategyId: metadata.id,
        frame: boardFrame([matOffer]),
      }),
    ).toEqual({
      interactionId: "markMat",
      params: { spot: { boardId: "mat:player-1", spaceId: "r0c1" } },
    });
  });
});
