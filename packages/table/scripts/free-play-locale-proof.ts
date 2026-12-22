import { expect, type Locator, type Page } from "@playwright/test";

async function moveThroughTab(
  page: Page,
  card: Locator,
  tab: Locator,
  destination: Locator,
) {
  const center = async (element: Locator) => {
    const box = (await element.boundingBox())!;
    return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
  };
  const start = await center(card);
  await page.mouse.move(start.x, start.y);
  await page.mouse.down();
  await page.mouse.move(start.x, start.y - 16);
  await expect(page.locator("main[data-dragging]")).toBeVisible();
  const overTab = await center(tab);
  await page.mouse.move(overTab.x, overTab.y);
  await expect(tab).toHaveAttribute("aria-selected", "true");
  const drop = await center(destination);
  await page.mouse.move(drop.x, drop.y);
  await expect(destination).toHaveAttribute("data-drop-over", "true");
  await page.mouse.up();
  await expect(
    destination.getByRole("button", { name: "Silver Station" }),
  ).toHaveCount(1);
}

export async function proveFreePlayLocale(page: Page, locale: "en" | "ja") {
  const ja = locale === "ja";
  const pile = page.getByRole("button", {
    name: ja ? "North Stackの操作" : "North Stack actions",
  });
  const controls = page.getByRole("button", {
    name: ja ? "操作方法" : "Controls",
  });
  await expect(
    page.getByRole("region", { name: ja ? "共有テーブル" : "Shared table" }),
  ).toBeVisible();
  await expect(
    page.getByRole("region", {
      name: ja ? "player-1（あなた）" : "player-1 (you)",
    }),
  ).toBeVisible();
  await controls.click();
  await expect(
    page.getByRole("heading", { name: ja ? "操作方法" : "Controls" }),
  ).toBeVisible();
  await page
    .getByRole("button", { name: ja ? "操作方法を閉じる" : "Close controls" })
    .click();

  await pile.press("Enter");
  const draw = page.getByRole("button", {
    name: ja ? "引く" : "Draw",
    exact: true,
  });
  await expect(draw).toBeEnabled();
  await page.getByRole("button", { name: ja ? "配る…" : "Deal…" }).click();
  const dialog = page.getByRole("dialog", {
    name: ja ? "カードを配る" : "Deal cards",
  });
  const amount = dialog.getByRole("spinbutton", {
    name: ja ? "1人あたりの枚数" : "Cards per player",
  });
  await expect(dialog).toHaveClass(/db-action-surface/);
  await expect(amount).toHaveValue("1");
  await dialog
    .getByRole("button", {
      name: ja ? "1人あたりの枚数を増やす" : "Increase Cards per player",
    })
    .click();
  await expect(dialog.getByRole("status")).toHaveText(
    ja ? "山札に4枚残ります" : "4 left in the pile",
  );
  await dialog
    .getByRole("button", { name: ja ? "合計4枚を配る" : "Deal 4 cards" })
    .click();
  await expect(dialog).toHaveCount(0);
  await expect(page.locator("main > [role=status]")).toHaveText(
    ja
      ? "player-1さんが全員にカードを配りました。"
      : "player-1 dealt cards to everyone",
  );

  const ownHand = page.locator(
    '[data-zone-id="hand"][data-host-id="player-1"] .db-table-hand',
  );
  const cards = ownHand.getByRole("button", { name: "Silver Station" });
  await expect(cards).toHaveCount(2);
  await cards.first().press("Enter");
  const cardMenu = page.getByRole("menu", {
    name: ja ? "カードの操作" : "Card actions",
  });
  await expect(cardMenu.getByRole("menuitem", { name: "Flip" })).toHaveCount(
    ja ? 1 : 2,
  );
  if (ja)
    await expect(
      cardMenu.getByRole("menuitem", { name: "裏返す" }),
    ).toBeVisible();
  await cardMenu
    .getByRole("menuitem", { name: ja ? "カードを詳しく見る" : "Inspect card" })
    .click();
  const inspection = page.getByRole("dialog", {
    name: ja ? "カードの詳細" : "Card inspection",
  });
  await expect(inspection).toBeVisible();
  await inspection
    .getByRole("button", {
      name: ja ? "カードの詳細を閉じる" : "Close card inspection",
    })
    .click();
  await expect(inspection).toHaveCount(0);

  await cards.first().press("Enter");
  await cardMenu
    .getByRole("menuitem", { name: ja ? "移動" : "Move", exact: true })
    .click();
  const destination = page.getByRole("dialog", { name: ja ? "移動" : "Move" });
  await expect(destination).toHaveClass(/db-action-surface/);
  await destination.getByRole("button", { name: "Neon Dock" }).click();
  await destination
    .getByRole("button", { name: ja ? "確定" : "Confirm" })
    .click();
  await expect(cards).toHaveCount(1);

  const dock = page.locator('[data-zone-actions-root][data-zone-id="row"]');
  const zoneActions = dock.getByRole("button", {
    name: ja ? "Neon Dockの操作" : "Neon Dock actions",
  });
  await zoneActions.hover();
  await expect(page.locator(".db-zone-actions-tooltip")).toHaveText(
    ja ? "Neon Dockの操作" : "Neon Dock actions",
  );
  await zoneActions.click();
  const select = page.getByRole("button", {
    name: ja ? "カードを選択" : "Select cards",
    exact: true,
  });
  await expect(select.locator(".db-toolbar-caption")).toBeVisible();
  await page.keyboard.press("Escape");
  await dock
    .getByRole("button", { name: "Silver Station" })
    .click({ modifiers: ["Shift"] });
  const toolbar = page.getByRole("toolbar", {
    name: ja ? "選択したカード" : "Selected cards",
  });
  await expect(toolbar.getByRole("status")).toHaveText(
    ja ? "1枚を選択中" : "1 selected",
  );
  await toolbar
    .getByRole("button", {
      name: ja ? "カードにカウンターを置く" : "Add counter",
    })
    .click();
  await expect(dock.locator(".db-free-play-markers")).toHaveText(
    ja ? "カウンター1" : "1 counter",
  );
  // Escape clears the selection so a plain press opens the card's own menu.
  await page.keyboard.press("Escape");
  const docked = dock.getByRole("button", { name: "Silver Station" });
  const more = async (item: string) => {
    await cardMenu
      .getByRole("menuitem", { name: ja ? "その他" : "More" })
      .click();
    await page.getByRole("menuitem", { name: item, exact: true }).click();
  };
  await docked.press("Enter");
  await more(ja ? "コピーを作る" : "Create copy");
  await expect(docked).toHaveCount(2);
  await expect(page.locator("main > [role=status]")).toContainText(
    ja ? "コピーを作りました" : "created a copy",
  );
  await docked.nth(1).press("Enter");
  await more(ja ? "コピーを取り除く" : "Remove copy");
  await expect(docked).toHaveCount(1);
  await dock
    .getByRole("button", { name: "Silver Station" })
    .click({ modifiers: ["Shift"] });
  await toolbar
    .getByRole("button", { name: ja ? "移動先…" : "Move to…" })
    .click();
  await page
    .getByRole("menuitem", {
      name: ja ? "Travel Cards · プレイヤー2" : "Travel Cards · Player 2",
    })
    .click();
  await expect(
    dock.getByRole("button", { name: "Silver Station" }),
  ).toHaveCount(0);
  await expect(page.locator("main > [role=status]")).toHaveText(
    ja ? "player-1さんがカードを移動しました。" : "player-1 moved cards",
  );

  if (!ja) {
    const reserve = page.locator(
      '[data-zone-actions-root][data-zone-id="reserve"]',
    );
    const market = page.locator(
      '[data-zone-actions-root][data-zone-id="market"]',
    );
    await moveThroughTab(
      page,
      cards.first(),
      page.getByRole("tab", { name: /^Reserve/ }),
      reserve,
    );
    await moveThroughTab(
      page,
      reserve.getByRole("button", { name: "Silver Station" }),
      page.getByRole("tab", { name: /^Market/ }),
      market,
    );
    await market
      .getByRole("button", { name: "Silver Station" })
      .click({ modifiers: ["Shift"] });
    await page.getByRole("tab", { name: /^Table/ }).click();
    await expect(dock).toHaveAttribute("data-tap-destination", "true");
    await dock.locator("[data-selectable]").click();
    await expect(
      dock.getByRole("button", { name: "Silver Station" }),
    ).toHaveCount(1);
  }
}
