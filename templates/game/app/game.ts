import {
  compileManifest,
  createGame,
  type GameOutcome,
} from "@dreamboard-games/sdk/reducer";
import { z } from "zod";
import manifest from "../manifest";

const compiled = compileManifest(manifest);
const { ids } = compiled;
const TOTAL_ROUNDS = 3;

const playedCardSchema = z.object({
  playerId: ids.playerId,
  cardId: ids.cardId,
});

const lastClashSchema = z.object({
  round: z.number().int().min(1).max(TOTAL_ROUNDS),
  winnerId: ids.playerId,
  cards: z.array(playedCardSchema).length(2),
});

const standingSchema = z.object({
  playerId: ids.playerId,
  rank: z.number().int().min(1).max(2),
  result: z.enum(["win", "draw", "loss"]),
  score: z.number().int().min(0),
});

const outcomeSchema = z.object({
  reason: z.object({
    code: z.literal("MATCH_COMPLETE"),
    message: z.string(),
  }),
  standings: z.array(standingSchema).length(2),
}) satisfies z.ZodType<GameOutcome<string>>;

export const game = createGame({
  manifest: compiled,
  state: {
    public: z.object({
      round: z.number().int().min(1).max(TOTAL_ROUNDS),
      scores: z.partialRecord(ids.playerId, z.number().int().min(0)),
      tablePlays: z.array(playedCardSchema).max(2),
      lastClash: lastClashSchema.nullable(),
      outcome: outcomeSchema.nullable(),
    }),
    private: z.object({}),
    hidden: z.object({}),
  },
  phases: {
    setup: z.object({}),
    play: z.object({}),
    gameOver: z.object({}),
  },
});

type CardId = z.infer<typeof ids.cardId>;
type PlayerId = z.infer<typeof ids.playerId>;

function cardView(q: typeof game.types.Queries, cardId: CardId) {
  const card = q.card.get(cardId);
  return {
    id: card.id,
    cardType: card.cardType,
    name: card.name ?? card.id,
    properties: card.properties,
  };
}

const setup = game.phase("setup");
const play = game.phase("play");
const gameOver = game.phase("gameOver");

export default game.assemble({
  initial: {
    public: ({ playerIds }) => ({
      round: 1,
      scores: Object.fromEntries(playerIds.map((playerId) => [playerId, 0])),
      tablePlays: [],
      lastClash: null,
      outcome: null,
    }),
  },
  initialPhase: "setup",
  phases: {
    setup: setup.define({
      kind: "auto",
      initialState: () => ({}),
      enter({ tx, q }) {
        const playerIds = q.player.order();
        tx.shuffle({ zone: { zoneId: "deck" } });
        for (let round = 0; round < TOTAL_ROUNDS; round += 1) {
          for (const playerId of playerIds) {
            tx.deal({
              from: { zoneId: "deck" },
              to: { zoneId: "hand", hostId: playerId },
              count: 1,
            });
          }
        }
        for (const playerId of playerIds) {
          for (const componentId of tx.q.zone("hand", playerId)) {
            tx.setComponentOwner({ componentId, ownerId: playerId });
          }
        }
        tx.setActivePlayers([playerIds[0]]);
        return tx.transition("play");
      },
    }),
    play: play.define({
      kind: "player",
      initialState: () => ({}),
      actor: ({ state }) => state.flow.activePlayers,
      enter({ tx, q }) {
        tx.setActivePlayers([q.player.order()[0]]);
      },
      interactions: {
        playCard: play.interaction({
          presentation: {
            label: "Play card",
            help: "Play one card face up to clash.",
          },
          inputs: {
            cardId: play.inputs.card({ from: ["hand"] }),
          },
          reduce({ state, tx, input, q }) {
            const { playerId } = input;
            const { cardId } = input.params;
            tx.moveComponentToZone({
              componentId: cardId,
              to: { zoneId: "table" },
              playedBy: playerId,
            });

            const plays = [
              ...state.publicState.tablePlays,
              { playerId, cardId },
            ];
            if (plays.length < 2) {
              tx.patchPublicState({ tablePlays: plays });
              const nextPlayerId = q.player.nextInOrder(playerId);
              if (nextPlayerId) tx.setActivePlayers([nextPlayerId]);
              return;
            }

            const [firstPlay, secondPlay] = plays;
            const first = q.card.get(firstPlay.cardId).properties;
            const second = q.card.get(secondPlay.cardId).properties;
            const firstWins =
              first.rank > second.rank ||
              (first.rank === second.rank && first.suit === "sun");
            const winnerId = firstWins
              ? firstPlay.playerId
              : secondPlay.playerId;

            for (const played of plays) {
              tx.moveComponentToZone({
                componentId: played.cardId,
                to: { zoneId: "discard" },
              });
            }

            const scores: Partial<Record<PlayerId, number>> = {
              ...state.publicState.scores,
              [winnerId]: (state.publicState.scores[winnerId] ?? 0) + 1,
            };
            const lastClash = {
              round: state.publicState.round,
              winnerId,
              cards: plays,
            };

            const playerIds = q.player.order();
            const handsEmpty = playerIds.every(
              (id) => tx.q.zone("hand", id).length === 0,
            );
            if (state.publicState.round >= TOTAL_ROUNDS || handsEmpty) {
              const sorted = [...playerIds].sort(
                (left, right) => (scores[right] ?? 0) - (scores[left] ?? 0),
              );
              const topScore = scores[sorted[0]] ?? 0;
              const winners = sorted.filter(
                (id) => (scores[id] ?? 0) === topScore,
              );
              const standings = sorted.map((id) => {
                const score = scores[id] ?? 0;
                const won = score === topScore;
                return {
                  playerId: id,
                  rank: won ? 1 : 2,
                  result: won
                    ? winners.length === 1
                      ? ("win" as const)
                      : ("draw" as const)
                    : ("loss" as const),
                  score,
                };
              });
              const outcome = {
                reason: {
                  code: "MATCH_COMPLETE" as const,
                  message: "All three rounds of High Card Clash are complete.",
                },
                standings,
              };
              tx.patchPublicState({
                scores,
                tablePlays: [],
                lastClash,
                outcome,
              });
              tx.setActivePlayers([]);
              return tx.endGame(outcome, { transition: "gameOver" });
            }

            tx.patchPublicState({
              round: state.publicState.round + 1,
              scores,
              tablePlays: [],
              lastClash,
            });
            tx.setActivePlayers([winnerId]);
          },
        }),
      },
    }),
    gameOver: gameOver.define({
      kind: "player",
      initialState: () => ({}),
      interactions: {},
    }),
  },
  view: game.view(({ state, playerId, q }) => {
    const playerIds = q.player.order();
    return {
      playerId,
      phase: state.flow.currentPhase,
      round: state.publicState.round,
      totalRounds: TOTAL_ROUNDS,
      activePlayerId: state.flow.activePlayers[0] ?? null,
      scores: state.publicState.scores,
      handCounts: Object.fromEntries(
        playerIds.map((id) => [id, q.zone("hand", id).length]),
      ),
      deckCount: q.zone("deck").length,
      discardCount: q.zone("discard").length,
      hand: q.zone("hand", playerId).map((id) => cardView(q, id)),
      table: state.publicState.tablePlays.map((entry) => ({
        playerId: entry.playerId,
        card: cardView(q, entry.cardId),
      })),
      lastClash: state.publicState.lastClash
        ? {
            round: state.publicState.lastClash.round,
            winnerId: state.publicState.lastClash.winnerId,
            cards: state.publicState.lastClash.cards.map((entry) => ({
              playerId: entry.playerId,
              card: cardView(q, entry.cardId),
            })),
          }
        : null,
      outcome: state.publicState.outcome,
    };
  }),
});
