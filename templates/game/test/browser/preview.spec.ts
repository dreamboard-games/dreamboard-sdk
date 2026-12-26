import { mkdir } from "node:fs/promises";
import path from "node:path";
import { expect, test, type Locator, type Page } from "@playwright/test";

const CHECKPOINTS = [
  { name: "opening", seat: "player-1", expectedText: "Round 1/3", exact: true },
  {
    name: "mid-round",
    seat: "player-2",
    expectedText: "player-1 played Sun 6",
    exact: true,
  },
  {
    name: "finished",
    seat: "player-1",
    expectedText: "Final standings",
    exact: true,
  },
] as const;

const PREVIEW_DIR = path.resolve(
  import.meta.dirname,
  "../../test-results/previews",
);

async function assertNoOverflow(page: Page) {
  const metrics = await page.evaluate(() => ({
    scrollWidth: document.documentElement.scrollWidth,
    innerWidth: window.innerWidth,
    scrollHeight: document.documentElement.scrollHeight,
    innerHeight: window.innerHeight,
  }));
  expect(metrics.scrollWidth).toBeLessThanOrEqual(metrics.innerWidth);
  expect(metrics.scrollHeight).toBeLessThanOrEqual(metrics.innerHeight);
}

async function assertTouchTargets(page: Page) {
  const buttons = page.locator(
    ".db-stage-buttons button, .clash-rules-button, .clash-mode-button",
  );
  const buttonCount = await buttons.count();
  expect(buttonCount).toBeGreaterThan(0);
  for (let i = 0; i < buttonCount; i += 1) {
    const box = await buttons.nth(i).boundingBox();
    expect(box).not.toBeNull();
    expect(box!.height).toBeGreaterThanOrEqual(44);
    expect(box!.width).toBeGreaterThanOrEqual(44);
  }

  const cards = page.locator('[data-zone="hand"] [data-card]');
  const cardCount = await cards.count();
  for (let i = 0; i < cardCount; i += 1) {
    const box = await cards.nth(i).boundingBox();
    expect(box).not.toBeNull();
    expect(box!.height).toBeGreaterThanOrEqual(44);
    expect(box!.width).toBeGreaterThanOrEqual(44);
  }
}

async function activateControl(locator: Locator, isMobile: boolean) {
  if (isMobile) {
    await locator.tap();
  } else {
    await locator.click();
  }
}

for (const checkpoint of CHECKPOINTS) {
  test(`renders ${checkpoint.name} cleanly with zero overflow and saves preview`, async ({
    page,
  }, testInfo) => {
    const errors: string[] = [];
    page.on("pageerror", (error) => errors.push(`pageerror: ${error.message}`));
    page.on("console", (message) => {
      if (message.type() === "error") {
        errors.push(`console.error: ${message.text()}`);
      }
    });

    await page.goto(
      `/?scenario=clash&at=${checkpoint.name}&as=${checkpoint.seat}`,
    );
    await expect(
      page.getByRole("heading", { name: "High Card Clash" }),
    ).toBeVisible();
    await expect(
      page.getByText(checkpoint.expectedText, { exact: checkpoint.exact }),
    ).toBeVisible();

    await assertNoOverflow(page);
    await assertTouchTargets(page);

    await mkdir(PREVIEW_DIR, { recursive: true });
    await page.screenshot({
      path: path.join(
        PREVIEW_DIR,
        `${testInfo.project.name}-${checkpoint.name}.png`,
      ),
    });

    expect(errors).toEqual([]);
  });
}

test("drags a card from hand onto the drop area to play it into the clash", async ({
  page,
}) => {
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(`pageerror: ${error.message}`));
  page.on("console", (message) => {
    if (message.type() === "error") {
      errors.push(`console.error: ${message.text()}`);
    }
  });

  await page.goto("/?bots=0");
  const card = page.locator('[data-zone="hand"] button[data-card="sun-6"]');
  const dropArea = page.locator(".clash-center-mat.db-drop-area");
  await expect(card).toBeVisible();
  await expect(dropArea).toBeVisible();

  const cardBox = await card.boundingBox();
  const dropBox = await dropArea.boundingBox();
  expect(cardBox).not.toBeNull();
  expect(dropBox).not.toBeNull();

  const startX = cardBox!.x + cardBox!.width / 2;
  const startY = cardBox!.y + cardBox!.height / 2;
  const targetX = dropBox!.x + dropBox!.width / 2;
  const targetY = dropBox!.y + dropBox!.height / 2;

  await page.mouse.move(startX, startY);
  await page.mouse.down();
  await page.mouse.move(targetX, targetY, { steps: 12 });

  await expect(page.locator('[data-drag-card="sun-6"]')).toBeVisible();
  await expect(dropArea).toHaveAttribute("data-drop-target", "true");
  await expect(dropArea).toHaveAttribute("data-drop-over", "true");

  await page.mouse.up();

  await expect(
    page.locator('[data-zone="table"] [data-row-card="sun-6"]'),
  ).toHaveCount(1);
  await expect(page.locator('[data-zone="hand"] [data-card]')).toHaveCount(2);
  await expect(
    page.getByText("You played Sun 6", { exact: true }),
  ).toBeVisible();
  await assertNoOverflow(page);
  expect(errors).toEqual([]);
});

test("plays against the automatic bot opponent with round resolution feedback", async ({
  page,
  isMobile,
}, testInfo) => {
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(`pageerror: ${error.message}`));
  page.on("console", (message) => {
    if (message.type() === "error") {
      errors.push(`console.error: ${message.text()}`);
    }
  });

  await page.goto("/");
  await expect(
    page.getByRole("button", { name: "vs Bot", exact: true }),
  ).toBeVisible();
  await assertNoOverflow(page);
  await assertTouchTargets(page);

  const handCards = page.locator('[data-zone="hand"] [data-card]');
  await expect(handCards).toHaveCount(3);

  const firstCard = page.locator(
    '[data-zone="hand"] button[data-card="sun-6"]',
  );
  await expect(firstCard).toBeVisible();
  await activateControl(firstCard, isMobile);

  const playButton = page.getByRole("button", {
    name: "Play card",
    exact: true,
  });
  await expect(playButton).toBeEnabled();
  await activateControl(playButton, isMobile);

  // Bot (player-2) answers automatically; both clash cards stay visible with winner banner before Round 2.
  const winnerBanner = page.locator('.db-stage-banner[data-variant="toast"]');
  await expect(winnerBanner).toBeVisible({ timeout: 5_000 });
  await expect(winnerBanner).toContainText(
    /(You win Round 1|player-2 wins Round 1)/,
  );
  await expect(page.locator('[data-zone="table"] [data-row-card]')).toHaveCount(
    2,
  );
  await expect(
    page.locator('[data-zone="table"] [data-winner="true"]'),
  ).toHaveCount(1);

  await assertNoOverflow(page);
  await mkdir(PREVIEW_DIR, { recursive: true });
  await page.screenshot({
    path: path.join(PREVIEW_DIR, `${testInfo.project.name}-clash-winner.png`),
  });

  await expect(page.getByText("Round 2/3", { exact: true })).toBeVisible({
    timeout: 5_000,
  });
  await expect(handCards).toHaveCount(2);
  await expect(page.getByText(/Round 1: You won/)).toBeVisible();
  await assertNoOverflow(page);
  expect(errors).toEqual([]);
});

test("plays all three rounds by switching seats in hot-seat mode", async ({
  page,
  isMobile,
}) => {
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(`pageerror: ${error.message}`));
  page.on("console", (message) => {
    if (message.type() === "error") {
      errors.push(`console.error: ${message.text()}`);
    }
  });

  await page.goto("/?bots=0");
  await expect(
    page.getByRole("button", { name: "Hot-seat", exact: true }),
  ).toBeVisible();
  const handCards = page.locator('[data-zone="hand"] [data-card]');
  await expect(handCards).toHaveCount(3);
  await expect(page.locator('[data-zone="table"] [data-row-card]')).toHaveCount(
    0,
  );

  const firstCard = page.locator(
    '[data-zone="hand"] button[data-card="sun-6"]',
  );
  await expect(firstCard).toBeVisible();
  await activateControl(firstCard, isMobile);

  const playButton = page.getByRole("button", {
    name: "Play card",
    exact: true,
  });
  await expect(playButton).toBeEnabled();
  const buttonBox = await playButton.boundingBox();
  expect(buttonBox).not.toBeNull();
  expect(buttonBox!.height).toBeGreaterThanOrEqual(44);

  await activateControl(playButton, isMobile);

  await expect(handCards).toHaveCount(2);
  await expect(
    page.locator('[data-zone="table"] [data-row-card="sun-6"]'),
  ).toHaveCount(1);
  await expect(
    page.getByText("You played Sun 6", { exact: true }),
  ).toBeVisible();

  for (const [seat, cardId] of [
    ["player-2", "moon-3"],
    ["player-1", "sun-5"],
    ["player-2", "moon-2"],
    ["player-1", "moon-5"],
    ["player-2", "sun-1"],
  ]) {
    const switchSeat = page.getByRole("button", { name: "Play as " + seat });
    await activateControl(switchSeat, isMobile);
    await activateControl(
      page.locator(`[data-zone="hand"] button[data-card="${cardId}"]`),
      isMobile,
    );
    await activateControl(playButton, isMobile);
  }

  await expect(
    page.getByRole("table", { name: "Final standings" }),
  ).toBeVisible();
  await assertNoOverflow(page);

  const playAgain = page.getByRole("button", {
    name: "Play again",
    exact: true,
  });
  await expect(playAgain).toBeVisible();
  await activateControl(playAgain, isMobile);
  await expect(page.getByText("Round 1/3", { exact: true })).toBeVisible();
  await expect(handCards).toHaveCount(3);
  await assertNoOverflow(page);
  expect(errors).toEqual([]);
});

test("switching to hot-seat during a bot win leaves the next lead to the player", async ({
  page,
  isMobile,
}) => {
  await page.goto("/?as=player-2");
  const play = page.getByRole("button", { name: "Play card", exact: true });
  await expect(
    page.getByText("player-1 played Sun 6", { exact: true }),
  ).toBeVisible();
  await activateControl(
    page.locator('[data-zone="hand"] button[data-card="moon-3"]'),
    isMobile,
  );
  await activateControl(play, isMobile);
  await expect(page.locator(".db-stage-banner")).toContainText(
    "player-1 wins Round 1",
  );
  await activateControl(page.getByRole("button", { name: "vs Bot" }), isMobile);
  await expect(page.getByText("Round 2/3", { exact: true })).toBeVisible();
  const switchSeat = page.getByRole("button", { name: "Play as player-1" });
  await expect(switchSeat).toBeVisible();
  await activateControl(switchSeat, isMobile);
  await expect(page.locator('[data-zone="hand"] [data-card]')).toHaveCount(2);
  await expect(page.locator('[data-zone="table"] [data-row-card]')).toHaveCount(
    0,
  );
});
