import {
  boardGame,
  game,
  metadata,
  skips,
  stagedGame,
} from "../src/reducer/bundle/__fixtures__/scored-bot-game";
import { defineBots } from "../src/reducer";

defineBots(game, {
  resolve: {
    card: (view) =>
      view.hand.map((card) => ({ ...card, value: card.rank * 2 })),
  },
  strategies: [
    {
      ...metadata,
      score: {
        ...skips,
        "play.end": ({ view }) => view.shield,
        "play.choose": ({ selectedCard, view }) =>
          selectedCard.value + view.shield,
        "play.form": ({ cardId, view }) =>
          (cardId === "ace" ? 10 : 1) + view.shield,
        "play.choiceList": ({ suits, view }) => suits.length + view.shield,
        "play.wager": ({ amount, view }) => amount - view.shield,
        "play.variable": ({ cards }) =>
          cards.reduce((score, card) => score + card.value, 0),
        "passing.submit": ({ cards }) => {
          // @ts-expect-error Resolved selections are readonly.
          const mutable: (typeof cards)[number][] = cards;
          void mutable;
          return cards.reduce((score, card) => score + card.value, 0);
        },
      },
    },
  ],
});

const allSkipped = {
  ...skips,
  "play.end": "skip",
  "play.choose": "skip",
  "passing.submit": "skip",
} as const;
const { "passing.submit": _missingSubmit, ...missingSubmit } = allSkipped;
void _missingSubmit;

defineBots(game, {
  resolve: {},
  // @ts-expect-error Simultaneous submit is required for every strategy.
  strategies: [{ ...metadata, score: missingSubmit }],
});

const scoreCard = () => 1;
const resolve = { card: (view: ReturnType<typeof game.view>) => view.hand };

defineBots(game, {
  resolve,
  strategies: [
    // @ts-expect-error Two client collectors require an explicit skip.
    { ...metadata, score: { ...allSkipped, "play.multi": scoreCard } },
  ],
});
defineBots(game, {
  resolve,
  strategies: [
    {
      ...metadata,
      // @ts-expect-error Unsupported resourceMap form collector requires an explicit skip.
      score: { ...allSkipped, "play.resourceForm": scoreCard },
    },
  ],
});
defineBots(game, {
  resolve,
  strategies: [
    {
      ...metadata,
      score: {
        ...allSkipped,
        "play.form": ({ cardId }) => {
          // @ts-expect-error Form choice passes its choice value, not a resolved card object.
          void cardId.rank;
          return 1;
        },
      },
    },
  ],
});
defineBots(game, {
  resolve,
  strategies: [
    // @ts-expect-error Selections allowing repeated picks require an explicit skip.
    { ...metadata, score: { ...allSkipped, "play.repeated": scoreCard } },
  ],
});
defineBots(game, {
  resolve,
  strategies: [
    // @ts-expect-error A single card input must end in Id.
    { ...metadata, score: { ...allSkipped, "play.malformed": scoreCard } },
  ],
});
defineBots(game, {
  resolve,
  strategies: [
    // @ts-expect-error A card alias may not collide with the injected view.
    { ...metadata, score: { ...allSkipped, "play.reserved": scoreCard } },
  ],
});
// @ts-expect-error Scoring a card input requires a shared card resolver.
defineBots(game, {
  resolve: {},
  strategies: [
    { ...metadata, score: { ...allSkipped, "play.choose": scoreCard } },
  ],
});

const invalid = {
  card: (view: ReturnType<typeof game.view>) =>
    view.hand.map(({ rank }) => ({ rank })),
};
defineBots(game, {
  // @ts-expect-error A resolver must return items bearing card IDs.
  resolve: invalid,
  strategies: [{ ...metadata, score: allSkipped }],
});

defineBots(game, {
  resolve,
  strategies: [
    // @ts-expect-error Committed steps must be skipped even if they begin with a card.
    { ...metadata, score: { ...allSkipped, "play.staged": scoreCard } },
  ],
});

defineBots(game, {
  resolve: {
    card: (view) =>
      view.hand.map((card) => ({ ...card, value: card.rank * 2 })),
  },
  strategies: [
    {
      ...metadata,
      score: {
        ...allSkipped,
        "play.choose": ({ selectedCard }) => selectedCard.value,
        "play.variable": {
          *candidates({ eligible, selection }) {
            yield { cards: eligible.cards.slice(0, selection.cards.max) };
          },
          score: ({ cards }) =>
            cards.reduce((total, card) => total + card.value, 0),
        },
        "play.choiceList": {
          *candidates({ eligible, selection }) {
            yield { suits: eligible.suits.slice(0, selection.suits.min) };
          },
          score: ({ suits }) => suits.length,
        },
        "play.wager": {
          *candidates({ range }) {
            yield { amount: range.amount.min };
            yield { amount: range.amount.max };
          },
          score: ({ amount }) => amount,
        },
        "passing.submit": {
          *candidates({ eligible, selection, view }) {
            // @ts-expect-error Eligible cards retain the readonly array type.
            eligible.cards[0] = eligible.cards[1];
            const ranked = [...eligible.cards].sort(
              (a, b) => b.value - a.value,
            );
            yield {
              cards: ranked.slice(0, selection.cards.count + view.shield),
            };
          },
          score: ({ cards }) =>
            cards.reduce((total, card) => total + card.value, 0),
        },
      },
    },
  ],
});

const invalidCandidateHandler = {
  candidates: () => [{ selectedCard: "ace" }],
  score: scoreCard,
};
defineBots(game, {
  resolve,
  strategies: [
    {
      ...metadata,
      // @ts-expect-error Candidate generators are unavailable for single-card choices.
      score: { ...allSkipped, "play.choose": invalidCandidateHandler },
    },
  ],
});
defineBots(game, {
  resolve,
  strategies: [
    {
      ...metadata,
      // @ts-expect-error Proposals must contain the resolved collection field.
      score: { ...allSkipped, "passing.submit": invalidCandidateHandler },
    },
  ],
});

defineBots(stagedGame, {
  resolve,
  strategies: [{ ...metadata, score: allSkipped }],
});
defineBots(stagedGame, {
  resolve,
  strategies: [
    // @ts-expect-error A committed-step simultaneous submit must be skipped.
    { ...metadata, score: { ...allSkipped, "passing.submit": scoreCard } },
  ],
});

// Board and tile targets work without resolvers (raw client values).
defineBots(boardGame, {
  strategies: [
    {
      ...metadata,
      score: {
        "play.claimVertex": ({ intersectionId, view }) =>
          intersectionId.length + view.bonus,
        "play.claimEdges": ({ edgeIds }) => edgeIds.length,
        "play.moveBandits": ({ hexId }) => hexId.length,
        "play.markMat": ({ spot }) => spot.boardId.length + spot.spaceId.length,
        "play.pickTile": ({ selected }) => selected.length,
        "play.pickTiles": ({ tileIds }) => tileIds.length,
        "play.pass": ({ view }) => -view.bonus,
      },
    },
  ],
});

// Board and tile targets resolve into rich view objects when resolvers are supplied.
defineBots(boardGame, {
  resolve: {
    vertex: (view) => view.vertices,
    edge: (view) => view.edges,
    space: (view) => view.spaces,
    tile: (view) => view.tiles,
  },
  strategies: [
    {
      ...metadata,
      score: {
        "play.claimVertex": ({ intersection }) => intersection.weight,
        "play.claimEdges": ({ edges }) =>
          edges.reduce((sum, edge) => sum + edge.length, 0),
        "play.moveBandits": ({ hex }) => hex.yield,
        "play.markMat": "skip",
        "play.pickTile": ({ selected }) => selected.power,
        "play.pickTiles": ({ tiles }) =>
          tiles.reduce((sum, tile) => sum + tile.power, 0),
        "play.pass": () => 0,
      },
    },
  ],
});
