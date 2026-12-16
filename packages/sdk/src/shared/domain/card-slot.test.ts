import { describe, expect, test } from "vitest";
import {
  CardSlotSpecSchema,
  cardSlotHostId,
  parseCardSlotHostId,
} from "./card-slot.js";

describe("cardSlotHostId", () => {
  test("encodes and parses canonical card-slot host ids", () => {
    const id = cardSlotHostId("goblin-1", "dice-5");
    expect(parseCardSlotHostId(id)).toEqual({
      cardId: "goblin-1",
      slotId: "dice-5",
    });
  });

  test("rejects malformed or non-canonical values", () => {
    expect(parseCardSlotHostId("goblin-1:dice-5")).toBeNull();
    expect(parseCardSlotHostId(null)).toBeNull();
    expect(parseCardSlotHostId('db_id:["tile-space","t1","c1"]')).toBeNull();
  });

  test("validates normalized card slot rects and options", () => {
    const parsed = CardSlotSpecSchema.parse({
      id: "dice-5",
      name: "Dice 5",
      face: "front",
      rect: { x: 0.14, y: 0.72, width: 0.2, height: 0.15 },
      rotation: 45,
      accepts: ["die", "piece"],
      capacity: 1,
    });
    expect(parsed.id).toBe("dice-5");
    expect(parsed.rotation).toBe(45);
    expect(
      CardSlotSpecSchema.safeParse({
        id: "oob",
        rect: { x: 0.9, y: 0.2, width: 0.2, height: 0.2 },
      }).success,
    ).toBe(false);
  });
});
