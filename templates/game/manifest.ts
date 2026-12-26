import { z } from "zod";
import { defineTopologyManifest } from "@dreamboard-games/sdk/reducer";

const SUITS = ["sun", "moon"] as const;
const RANKS = [1, 2, 3, 4, 5, 6] as const;

const cards = SUITS.flatMap((suit) =>
  RANKS.map((rank) => ({
    id: `${suit}-${rank}` as const,
    cardType: `${suit}-${rank}` as const,
    name: `${suit === "sun" ? "Sun" : "Moon"} ${rank}`,
    count: 1 as const,
    properties: { suit, rank },
  })),
);

export default defineTopologyManifest({
  players: { minPlayers: 2, maxPlayers: 2, optimalPlayers: 2 },
  cardSets: [
    {
      id: "clash-cards",
      name: "Clash Cards",
      defaultHome: { type: "zone", zoneId: "deck" },
      cardSchema: z.object({
        suit: z.enum([...SUITS]),
        rank: z.number().int().min(1).max(6),
      }),
      cards,
    },
  ],
  zones: [
    {
      id: "deck",
      name: "Deck",
      scope: "shared",
      allowedCardSetIds: ["clash-cards"],
      visibility: "hidden",
    },
    {
      id: "hand",
      name: "Hand",
      scope: "perPlayer",
      allowedCardSetIds: ["clash-cards"],
      visibility: "ownerOnly",
    },
    {
      id: "table",
      name: "Table",
      scope: "shared",
      allowedCardSetIds: ["clash-cards"],
      visibility: "public",
    },
    {
      id: "discard",
      name: "Discard",
      scope: "shared",
      allowedCardSetIds: ["clash-cards"],
      visibility: "public",
    },
  ],
  boards: [],
});
