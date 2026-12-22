import { expect, test } from "vitest";
import { z } from "zod";
import { compileManifest } from "./manifest/compiler.js";
import { createTestTransaction } from "./transaction-test-fixtures.js";

test("copyCardFace copies only the face and leaves the previous state alone", () => {
  const card = { cardType: "card", count: 1, properties: {} };
  const definitions = compileManifest({
    players: { minPlayers: 1, maxPlayers: 1 },
    zones: [{ id: "table", name: "Table", scope: "shared" }],
    cardSets: [
      {
        id: "cards",
        name: "Cards",
        cardSchema: z.object({}),
        defaultHome: { type: "zone", zoneId: "table" },
        cards: [
          {
            ...card,
            id: "goblin",
            name: "Goblin",
            text: "Haste",
            frontImage: "assets/goblin.png",
          },
          { ...card, id: "plain", name: "Plain" },
          { ...card, id: "blank", cardType: "blank", name: "Blank" },
        ],
      },
    ],
  });
  const state = {
    table: definitions.createInitialTable({ playerIds: ["north"] }),
  };
  const before = structuredClone(state.table.cards);
  const tx = createTestTransaction(state, definitions);
  tx.copyCardFace({ from: "goblin", to: "blank" });
  expect(tx.state.table.cards.blank).toEqual({
    ...before.blank,
    name: "Goblin",
    text: "Haste",
    frontImage: "assets/goblin.png",
  });
  expect(state.table.cards).toEqual(before);
  // Fields the source lacks are removed, not set to undefined.
  tx.copyCardFace({ from: "plain", to: "blank" });
  expect(tx.state.table.cards.blank).toStrictEqual({
    ...before.blank,
    name: "Plain",
  });
  expect(() =>
    // @ts-expect-error The card must be in the manifest.
    tx.copyCardFace({ from: "missing", to: "blank" }),
  ).toThrow("Unknown card 'missing'.");
});
