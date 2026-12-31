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

/** Nothing on a phone table covers what the player needs, and the hand stays at the bottom. */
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

    // The opponent's piles sit beside the name, clear of the counters.
    const opponent = page.locator(".db-table-opponent-summary");
    const piles = opponent.locator(".db-table-seat-piles");
    for (const part of [".db-seat-name", ".db-seat-cards", ".db-seat-score"])
      expect(await overlaps(opponent.locator(part), piles)).toBe(false);

    // The seat and End turn share a line, with every counter closed below it.
    const dock = page.locator(".db-table-dock");
    await expect(dock.locator(".db-free-play-stepper:visible")).toHaveCount(0);
    const chips = dock.locator(".db-free-play-counter-chip");
    await expect(chips).toHaveCount(3);
    const rows = await chips.evaluateAll((parts) =>
      parts.map((part) => Math.round(part.getBoundingClientRect().y)),
    );
    // Wide system fonts can wrap a counter on the smallest phones.
    if (width >= 360) expect(new Set(rows).size).toBe(1);
    const turn = await box(endTurn);
    const name = await box(dock.locator(".db-seat-name"));
    expect(name.y).toBeGreaterThanOrEqual(turn.y);
    expect(name.y + name.height).toBeLessThanOrEqual(turn.y + turn.height);
    expect(rows[0]).toBeGreaterThanOrEqual(Math.floor(turn.y + turn.height));
    expect(name.x + name.width).toBeLessThanOrEqual(turn.x);

    // A counter opens its − and + controls, which stay open between changes.
    await chips.first().press("Enter");
    const counter = page.locator(".db-free-play-counter-popover");
    const more = counter.getByRole("button", { name: "Increase Energy" });
    const value = Number(
      await chips.first().locator(".db-free-play-counter-value").textContent(),
    );
    await more.click();
    await expect(counter.locator(".db-toolbar-count")).toHaveText(
      String(value + 1),
    );
    await more.click();
    await expect(counter.locator(".db-toolbar-count")).toHaveText(
      String(value + 2),
    );
    // Every move disables the controls. They dim only if that lasts.
    const opacity = () =>
      more.evaluate((button) => Number(getComputedStyle(button).opacity));
    expect(
      await more.evaluate((button: HTMLButtonElement) => {
        button.disabled = true;
        return Number(getComputedStyle(button).opacity);
      }),
    ).toBe(1);
    await expect.poll(opacity).toBeLessThan(0.5);
    await more.evaluate((button: HTMLButtonElement) => {
      button.disabled = false;
    });
    await page.keyboard.press("Escape");
    await expect(counter).toHaveCount(0);

    // The hand rests on the bottom edge, its cards tucked just past it.
    const handBox = await box(hand.locator(".db-hand-clip"));
    expect(Math.abs(handBox.y + handBox.height - height)).toBeLessThanOrEqual(
      1,
    );
    await expect
      .poll(() =>
        cards.evaluateAll((faces) =>
          Math.min(...faces.map((face) => face.getBoundingClientRect().bottom)),
        ),
      )
      .toBeGreaterThan(height);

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
