export const freePlaySlotId = (zoneId: string, hostId: string) =>
  JSON.stringify([zoneId, hostId]);

export function freePlayCardSlotTargetId(
  zoneId: string,
  cardId: string,
  slotId: string,
): string {
  return JSON.stringify([zoneId, cardId, slotId]);
}

export function parseFreePlayCardSlotTargetId(
  value: string,
): { zoneId: string; cardId: string; slotId: string } | null {
  try {
    const parsed: unknown = JSON.parse(value);
    if (
      Array.isArray(parsed) &&
      parsed.length === 3 &&
      parsed.every((item) => typeof item === "string" && item.length > 0)
    ) {
      return {
        zoneId: parsed[0] as string,
        cardId: parsed[1] as string,
        slotId: parsed[2] as string,
      };
    }
  } catch {
    return null;
  }
  return null;
}
