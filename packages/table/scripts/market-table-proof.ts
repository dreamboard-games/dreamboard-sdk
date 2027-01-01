import { expect, type Locator, type Page } from "@playwright/test";

const height = (target: Locator) =>
  target.evaluate((element) => element.getBoundingClientRect().height);

/** A full table fits its window, and the play areas follow the turn. */
export async function proveMarketTable(page: Page) {
  const middle = page.locator(".db-table-table-middle");
  const opponents = page.locator(".db-table-opponent-area");
  const mine = page.locator(".db-table-player-area .db-table-band");
  const pile = page.locator('.db-table-zone-slot[data-zone-id="supply-01"]');
  const expectNoScrolling = () =>
    expect
      .poll(() =>
        middle.evaluate(
          (element) => element.scrollHeight - element.clientHeight,
        ),
      )
      .toBeLessThanOrEqual(0);

  for (const [width, windowHeight] of [
    [1440, 900],
    [1200, 856],
    [1280, 680],
    [390, 780],
  ] as const) {
    await page.setViewportSize({ width, height: windowHeight });
    await expect(page.locator(".db-hand-card")).toHaveCount(5);
    await expectNoScrolling();

    // On the viewer's turn the opponents' empty area is a strip, and the
    // viewer's own row is the tallest on the table.
    await expect.poll(() => height(opponents)).toBeLessThan(40);
    await expect
      .poll(async () => (await height(mine)) - (await height(pile)))
      .toBeGreaterThan(0);

    // The rules card stands no taller than a seat.
    expect(
      await height(page.locator(".db-table-references")),
    ).toBeLessThanOrEqual(
      (await height(page.locator(".db-table-opponents"))) + 1,
    );
  }

  // The opponents' area opens on their turn, and the market stays put.
  await page.setViewportSize({ width: 1200, height: 856 });
  // The piles refit from the phone size above before they are measured.
  await expect.poll(() => height(pile)).toBeGreaterThan(150);
  await expectNoScrolling();
  const market = await height(pile);
  await page.getByRole("button", { name: "End turn" }).click();
  await expect.poll(() => height(opponents)).toBeGreaterThan(100);
  expect(await height(pile)).toBe(market);
  await expectNoScrolling();
}
