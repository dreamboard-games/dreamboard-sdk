import { createReducerBundle, defineBots } from "@dreamboard-games/sdk/reducer";
import game from "./game";

export const botStrategies = defineBots(game, {
  resolve: { card: (view) => view.hand },
  strategies: [
    {
      id: "high-card",
      name: "High Card",
      description:
        "Plays the highest-rank card available, preferring sun on ties.",
      score: {
        "play.playCard": ({ card }) =>
          card.properties.rank * 10 + (card.properties.suit === "sun" ? 1 : 0),
      },
    },
  ],
});

export default createReducerBundle(game, { botStrategies });
