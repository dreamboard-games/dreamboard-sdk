import { mkdir } from "node:fs/promises";
import path from "node:path";
import { expect, test, type Locator, type Page } from "@playwright/test";
import { checkA11y, injectAxe } from "axe-playwright";

const PREVIEW_DIR = path.resolve(import.meta.dirname, "../../build/previews");

async function activate(locator: Locator, isMobile: boolean) {
  if (isMobile) {
    await locator.tap();
  } else {
    await locator.click();
  }
}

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

test.describe("Ludo responsive tabletop UI", () => {
  test("renders opening, mid-game, and finished checkpoints without errors or overflow and saves visual previews", async ({
    page,
  }, testInfo) => {
    const errors: string[] = [];
    page.on("console", (msg) => {
      if (msg.type() === "error") errors.push(`console: ${msg.text()}`);
    });
    page.on("pageerror", (err) => {
      errors.push(`pageerror: ${err.message}`);
    });

    await mkdir(PREVIEW_DIR, { recursive: true });
    const project = testInfo.project.name;

    for (const checkpoint of [
      "opening",
      "capture-ready",
      "mid-game",
      "finished",
    ] as const) {
      await page.goto(`/?scenario=ludo&at=${checkpoint}&as=player-1`);
      await expect(page.locator('[data-ludo-board="main"]')).toBeVisible();
      await assertNoOverflow(page);

      if (checkpoint === "opening") {
        await expect(
          page.getByRole("button", { name: "Roll Die" }),
        ).toBeEnabled();
        // Run WCAG 2.1 AA accessibility check on opening board
        await injectAxe(page);
        await checkA11y(page, undefined, {
          axeOptions: {
            runOnly: {
              type: "tag",
              values: ["wcag2a", "wcag2aa", "wcag21aa"],
            },
          },
        });
      }

      if (checkpoint === "finished") {
        await expect(
          page.getByRole("table", { name: "Final standings" }),
        ).toBeInViewport({ ratio: 1 });
      }

      await page.screenshot({
        path: path.join(PREVIEW_DIR, `${project}-${checkpoint}.png`),
      });
    }

    expect(errors).toEqual([]);
  });

  test("rolls the die on opening and moves tokens via real interaction on rolled-six and capture-ready", async ({
    page,
    isMobile,
  }) => {
    const errors: string[] = [];
    page.on("pageerror", (err) => errors.push(err.message));

    // 1. Opening roll interaction
    await page.goto("/?scenario=ludo&at=opening&as=player-1");
    const rollButton = page.getByRole("button", { name: "Roll Die" });
    await expect(rollButton).toBeEnabled();
    // Touch target minimum >= 44x44
    const rollBounds = await rollButton.boundingBox();
    expect(rollBounds).not.toBeNull();
    expect(rollBounds!.height).toBeGreaterThanOrEqual(44);
    expect(rollBounds!.width).toBeGreaterThanOrEqual(44);
    const die = page.locator("[data-roll-seq]");
    await expect(die).toHaveAttribute("data-roll-seq", "0");
    await activate(rollButton, isMobile);
    // The seeded three leaves Red in the yard, displays pass feedback, then hands off to Blue.
    await expect(die).toHaveAttribute("data-roll-seq", "1");
    await expect(page.getByLabel("Ludo die: 3", { exact: true })).toBeVisible();
    await expect(page.getByText("You rolled 3. No legal move.")).toBeVisible();
    await expect(
      page.getByRole("button", { name: "Play as Blue" }),
    ).toHaveCount(0);
    await expect(page.getByText("Waiting for Blue to roll…")).toBeVisible();
    await activate(
      page.getByRole("button", { name: "Play as Blue" }),
      isMobile,
    );
    await expect(rollButton).toBeEnabled();
    await expect(die).toHaveAttribute("data-roll-seq", "1");

    // 2. Rolled-six checkpoint: enter a token from yard onto start square
    await page.goto("/?scenario=ludo&at=rolled-six&as=player-1");
    const legalTokens = page.locator('[data-legal-token="true"]');
    await expect(legalTokens).toHaveCount(4);
    const firstMoveBtn = page.locator("[data-token-choice]").first();
    await expect(firstMoveBtn).toBeVisible();
    const moveBounds = await firstMoveBtn.boundingBox();
    expect(moveBounds).not.toBeNull();
    expect(moveBounds!.height).toBeGreaterThanOrEqual(44);
    await activate(firstMoveBtn, isMobile);
    // Token enters track-0 and Red receives a bonus roll
    await expect(page.locator('[data-token-space="track-0"]')).toHaveCount(1);
    await expect(page.getByRole("button", { name: "Roll Die" })).toBeEnabled();

    // 3. Capture-ready checkpoint: execute a capture move directly
    await page.goto("/?scenario=ludo&at=capture-ready&as=player-1");
    const captureBtn = page.locator('[data-token-choice][data-capture="true"]');
    await expect(captureBtn).toHaveCount(1);
    await expect(
      page.locator('[data-token-seat="1"][data-token-space="track-28"]'),
    ).toHaveCount(1);
    await activate(captureBtn, isMobile);
    await expect(
      page.locator('[data-token-seat="0"][data-token-space="track-28"]'),
    ).toHaveCount(1);
    await expect(
      page.locator('[data-token-seat="1"][data-token-space="yard-1-0"]'),
    ).toHaveCount(1);
    // Bonus roll after capture keeps Red rolling
    await expect(page.getByRole("button", { name: "Roll Die" })).toBeEnabled();

    expect(errors).toEqual([]);
  });

  test("live play automatically advances AI bot opponents and returns turn to Red", async ({
    page,
    isMobile,
  }) => {
    const errors: string[] = [];
    page.on("console", (msg) => {
      if (msg.type() === "error") errors.push(`console: ${msg.text()}`);
    });
    page.on("pageerror", (err) => errors.push(`pageerror: ${err.message}`));

    await page.goto("/");
    await expect(page.locator('[data-ludo-board="main"]')).toBeVisible();
    await assertNoOverflow(page);

    const modeToggle = page.getByRole("button", { name: "vs 3 Bots" }).first();
    await expect(modeToggle).toBeVisible();
    await expect(modeToggle).toHaveAttribute("aria-pressed", "true");

    const rollButton = page.getByRole("button", { name: "Roll Die" });
    const die = page.locator("[data-roll-seq]");
    await expect(rollButton).toBeEnabled();
    await expect(die).toHaveAttribute("data-roll-seq", "0");

    // Take Red's opening turn (including any bonus move/roll if Red rolls a 6).
    for (let attempt = 0; attempt < 4; attempt += 1) {
      if ((await rollButton.isVisible()) && (await rollButton.isEnabled())) {
        const beforeSeq = (await die.getAttribute("data-roll-seq")) ?? "";
        await activate(rollButton, isMobile);
        await expect(die).not.toHaveAttribute("data-roll-seq", beforeSeq);
      }
      const moveChoice = page.locator("[data-token-choice]").first();
      await expect
        .poll(
          async () => {
            if (await moveChoice.isVisible()) return "move";
            if (
              await page
                .getByText(/No legal move\.|Turn lost!|\(Bot\)/)
                .isVisible()
            ) {
              return "passed";
            }
            return "rolling";
          },
          { timeout: 5_000 },
        )
        .not.toBe("rolling");
      if (await moveChoice.isVisible()) {
        await activate(moveChoice, isMobile);
        await expect(rollButton).toBeEnabled({ timeout: 5_000 });
        continue;
      }
      break;
    }

    const seqAfterRed = Number(await die.getAttribute("data-roll-seq"));
    expect(seqAfterRed).toBeGreaterThanOrEqual(1);

    // Bots should play automatically without showing manual seat-switch buttons.
    await expect(page.getByRole("button", { name: /^Play as / })).toHaveCount(
      0,
    );

    // Wait for Blue, Yellow, and Green bots to complete their turns and return to Red.
    await expect(rollButton).toBeEnabled({ timeout: 25_000 });
    const seqAfterBots = Number(await die.getAttribute("data-roll-seq"));
    expect(seqAfterBots).toBeGreaterThanOrEqual(seqAfterRed + 3);
    await assertNoOverflow(page);

    expect(errors).toEqual([]);
  });
});
