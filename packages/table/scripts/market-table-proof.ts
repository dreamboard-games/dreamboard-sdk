import { expect, type Locator, type Page } from "@playwright/test";

const height = (target: Locator) =>
  target.evaluate((element) => element.getBoundingClientRect().height);

/** A card dropped on an opponent's empty strip never outgrows its place there. */
async function proveDropOnStrip(page: Page, opponents: Locator) {
  const card = page.locator(".db-hand-card").first();
  const row = opponents.locator(".db-card-row").first();
  // Playwright's actionability check waits for the dealt hand to settle.
  await card.hover({ position: { x: 20, y: 30 } });
  const from = (await card.boundingBox())!;
  const to = (await row.boundingBox())!;
  await page.mouse.move(from.x + 20, from.y + 30);
  await page.mouse.down();
  await page.mouse.move(from.x + 20, from.y - 10, { steps: 4 });
  // Straight up past a pile, which lets go once the pointer is in the strip.
  const pile = (await page
    .locator('.db-table-zone-slot[data-zone-id="supply-03"]')
    .boundingBox())!;
  const x = pile.x + pile.width / 2;
  await page.mouse.move(x, pile.y + pile.height / 2, { steps: 8 });
  await page.mouse.move(x, to.y + to.height / 2, { steps: 8 });
  await expect(
    opponents.locator('[data-drop-over="true"]').first(),
  ).toBeVisible();
  // Measure every frame from the drop until the row has opened and settled.
  const frames = opponents.evaluate(
    (area) =>
      new Promise<{ area: number; card: number }[]>((resolve) => {
        const seen: { area: number; card: number }[] = [];
        const end = performance.now() + 1_500;
        const measure = () => {
          const landed = area.querySelector(".db-card-row-card");
          if (landed)
            seen.push({
              area: area.getBoundingClientRect().height,
              card: landed.getBoundingClientRect().width,
            });
          if (performance.now() < end) requestAnimationFrame(measure);
          else resolve(seen);
        };
        measure();
      }),
  );
  await page.mouse.up();
  await page.mouse.move(1, 1);
  const seen = await frames;
  const settled = seen.at(-1)!;
  expect(Math.max(...seen.map(({ card }) => card))).toBeLessThanOrEqual(
    settled.card + 1,
  );
  expect(Math.max(...seen.map(({ area }) => area))).toBeLessThanOrEqual(
    settled.area + 1,
  );
}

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

  // Back on the viewer's turn, a card can go straight to the resting strip.
  await page.reload();
  await expect(page.locator(".db-hand-card")).toHaveCount(5);
  await expect.poll(() => height(opponents)).toBeLessThan(40);
  await proveDropOnStrip(page, opponents);
  await expectNoScrolling();
}
