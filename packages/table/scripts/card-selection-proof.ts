import { expect, type Locator, type Page } from "@playwright/test";

/** Real reducer proof: a marquee plus group drop produces one move, not one per card. */
export async function proveCardSelection(page: Page) {
  const area = page.getByTestId("selection-area");
  const cards = area.locator("[data-test-card]");
  await expect(cards).toHaveCount(3);
  const first = (await cards.nth(0).boundingBox())!;
  const second = (await cards.nth(1).boundingBox())!;
  await page.mouse.move(first.x - 12, first.y - 12);
  await page.mouse.down();
  await page.mouse.move(
    second.x + second.width + 4,
    second.y + second.height + 4,
    { steps: 8 },
  );
  await expect(page.getByTestId("marquee")).toBeVisible();
  await page.mouse.up();
  await expect(page.getByTestId("group-selection")).toHaveText("2");
  await expect(cards.nth(0)).toHaveAttribute("aria-pressed", "true");
  await expect(cards.nth(2)).toHaveAttribute("aria-pressed", "false");
  // Escape cancels another marquee without overwriting the selection.
  await page.mouse.move(first.x - 12, first.y - 12);
  await page.mouse.down();
  await page.mouse.move(first.x + 20, first.y + 20, { steps: 4 });
  await page.keyboard.press("Escape");
  await page.mouse.up();
  await expect(page.getByTestId("group-selection")).toHaveText("2");
  const destination = (await page.getByTestId("group-drop").boundingBox())!;
  await page.mouse.move(first.x + first.width / 2, first.y + first.height / 2);
  await page.mouse.down();
  await page.mouse.move(destination.x + 30, destination.y + 30, { steps: 10 });
  await expect(page.getByTestId("group-overlay")).toHaveText("2 cards");
  await expect(page.getByTestId("group-drop")).toHaveAttribute(
    "data-drop-over",
    "true",
  );
  await page.mouse.up();
  await expect(cards).toHaveCount(1);
  await expect(page.getByTestId("group-moves")).toHaveText("1");
  await expect(page.getByTestId("group-drop")).toHaveText("Discard: 2");
  await expect(page.getByTestId("group-selection")).toHaveText("0");
  await expect(page.getByTestId("group-overlay")).toHaveCount(0);

  // An unselected card uses the same many-card Move without opening a draft.
  const remaining = (await cards.first().boundingBox())!;
  await page.mouse.move(
    remaining.x + remaining.width / 2,
    remaining.y + remaining.height / 2,
  );
  await page.mouse.down();
  await page.mouse.move(destination.x + 30, destination.y + 30, { steps: 10 });
  await expect(page.getByTestId("group-overlay")).toHaveText("1 cards");
  await expect(page.getByTestId("group-drop")).toHaveAttribute(
    "data-drop-over",
    "true",
  );
  await page.mouse.up();
  await expect(cards).toHaveCount(0);
  await expect(page.getByTestId("group-moves")).toHaveText("2");
  await expect(page.getByTestId("group-drop")).toHaveText("Discard: 3");
  await expect(page.getByTestId("group-overlay")).toHaveCount(0);
}

export async function proveSelectionToolbar(page: Page, touch: boolean) {
  const activate = (target: Locator) => (touch ? target.tap() : target.click());
  const zone = page.locator('[data-zone-actions-root][data-zone-id="table"]');
  const surface = page.locator(".db-table-table");
  const fullHeight = (await surface.boundingBox())!.height;
  await activate(zone.locator(".db-zone-actions-title"));
  await activate(
    page.getByRole("button", { name: "Select cards", exact: true }),
  );
  await activate(zone.locator(".db-table-table-card").last());
  const toolbar = page.getByRole("toolbar", { name: "Selected cards" });
  await expect(toolbar.getByRole("status")).toHaveText("1 selected");
  await expect(toolbar).toBeInViewport({ ratio: 1 });
  // The bar floats over the table, so the play area never shifts.
  expect((await surface.boundingBox())!.height).toBe(fullHeight);
  const damage = toolbar.getByRole("button", {
    name: "+1 damage",
    exact: true,
  });
  await expect(damage).toBeInViewport({ ratio: 1 });
  await expect(damage).toBeEnabled();
  const counter = toolbar.getByRole("button", {
    name: "Add counter",
    exact: true,
  });
  await expect(counter).toBeInViewport({ ratio: 1 });
  await expect(counter).toBeEnabled();
  // An enabled control must not be drawn faded.
  await expect(counter).toHaveCSS("opacity", "1");
  // Damage and counters often change by more than one, so the bar stays.
  await activate(damage);
  await expect(damage).toBeEnabled();
  await activate(damage);
  await expect(damage).toBeEnabled();
  await activate(counter);
  await expect(counter).toBeEnabled();
  await expect(toolbar.getByRole("status")).toHaveText("1 selected");
  const clear = toolbar.getByRole("button", { name: "Clear selection" });
  await expect(clear).toBeInViewport({ ratio: 1 });
  await activate(clear);
  await expect(toolbar).toHaveCount(0);
  expect((await surface.boundingBox())!.height).toBe(fullHeight);

  // One card's own toolbar stays open too, and other actions still close it.
  await page.reload();
  await activate(zone.locator(".db-table-table-card").last());
  const menu = page.getByRole("menu", { name: "Card actions" });
  const more = menu.getByRole("menuitem", { name: "+1 damage", exact: true });
  await activate(more);
  await expect(menu.locator('[data-count="damage"]')).toHaveText("1");
  await activate(more);
  await expect(menu.locator('[data-count="damage"]')).toHaveText("2");
  await more.press("Enter");
  await expect(menu.locator('[data-count="damage"]')).toHaveText("3");
  await activate(menu.getByRole("menuitem", { name: "Flip", exact: true }));
  await expect(menu).toHaveCount(0);
}

/** On a phone on its side, a card menu opened from Browse stays on screen. */
export async function proveLandscapeCardMenu(page: Page) {
  for (const [width, height] of [
    [844, 390],
    [667, 375],
  ] as const) {
    await page.setViewportSize({ width, height });
    await page.reload();
    await page.getByRole("button", { name: "Browse 3 cards" }).tap();
    const sheet = page.getByRole("dialog");
    await sheet.getByRole("button", { name: "green", exact: true }).tap();
    const menu = page.getByRole("menu", { name: "Card actions" });
    await expect(menu).toBeInViewport({ ratio: 1 });
    for (const item of await menu.getByRole("menuitem").all())
      await expect(item).toBeInViewport({ ratio: 1 });
    await menu.getByRole("menuitem", { name: "Flip", exact: true }).tap();
    await expect(menu).toHaveCount(0);
  }
}
