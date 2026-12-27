import { expect, type Locator, type Page } from "@playwright/test";

async function box(target: Locator) {
  const bounds = await target.boundingBox();
  if (!bounds) throw new Error("Expected a visible part of the phone table");
  return bounds;
}

/** Whether two parts of the table cover any of the same pixels. */
async function overlaps(first: Locator, second: Locator) {
  const [a, b] = [await box(first), await box(second)];
  return (
    a.x < b.x + b.width - 0.5 &&
    b.x < a.x + a.width - 0.5 &&
    a.y < b.y + b.height - 0.5 &&
    b.y < a.y + a.height - 0.5
  );
}

/** Nothing on a phone table covers or cuts off what the player needs. */
export async function provePhoneTable(page: Page) {
  const hand = page.locator('[data-zone-id="hand"][data-host-id="player-1"]');
  const cards = hand.locator(".db-hand-card");
  const endTurn = page.getByRole("button", { name: "End turn" });
  const deck = page
    .locator(".db-table-dock")
    .getByRole("button", { name: "Deck actions" });
  for (const [width, height] of [
    [390, 844],
    [360, 740],
    [320, 640],
  ] as const) {
    await page.setViewportSize({ width, height });
    await expect(cards).toHaveCount(5);

    // A long reference name stays clear of the opponent's piles.
    const label = page.locator(".db-table-references .db-table-zone-label");
    for (const pile of await page
      .locator(".db-table-opponents .db-table-zone-slot[data-display=pile]")
      .all())
      expect(await overlaps(label, pile)).toBe(false);

    // Every counter shares one row.
    const steppers = page.locator(".db-table-dock .db-free-play-stepper");
    await expect(steppers).toHaveCount(3);
    const rows = await steppers.evaluateAll((parts) =>
      parts.map((part) => Math.round(part.getBoundingClientRect().y)),
    );
    expect(new Set(rows).size).toBe(1);

    // Resting cards show whole.
    await expect
      .poll(() =>
        cards.evaluateAll((faces) =>
          Math.max(...faces.map((face) => face.getBoundingClientRect().bottom)),
        ),
      )
      .toBeLessThanOrEqual(height);
    await expect(hand.locator(".db-hand-clip")).toHaveCSS(
      "overflow-y",
      "visible",
    );

    // The pile menu opens beside its pile, clear of the turn action.
    await deck.press("Enter");
    const menu = page.locator(".db-card-toolbar");
    await expect(menu.getByRole("button", { name: "Draw" })).toBeVisible();
    await expect.poll(() => overlaps(menu, endTurn)).toBe(false);
    const bounds = await box(menu);
    expect(bounds.x).toBeGreaterThanOrEqual(0);
    expect(bounds.x + bounds.width).toBeLessThanOrEqual(width);
    await page.keyboard.press("Escape");
    await expect(menu).toHaveCount(0);
  }
}
