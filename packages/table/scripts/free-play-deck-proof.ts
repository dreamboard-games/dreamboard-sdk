import { expect, type Page } from "@playwright/test";

/** A private look: the player places each card, and the table never names one. */
export async function proveFreePlayLook(page: Page, locale: "en" | "ja") {
  const ja = locale === "ja";
  const status = page.locator("main > [role=status]");
  await page
    .getByRole("button", { name: ja ? "Deckの操作" : "Deck actions" })
    .first()
    .press("Enter");
  await page
    .getByRole("button", { name: ja ? "上から見る…" : "Look at top…" })
    .click();
  const ask = page.getByRole("dialog", {
    name: ja ? "上のカードを見る" : "Look at top cards",
  });
  await expect(ask.getByRole("spinbutton")).toHaveValue("3");
  await ask
    .getByRole("button", { name: ja ? "見る" : "Look", exact: true })
    .click();
  const looked = page.getByRole("dialog", {
    name: ja ? "山札の上のカード" : "Top of the deck",
  });
  await expect(looked.getByRole("listitem")).toHaveCount(3);
  await expect(page.locator(".db-pile-look-label")).toHaveText(
    ja
      ? "player-1さんが上から3枚を見ています"
      : "player-1 is looking at the top 3",
  );
  for (const [place, left] of [
    [ja ? "下へ" : "Bottom", 2],
    [ja ? "捨てる" : "Discard", 1],
  ] as const) {
    await looked
      .getByRole("listitem")
      .first()
      .getByRole("button", { name: new RegExp(`${place}$`) })
      .click();
    await expect(looked.getByRole("listitem")).toHaveCount(left);
  }
  await looked.getByRole("button", { name: ja ? "終わる" : "Done" }).click();
  await expect(looked).toHaveCount(0);
  await expect(page.locator("[data-pile-look]")).toHaveCount(0);
  await expect(status).toHaveText(
    ja
      ? "player-1さんが山札を見終えました。"
      : "player-1 finished looking at a deck",
  );
}

/** The other seat sees who is looking and at how many cards, and can still play. */
export async function proveOpponentLook(page: Page, locale: "en" | "ja") {
  const ja = locale === "ja";
  const look = page.locator("[data-pile-look=deck]");
  await expect(page.locator(".db-pile-look-label")).toHaveText(
    ja
      ? "player-2さんが上から3枚を見ています"
      : "player-2 is looking at the top 3",
  );
  const glass = look.locator(".db-pile-look-glass");
  await expect(glass).toHaveCSS("animation-name", "db-pile-look");
  await page.emulateMedia({ reducedMotion: "reduce" });
  await expect(glass).toHaveCSS("animation-name", "none");
  await expect(look).toBeVisible();
  await page.emulateMedia({ reducedMotion: null });
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await page
    .getByRole("button", { name: ja ? "Deckの操作" : "Deck actions" })
    .first()
    .press("Enter");
  await page
    .getByRole("button", { name: ja ? "引く" : "Draw", exact: true })
    .click();
  await expect(
    page.locator(
      '[data-zone-id="hand"][data-host-id="player-1"] .db-hand-card',
    ),
  ).toHaveCount(1);
}

/** Typing a name narrows the private list; taking a card shuffles the deck. */
export async function proveFreePlaySearch(page: Page, locale: "en" | "ja") {
  const ja = locale === "ja";
  await page
    .getByRole("button", { name: ja ? "Deckの操作" : "Deck actions" })
    .first()
    .press("Enter");
  await page
    .getByRole("button", { name: ja ? "山札を探す" : "Search deck" })
    .click();
  const search = page.getByRole("dialog", {
    name: ja ? "山札を探す" : "Search deck",
  });
  const cards = search.getByRole("listitem");
  const total = await cards.count();
  expect(total).toBeGreaterThan(3);
  await expect(page.locator(".db-pile-look-label")).toHaveText(
    ja ? "player-1さんが山札を探しています" : "player-1 is searching the deck",
  );
  const name = search.getByRole("searchbox");
  await name.fill("nothing here");
  await expect(cards).toHaveCount(0);
  await name.fill("GALE");
  await expect(cards).toHaveCount(1);
  await expect(search.getByRole("checkbox")).toBeChecked();
  await search
    .getByRole("button", {
      name: ja ? "Gale Harrierを取る" : "Take Gale Harrier",
    })
    .click();
  await expect(search).toHaveCount(0);
  await expect(
    page
      .locator('[data-zone-id="hand"][data-host-id="player-1"]')
      .getByRole("button", { name: "Gale Harrier" })
      .first(),
  ).toBeVisible();
  await expect(page.locator("main > [role=status]")).toHaveText(
    ja
      ? "player-1さんが山札からカードを1枚取りました。"
      : "player-1 took 1 card from a deck",
  );
}
