import * as z from "zod";
import { GENERATED_ID_PREFIX } from "./per-player-instance.js";

const positiveInteger = z
  .int({ error: "Expected a positive safe integer." })
  .positive({ error: "Expected a positive safe integer." });

const unitCoordinate = z.number().finite().min(0).max(1);

export const CardSlotRectSchema = z
  .strictObject({
    x: unitCoordinate,
    y: unitCoordinate,
    width: z.number().finite().gt(0).max(1),
    height: z.number().finite().gt(0).max(1),
  })
  .superRefine((rect, context) => {
    if (rect.x + rect.width > 1.001) {
      context.addIssue({
        code: "custom",
        path: ["width"],
        message: "Card slot rect must fit within horizontal card bounds.",
      });
    }
    if (rect.y + rect.height > 1.001) {
      context.addIssue({
        code: "custom",
        path: ["height"],
        message: "Card slot rect must fit within vertical card bounds.",
      });
    }
  });

export const CardSlotComponentKindSchema = z.enum(["die", "piece", "card"]);
export const CardSlotFaceSchema = z.enum(["front", "back"]);

export const CardSlotSpecSchema = z.strictObject({
  id: z.string().min(1),
  name: z.string().min(1).optional(),
  face: CardSlotFaceSchema.optional(),
  rect: CardSlotRectSchema,
  /** Optional clockwise rotation in degrees around the slot rect's center. */
  rotation: z.number().finite().optional(),
  accepts: z.array(CardSlotComponentKindSchema).min(1).optional(),
  capacity: positiveInteger.optional(),
});

export type CardSlotRect = z.infer<typeof CardSlotRectSchema>;
export type CardSlotComponentKind = z.infer<typeof CardSlotComponentKindSchema>;
export type CardSlotFace = z.infer<typeof CardSlotFaceSchema>;
export type CardSlotSpec = z.infer<typeof CardSlotSpecSchema>;

const cardSlotTuple = z.tuple([
  z.literal("card-slot"),
  z.string().min(1),
  z.string().min(1),
]);
declare const cardSlotIdentity: unique symbol;
export type CardSlotHostId<
  CardId extends string = string,
  SlotId extends string = string,
> = string & {
  readonly [cardSlotIdentity]: {
    readonly cardId: CardId;
    readonly slotId: SlotId;
  };
};

/** Encode stable card-slot host identity; membership is admitted against live state. */
export function cardSlotHostId<CardId extends string, SlotId extends string>(
  cardId: CardId,
  slotId: SlotId,
): CardSlotHostId<CardId, SlotId> {
  cardSlotTuple.parse(["card-slot", cardId, slotId]);

  return `${GENERATED_ID_PREFIX}${JSON.stringify(["card-slot", cardId, slotId])}` as CardSlotHostId<
    CardId,
    SlotId
  >;
}

/** Decode canonical syntax only; membership and visibility require live state admission. */
export function parseCardSlotHostId(
  value: unknown,
): { readonly cardId: string; readonly slotId: string } | null {
  if (typeof value !== "string" || !value.startsWith(GENERATED_ID_PREFIX))
    return null;
  let candidate: unknown;
  try {
    candidate = JSON.parse(value.slice(GENERATED_ID_PREFIX.length));
  } catch {
    return null;
  }
  const parsed = cardSlotTuple.safeParse(candidate);
  if (!parsed.success) return null;
  const [, cardId, slotId] = parsed.data;
  if (cardSlotHostId(cardId, slotId) !== value) return null;
  return { cardId, slotId };
}
