import { defineBots } from "@dreamboard-games/sdk/reducer";
import { isSafeSpace } from "./board-topology";
import game from "./game";

export const botStrategies = defineBots(game, {
  strategies: [
    {
      id: "tactical",
      name: "Tactical",
      description:
        "Prioritizes finishing tokens, capturing opponents, escaping the yard on 6, securing safe squares, and advancing the furthest token.",
      score: {
        "rolling.roll": () => 1,
        "moving.moveToken"({ tokenId, view }) {
          const move = view.legalMoves.find(
            (candidate) => candidate.tokenId === tokenId,
          );
          if (!move) return -1000;

          let score = 0;
          if (move.reachesHome) score += 1000;
          if (move.captureCount > 0) score += 700 + move.captureCount * 100;
          if (move.entersBoard) score += 450;
          if (move.toProgress >= 51 && move.fromProgress < 51) score += 340;
          else if (move.landsOnSafe && !move.entersBoard && !move.reachesHome) {
            score += 240;
          }

          // Slightly discourage leaving a safe outer-track square for an exposed one
          if (
            move.fromProgress >= 0 &&
            move.fromProgress <= 50 &&
            isSafeSpace(move.fromSpace) &&
            !move.landsOnSafe
          ) {
            score -= 35;
          }

          // Prefer advancing the furthest token along the track
          score += Math.max(0, move.toProgress) * 3;
          // Deterministic tie-breaker by lower token number
          score -= move.tokenNumber * 0.1;
          return score;
        },
      },
    },
  ],
});
