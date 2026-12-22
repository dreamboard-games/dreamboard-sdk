/**
 * Blank cards that become copies during play. A game's card ids are fixed when
 * it starts, so `createCopy` puts another card's face on one of these. They
 * start detached, outside every zone, and `removeCopy` sends them back.
 */
export const freePlayCopyCards = {
  id: "free-play-copies",
  name: "Copies",
  cardSchema: { type: "object", properties: {}, required: [] },
  defaultHome: { type: "detached" },
  cards: [
    {
      id: "free-play-copy",
      cardType: "free-play-copy",
      name: "Copy",
      count: 100,
      properties: {},
    },
  ],
} as const;

export function isFreePlayCopy(card: { readonly cardSetId: string }) {
  return card.cardSetId === freePlayCopyCards.id;
}
