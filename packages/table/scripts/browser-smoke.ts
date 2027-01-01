import { expectStableBounds } from "./layout-proof.ts";
import {
  proveFreePlayLook,
  proveFreePlaySearch,
  proveOpponentLook,
} from "./free-play-deck-proof.ts";
import { proveMarketTable } from "./market-table-proof.ts";
import { provePhoneTable } from "./phone-table-proof.ts";
import { proveFreePlayLocale } from "./free-play-locale-proof.ts";
import {
  proveLiveTableControls,
  proveStandaloneSurface,
} from "./standalone-surface-proof.ts";
import { proveZoneActions } from "./zone-actions-proof.ts";
import { proveControlsGuide } from "./controls-guide-proof.ts";
import {
  proveCardSelection,
  proveLandscapeCardMenu,
  proveSelectionToolbar,
} from "./card-selection-proof.ts";
import { provePrivateTiles } from "./private-tiles-proof.ts";
import {
  perPlayerInstanceId,
  tileSpaceId,
} from "@dreamboard-games/sdk/reducer";
import { z } from "zod";
import { proveCardDrag } from "./card-drag-proof.ts";
import {
  proveDraw,
  proveDrawLifecycle,
  proveShuffleRiffle,
  proveDrawTouchActivation,
  proveHostDraw,
  proveReducedCardMotion,
  proveSteadyTuckedHand,
} from "./draw-proof.ts";
import { proveCardActionComposition } from "./card-actions-proof.ts";
import { proveCardControl } from "./card-control-proof.ts";
import {
  proveCrowdedHand,
  proveHand,
  proveHandSlide,
  proveHandTap,
} from "./hand-proof.ts";
import { proveHandSorting } from "./hand-sorting-proof.ts";
import {
  proveCardBrowsing,
  proveResponsiveBrowsing,
  proveLimitedCardPreview,
} from "./card-browsing-proof.ts";
import {
  proveBrowserDrag,
  proveEmbeddedBrowserDrag,
} from "./card-browser-drag-proof.ts";
import { proveCardPile } from "./card-pile-proof.ts";
import { proveCardRow } from "./card-row-proof.ts";
import { proveHandReorder } from "./hand-reorder-proof.ts";
import { proveCardLandings } from "./card-landing-proof.ts";
import { proveCardSnapping } from "./card-snap-proof.ts";
import { proveHandPickup } from "./hand-pickup-proof.ts";
import {
  proveHandChoreography,
  proveHandMenuHold,
  proveHandReading,
} from "./hand-choreography-proof.ts";
import { chromium, expect, webkit } from "@playwright/test";
import { spawn } from "node:child_process";
import { fileURLToPath } from "node:url";
import { mkdir } from "node:fs/promises";
const root = fileURLToPath(new URL("..", import.meta.url));
const server = spawn(
  process.execPath,
  [
    `${root}/node_modules/vite/bin/vite.js`,
    "preview",
    "--outDir",
    "build/storybook",
    "--host",
    "127.0.0.1",
    "--port",
    "6008",
    "--strictPort",
  ],
  { cwd: root, stdio: "pipe" },
);
const base = "http://127.0.0.1:6008";
let browser;
try {
  for (let attempt = 0; ; attempt++) {
    try {
      if ((await fetch(`${base}/index.json`)).ok) break;
    } catch {
      /* Wait for local preview startup. */
    }
    if (attempt >= 100) throw new Error("Storybook preview failed to start");
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
  browser = await chromium.launch(process.env.CI ? {} : { channel: "chrome" });
  await proveStandaloneSurface(browser);
  await proveLiveTableControls(browser);
  const safari = await webkit.launch();
  try {
    await proveControlsGuide(safari, base);
  } finally {
    await safari.close();
  }
  const errors: string[] = [];
  const index = (await (await fetch(`${base}/index.json`)).json()) as {
    entries: Record<string, { id: string; type: string }>;
  };
  const stories = Object.values(index.entries).filter(
    (entry) => entry.type === "story",
  );
  await mkdir(`${root}/build/screenshots`, { recursive: true });
  for (const { name, width, height, touch } of [
    { name: "phone", width: 390, height: 844, touch: true },
    { name: "landscape", width: 844, height: 390, touch: true },
    { name: "desktop", width: 1280, height: 800, touch: false },
  ]) {
    const page = await browser.newPage({
      viewport: { width, height },
      hasTouch: touch,
      isMobile: touch,
    });
    page.on("pageerror", (error) => errors.push(error.message));
    for (const story of stories) {
      await page.goto(`${base}/iframe.html?id=${story.id}&viewMode=story`);
      await expect(page.locator("#storybook-root > *").first()).toBeVisible();
      await expect(page.locator(".sb-errordisplay")).not.toBeVisible();
      if (
        name === "desktop" &&
        story.id.startsWith("table-free-play-locales--")
      )
        await proveFreePlayLocale(
          page,
          story.id.endsWith("--japanese") ? "ja" : "en",
        );
      if (
        name === "phone" &&
        story.id === "table-free-play-phone-table--card-battler"
      ) {
        await provePhoneTable(page);
        await page.setViewportSize({ width, height });
      }
      if (
        name === "desktop" &&
        story.id.startsWith("table-free-play-market-table--")
      ) {
        await proveMarketTable(page);
        await page.setViewportSize({ width, height });
      }
      if (story.id.startsWith("table-free-play-decks--")) {
        const locale = story.id.endsWith("-japanese") ? "ja" : "en";
        if (story.id.includes("--opponent"))
          await proveOpponentLook(page, locale);
        else {
          await proveFreePlayLook(page, locale);
          await proveFreePlaySearch(page, locale);
        }
      }
      if (
        story.id ===
        "table-free-play-dice-card-slots--free-play-table-with-trays-and-slots"
      ) {
        const card = page.getByRole("button", { name: "Attack of Goblins" });
        if (name === "desktop") {
          const face = card.locator(".db-free-play-card");
          await card.press("q");
          await expect(face).toHaveAttribute("data-card-rotation", "270");
          await expect(card).toBeFocused();
          await expect(card).toHaveCSS("outline-style", "none");
          await expect(face).toHaveCSS("outline-style", "solid");
          await card.press("e");
          await expect(face).not.toHaveAttribute("data-card-rotation");
          await expect(face).toHaveCSS("outline-style", "solid");
          await page.keyboard.press("Tab");
          await expect(face).toHaveCSS("outline-style", "none");
        }
        if (touch) {
          // Narrow tables keep the − and + controls behind the counter.
          const counter = page
            .locator(".db-table-dock button.db-free-play-counter-chip:visible")
            .first();
          if (await counter.count()) await counter.tap();
          const step = page.getByRole("button", { name: "Increase HP" });
          expect((await step.boundingBox())!.width).toBeGreaterThanOrEqual(44);
          expect((await step.boundingBox())!.height).toBeGreaterThanOrEqual(44);
          await page.keyboard.press("Escape");
        }
        const deck = page.getByRole("button", {
          name: "Encounter Deck actions",
        });
        if (touch) await deck.tap();
        else await deck.press("Enter");
        const popup = page.getByRole("dialog", {
          name: "Encounter Deck actions",
        });
        await expect(popup).toBeInViewport({ ratio: 1 });
        await expect(popup.locator(".db-card-action-arrow, kbd")).toHaveCount(
          0,
        );
        await expect(popup.locator(".db-toolbar-item > svg")).toHaveCount(3);
        await expect(popup.locator(".db-toolbar-caption")).toHaveText([
          "Draw",
          "Deal…",
          "Shuffle",
        ]);
        const draw = popup.getByRole("button", { name: "Draw" });
        const shuffle = popup.getByRole("button", { name: "Shuffle" });
        if (!touch) {
          await expect(draw).toHaveAttribute("aria-keyshortcuts", "1");
          await expect(shuffle).toHaveAttribute("title", "Shuffle (R)");
        }
        expect((await draw.boundingBox())!.y).toBe(
          (await shuffle.boundingBox())!.y,
        );
        const background = await popup.evaluate(
          (el) => getComputedStyle(el).backgroundColor,
        );
        if (touch) await shuffle.tap();
        else await shuffle.click();
        await expect(popup).toHaveCount(0);
        await card.press("Enter");
        const cardMenu = page.getByRole("menu", { name: "Card actions" });
        await expect(cardMenu).toHaveCSS("background-color", background);
        const more = cardMenu.getByRole("menuitem", { name: "More actions" });
        if (touch) await more.tap();
        else await more.click();
        const overflow = page.getByRole("menu", { name: "More actions" });
        const sendBack = overflow.getByRole("menuitem", {
          name: "Send to back",
        });
        await expect(sendBack).toBeInViewport({ ratio: 1 });
        if (touch)
          expect((await sendBack.boundingBox())!.height).toBeGreaterThanOrEqual(
            44,
          );
        if (touch) await sendBack.tap();
        else await sendBack.click();
        await expect(overflow).toHaveCount(0);
        await expect(cardMenu).toHaveCount(0);
      }
      if (story.id === "table-tablestage--tutorial-banner") {
        const coach = page.getByRole("region", { name: "Learn the table" });
        const banner = coach.locator(".db-stage-banner");
        await expect(coach.getByText("First move")).toBeVisible();
        await expect(coach.getByText("How to play")).toHaveCount(0);
        const controls = coach.locator("button");
        await expect(controls).toHaveCount(3);
        await expect(coach.locator(".db-tutorial-chevron")).toHaveCSS(
          "width",
          "32px",
        );
        const positions = await controls.evaluateAll((buttons) =>
          buttons.map((button) => {
            const { y, height } = button.getBoundingClientRect();
            return [y, height];
          }),
        );
        expect(positions).toEqual([
          [8, 44],
          [8, 44],
          [8, 44],
        ]);
        await expect(banner).toHaveText("Round oneYou lead");
        await expect(banner).toHaveAttribute("data-tone", "win");
        await expect(banner).toBeInViewport({ ratio: 1 });
        await expect(
          coach.getByText("Play a card from your hand."),
        ).toBeInViewport({ ratio: 1 });
        await page.locator(".db-stage-hand [data-value]").first().click();
        await expect(
          page.getByRole("button", { name: "Inspect card" }),
        ).toBeVisible();
        await coach.getByRole("button", { name: "Continue" }).click();
        await expect(banner).toHaveCount(0);
        // The padding around the compact icon is still tappable.
        await coach.getByRole("button", { name: "Back", exact: true }).click({
          position: { x: 3, y: 22 },
        });
        await expect(banner).toBeVisible();
        await coach.getByRole("button", { name: "Continue" }).click();
        await coach.getByRole("button", { name: "Replay tutorial" }).click();
        await expect(banner).toBeVisible();
        await coach.getByRole("button", { name: "Skip" }).click();
        await expect(coach).toHaveCount(0);
      }
      if (story.id === "table-tablestage--tutorial-over-game-popup") {
        await expect(
          page.getByRole("dialog", { name: "Game over" }),
        ).toBeVisible();
        // These clicks fail if the pop-up covers the lesson.
        await page.getByRole("button", { name: "Continue" }).click();
        await page.getByRole("button", { name: "Replay tutorial" }).click();
        await page.getByRole("button", { name: "Skip" }).click();
        await expect(
          page.getByRole("region", { name: "Learn the table" }),
        ).toHaveCount(0);
      }
      if (story.id === "table-tablestage--committed-choice") {
        const card = page.locator(".db-stage-hand [data-value]").first();
        const id = await card.getAttribute("data-value");
        await card.click();
        await page
          .locator("footer")
          .getByRole("button", { name: "Send card", exact: true })
          .click();
        const dialog = page.getByRole("dialog", { name: "Send card" });
        await expect(dialog).toContainText("Step 2 of 2");
        await expect(dialog.getByLabel("Saved choices")).toContainText(id!);
        await dialog
          .getByRole("button", { name: "Table centre", exact: true })
          .click();
        await dialog.locator('[data-action="submit"]').click();
        await expect(dialog).toHaveCount(0);
        await expect(
          page.getByRole("region", { name: "Played cards" }),
        ).toContainText(id!);
      }
      if (story.id === "table-tablestage--fanned" && name === "phone") {
        await page.getByRole("button", { name: /Browse .* cards/ }).click();
        await page
          .getByRole("dialog")
          .locator('[data-value^="hearts-"]')
          .first()
          .click();
        await expect(page.getByRole("dialog")).toHaveCount(0);
        await page
          .locator("footer")
          .getByRole("button", { name: "Inspect card" })
          .click();
        await expect(
          page.getByRole("dialog", { name: "Card inspection" }),
        ).toContainText("hearts-");
        await page
          .getByRole("button", { name: "Close card inspection" })
          .click();
        await page
          .locator("footer")
          .getByRole("button", { name: "Play", exact: true })
          .click();
        await expect(
          page.getByRole("region", { name: "Played cards" }),
        ).toContainText("hearts-");
      }
      if (story.id === "table-tablestage--direct-play") {
        const header = page.locator(".db-table-table-top");
        await expect(header).toBeVisible();
        const before = await header.boundingBox();
        const policy = await page.evaluate(() => {
          const root = document.documentElement;
          const controls = getComputedStyle(root)
            .getPropertyValue("--db-host-controls")
            .trim();
          root.style.setProperty("--db-host-inset-top", "44px");
          return controls;
        });
        expect(policy).toBe("corners");
        const band = await header.boundingBox();
        expect(band!.y).toBe(before!.y + 44);
        await page.evaluate(() =>
          document.documentElement.setAttribute("data-db-host-corners", ""),
        );
        const shared = await header.boundingBox();
        expect(shared!.y).toBe(before!.y);
        expect(shared!.x).toBeGreaterThanOrEqual(44);
        expect(shared!.x + shared!.width).toBeLessThanOrEqual(width - 44);
        expect(shared!.height).toBeGreaterThanOrEqual(44);
        const dock = page.locator(".db-stage-actions");
        await expect(
          dock.getByRole("button", { name: "Play", exact: true }),
        ).toBeDisabled();
        await expectStableBounds(dock, async () => {
          const heart = page
            .locator('.db-stage-hand [data-value^="hearts-"]')
            .first();
          const id = await heart.getAttribute("data-value");
          await heart.click();
          await expect(heart).toHaveAttribute("aria-pressed", "true");
          await expect(page.getByRole("menu")).toHaveCount(0);
          await dock.getByRole("button", { name: "Inspect card" }).click();
          await expect(
            page.getByRole("dialog", { name: "Card inspection" }),
          ).toBeVisible();
          await page
            .getByRole("button", { name: "Close card inspection" })
            .click();
          await dock.getByRole("button", { name: "Play", exact: true }).click();
          await expect(
            page.getByRole("region", { name: "Played cards" }),
          ).toContainText(id!);
        });
        expect(
          await page.evaluate(
            () =>
              document.documentElement.scrollHeight <= innerHeight &&
              document.documentElement.scrollWidth <= innerWidth,
          ),
        ).toBe(true);
      }
      if (story.id === "table-gametable--standard") {
        const table = page.locator('main[data-phase="passing"]');
        await expect(table).toBeVisible();
        const hand = table
          .locator(
            '[data-zone-id="hand"][data-host-id="player-1"][data-display="hand"]',
          )
          .first();
        await expect(
          hand.getByRole("button", { name: "Browse 13 cards" }),
        ).toBeVisible();
        await expect(
          hand
            .locator("button[data-card] [data-card-type][data-card-state]")
            .first(),
        ).toBeVisible();
        if (name === "phone") {
          const bar = table.locator(".db-table-player-bar");
          await bar.evaluate((el) =>
            el.style.setProperty("--db-player-bar-min-height", "88px"),
          );
          await expect(bar).toHaveCSS("height", "88px");
          await expectStableBounds(bar, async () => {
            const controls = table.locator(".db-table-turn-controls");
            await controls.evaluate((el) => (el.style.display = "none"));
            await expect(controls).toBeHidden();
            await controls.evaluate((el) => el.style.removeProperty("display"));
          });
          await bar.evaluate((el) =>
            el.style.removeProperty("--db-player-bar-min-height"),
          );
        }
        if (name === "desktop") {
          // A mounted fan carries a measured width across the grid-to-column switch.
          const first = hand.locator("button[data-card]").first();
          await page.setViewportSize({ width: 320, height: 568 });
          await expect(first).toBeInViewport();
          await expect(table.locator(".db-table-hand-row")).toHaveCSS(
            "width",
            "320px",
          );
          await page.setViewportSize({ width, height });
          await expect(first).toBeInViewport();
        }
      }
      if (touch && story.id.startsWith("table-card-browsing--"))
        await proveCardBrowsing(
          page,
          story.id,
          `${root}/build/screenshots/${name}-${story.id}.png`,
        );
      if (
        name === "desktop" &&
        [
          "table-card-browsing--row-top",
          "table-card-browsing--hand-top",
        ].includes(story.id)
      )
        await proveResponsiveBrowsing(page);
      if (name === "phone" && story.id === "table-card-browsing--row-top")
        await proveLimitedCardPreview(
          page,
          `${root}/build/screenshots/phone-card-browsing-compact.png`,
        );
      if (story.id === "table-card-pile--pickup-and-landing") {
        await proveCardPile(page, touch);
        if (!touch) {
          await page.emulateMedia({ reducedMotion: "reduce" });
          await page.reload();
          await proveCardPile(page, false);
          await page.emulateMedia({ reducedMotion: "no-preference" });
        }
      }
      if (story.id === "table-card-row--ordered-positions") {
        await proveCardRow(page, touch);
        await page.reload();
        await proveBrowserDrag(page, touch);
      }
      if (story.id === "table-card-actions--eligibility-and-composition")
        await proveCardActionComposition(page);
      if (story.id === "table-zone-actions--authored-actions")
        await proveZoneActions(page, touch);
      if (story.id === "card-selection--selection-toolbar") {
        await proveSelectionToolbar(page, touch);
        if (name === "landscape") {
          await proveLandscapeCardMenu(page);
          await page.setViewportSize({ width, height });
        }
      }
      if (story.id === "card-selection--marquee-and-group-drop" && !touch)
        await proveCardSelection(page);
      if (story.id.startsWith("actual-scenarios--")) {
        await expect(page.getByTestId("scenario-view")).toBeAttached();
        const phases: Record<string, string> = {
          "host-hands": "play",
          "hearts-passing": "passing",
          "hearts-opening": "passing",
          "hearts-sealed-pass": "passing",
          "hearts-first-trick": "playing",
          "hearts-mid-hand": "playing",
          "hearts-developed": "playing",
          "hearts-game-over": "gameOver",
          "hex-bandits-checkpoint": "moveBandits",
          "hex-setup-targets": "setupCamp",
          "hex-opening": "setupCamp",
          "resource-partial-draft": "play",
          "number-steppers": "play",
          "many-value-editors": "play",
          "player-board-targets": "play",
          "generic-board-spaces": "play",
          "card-drag-drop": "play",
          "hex-discard": "discardBarrier",
          "hex-production": "main",
          "hex-growing-network": "main",
          "hex-developed": "main",
          "hex-game-over": "gameOver",
          "hex-depot": "main",
          "hex-trade": "pendingTrade",
        };
        const expected = phases[story.id.replace("actual-scenarios--", "")];
        expect(expected, `Expected phase for ${story.id}`).toBeDefined();
        await expect(page.getByRole("heading", { level: 2 })).toHaveText(
          expected,
        );
        await expect(page.getByRole("alert")).toHaveCount(0);
        for (const control of await page
          .locator(
            '[data-slot="button"], [data-slot="input"], [data-slot="native-select"]',
          )
          .all()) {
          if (await control.isVisible()) {
            expect(
              (await control.boundingBox())!.height,
            ).toBeGreaterThanOrEqual(44);
          }
        }
      }
      if (story.id === "table-primitives--controls") {
        const primary = page.getByRole("button", { name: "Primary action" });
        await expect(primary).toHaveCSS("height", "44px");
        await expect(primary).toHaveCSS("background-color", "rgb(35, 87, 106)");
        await expect(
          page.getByRole("button", { name: "Unavailable" }),
        ).toBeDisabled();
        await page.evaluate(() =>
          document.documentElement.classList.add("dark"),
        );
        await expect(primary).toHaveCSS(
          "background-color",
          "rgb(171, 213, 225)",
        );
        await page.evaluate(() =>
          document.documentElement.classList.remove("dark"),
        );
        await primary.focus();
        await expect(primary).toBeFocused();
        await page.getByRole("spinbutton", { name: "Quantity" }).fill("3");
        await expect(
          page.getByRole("spinbutton", { name: "Quantity" }),
        ).toHaveValue("3");
        await expect(page.getByRole("combobox", { name: "Seat" })).toHaveCSS(
          "height",
          "44px",
        );
      }
      if (story.id.endsWith("--image-cards")) {
        // A back with the game's art draws the image, not the plain pattern.
        const back = page.getByTestId("back-art");
        await expect(back).toHaveAccessibleName("Face-down card");
        await expect(back.locator("img")).toBeVisible();
        await expect(back).not.toHaveClass(/db-card-back/);
        const fireball = page.getByRole("button", { name: "Inspect Fireball" });
        await expect(fireball.locator("img")).toHaveCSS("filter", "none");
        await expect(fireball.locator("img")).not.toHaveCSS(
          "box-shadow",
          "none",
        );
        await fireball.click();
        const dialog = page.getByRole("dialog", { name: "Card inspection" });
        await expect(dialog.locator("img")).toHaveCSS("filter", "none");
        await dialog
          .getByRole("button", { name: "Close card inspection" })
          .click();
        await expect(fireball).toBeFocused();
      }
      if (story.id.endsWith("--seats")) {
        const ada = page.getByRole("region", { name: "Ada Lovelace (you)" });
        await expect(ada).toHaveAttribute("data-active", "true");
        await expect(ada).toContainText("your turn");
        await expect(ada.locator(".db-seat-avatar")).toHaveText("AL");
        await expect(
          page.getByRole("region", { name: "Lin", exact: true }),
        ).toContainText("7 cards");
        await expect(page.locator("[data-player=sam]")).toContainText("1 card");
      }
      if (story.id.endsWith("--piles")) {
        const draw = page.getByRole("figure", { name: "Draw pile 18 cards" });
        await expect(draw.locator(".db-pile-edge")).toHaveCount(3);
        await expect(draw.locator(".db-pile-count")).toHaveText("18");
        const empty = page.getByRole("figure", { name: "Tricks empty" });
        await expect(empty).toHaveAttribute("data-empty", "true");
        await expect(empty.locator(".db-pile-count")).toHaveCount(0);
      }
      if (story.id.endsWith("--move-notice")) {
        const moves = page.getByRole("region", { name: "Moves" });
        const notices = moves.locator(".db-move-notice");
        await expect(notices).toHaveText(["Lin played the 7 of clubs"]);
        await expect(notices.first()).toHaveAttribute("data-seat", "2");
        await expect
          .poll(async () => {
            const box = (await notices.first().boundingBox())!;
            return Math.abs(box.x + box.width / 2 - width / 2);
          })
          .toBeLessThan(1);
        await page.getByRole("button", { name: "Sam draws" }).click();
        await expect(notices).toHaveCount(2);
        // Notices leave by themselves.
        await expect(notices).toHaveCount(0, { timeout: 6000 });
      }
      if (story.id.endsWith("--game-results")) {
        await expect(
          page.getByRole("heading", { name: "Ada and Lin tie" }),
        ).toBeVisible();
        await expect(
          page.getByRole("table", { name: "Final standings" }),
        ).toBeVisible();
        await expect(
          page.getByRole("button", { name: "Play again" }),
        ).toBeVisible();
      }
      if (story.id.endsWith("composed-selection")) {
        const button = page.getByRole("button", {
          name: "Select ace of hearts",
        });
        await button.focus();
        await page.keyboard.press("Space");
        await expect(button).toHaveAttribute("aria-pressed", "true");
        await page.keyboard.press("Enter");
        await expect(button).toHaveAttribute("aria-pressed", "false");
      }
      if (story.id.endsWith("consumer-composition")) {
        const card = page.getByTestId("utility-card");
        await expect(card).toHaveCSS("width", "180px");
        await expect(card).toHaveCSS("border-radius", "0px");
        await expect(card).toHaveCSS("--tw-shadow", "0 0 #0000");
        for (const kind of ["square"]) {
          const overlay = page.getByTestId(`${kind}-overlay`);
          await expect(overlay).toHaveCSS("fill", "rgb(255, 165, 0)");
          await expect(overlay).toHaveCSS("stroke", "rgb(128, 0, 128)");
          await expect(overlay).toHaveCSS("stroke-width", "7px");
          const label = page.getByTestId(`${kind}-label`);
          await expect(label).toHaveCSS("fill", "rgb(255, 0, 0)");
          await expect(label).toHaveCSS("font-family", "monospace");
          await expect(label).toHaveCSS("font-size", "18px");
          await expect(label).toHaveCSS("pointer-events", "all");
        }
      }
      if (
        story.id.endsWith("player-board-targets") ||
        story.id.endsWith("generic-board-spaces")
      ) {
        const targets = ["player-1", "player-2"].map((playerId) => ({
          boardId: perPlayerInstanceId("board", "mat", playerId),
          spaceId: story.id.endsWith("generic-board-spaces")
            ? "slot"
            : tileSpaceId(
                perPlayerInstanceId("tile", "cell", playerId),
                "slot",
              ),
        }));
        const [ownBoard, opponentBoard] = await page.evaluate(
          (values) => values.map((value) => CSS.escape(value.boardId)),
          targets,
        );
        // Tiled space references belong to the current seat frame; never reconstruct them from inventory IDs.
        const own = page
          .locator(`[data-board="${ownBoard}"][data-action="select"]`)
          .first();
        const opponent = page
          .locator(`[data-board="${opponentBoard}"][data-action="select"]`)
          .first();
        await own.focus();
        await page.keyboard.press("Enter");
        await expect(own).toHaveAttribute("aria-pressed", "true");
        await expect(opponent).toHaveAttribute("aria-pressed", "false");
        await opponent.click();
        await expect(opponent).toHaveAttribute("aria-pressed", "true");
        await page
          .locator('[data-action="submit"][data-interaction="play.choose"]')
          .click();
        await expect(page.getByTestId("scenario-view")).toContainText(
          `"selected":${JSON.stringify(targets)}`,
        );
      }
      if (story.id === "private-tiles--expedition")
        await provePrivateTiles(page, touch);
      if (story.id === "boards-tri-hex--island") {
        await expect(page.locator("[data-tile-outline]")).toHaveCount(13);
        await expect(page.locator("[data-trihex-space]")).toHaveCount(37);
        const target = page
          .locator("svg [data-action=select]")
          .filter({ has: page.locator("[data-trihex-space]") })
          .first();
        if (touch) await target.tap();
        else await target.press("Enter");
        await expect(page.locator("[data-trihex-selection-count]")).toHaveText(
          "1",
        );
        for (const art of await page.locator("[data-tile-art]").all()) {
          const rotation = await art.getAttribute("data-rotation-degrees");
          await expect(art).toHaveAttribute(
            "transform",
            new RegExp(`^rotate\\(${rotation} `),
          );
        }
      }
      // Gesture proofs run on a portrait phone and a desktop.
      if (story.id.endsWith("host-hands") && name !== "landscape")
        await proveHostDraw(page, touch);
      if (story.id.endsWith("card-drag-drop") && name !== "landscape")
        await proveCardDrag(page, touch);
      if (story.id.endsWith("fanned-hand") && name === "landscape") {
        await proveHandChoreography(
          page,
          touch,
          `${root}/build/screenshots/${story.id}-${name}`,
        );
        await page.reload();
      }
      if (story.id.endsWith("fanned-hand") && name !== "landscape") {
        await proveHandPickup(
          page,
          touch,
          `${root}/build/screenshots/${story.id}-${name}`,
        );
        await page.reload();
        await proveHandChoreography(
          page,
          touch,
          `${root}/build/screenshots/${story.id}-${name}`,
        );
        await page.reload();
        await proveHandMenuHold(page, touch);
        await page.reload();
        await proveCardControl(page, touch);
        await page.reload();
        await proveHand(page, touch);
        await page.reload();
        if (touch) {
          await proveHandSlide(page);
          await page.reload();
          await proveHandTap(page);
          await page.reload();
        }
        await proveDraw(page, touch, false);
        if (!touch) await proveReducedCardMotion(page);
      }
      if (story.id === "game-feel-hand--crowded-hand") {
        await proveCrowdedHand(page, touch, name === "phone");
        await page.reload();
        await proveBrowserDrag(page, touch, true);
        if (name === "phone") {
          await proveEmbeddedBrowserDrag(page, base);
          await page.goto(`${base}/iframe.html?id=${story.id}&viewMode=story`);
        }
      }
      if (story.id.endsWith("--sorting-hand") && name === "desktop")
        await proveHandSorting(page, touch, false);
      if (story.id.endsWith("--sorting-tucked-hand") && name === "phone")
        await proveHandSorting(page, touch, true);
      if (story.id.endsWith("--tucked-draws") && name !== "landscape")
        await proveSteadyTuckedHand(page);
      if (story.id.endsWith("--reordering-hand") && name !== "landscape")
        await proveHandReorder(page, touch);
      if (
        story.id.endsWith("card-landings--pending-drop") &&
        name !== "landscape"
      ) {
        await proveCardLandings(page, touch);
        if (!touch) {
          await page.emulateMedia({ reducedMotion: "reduce" });
          await page.reload();
          await proveCardLandings(page, false);
          await page.emulateMedia({ reducedMotion: "no-preference" });
        }
      }
      if (
        story.id.endsWith("card-snapping--piles-and-zones") &&
        name !== "landscape"
      )
        await proveCardSnapping(page, touch);
      if (story.id.endsWith("--reordering-open-hand") && name === "desktop")
        await proveHandReorder(page, touch);
      if (story.id.endsWith("pending-draw") && name !== "landscape")
        await proveDraw(page, touch, true);
      if (story.id.endsWith("draw-lifecycle")) {
        await proveShuffleRiffle(page);
        await page.reload();
        if (name !== "landscape") await proveDrawLifecycle(page, touch);
      }
      if (story.id.endsWith("empty-hand") && name !== "landscape") {
        if (touch) await proveDrawTouchActivation(page);
        await proveDraw(page, touch, true, 0);
      }
      if (story.id.endsWith("--text-hand") || story.id.endsWith("--wide-hand"))
        await proveHandReading(page, touch, {
          readable: `${root}/build/screenshots/${story.id}-${name}-readable.png`,
          inspection: `${root}/build/screenshots/${story.id}-${name}-inspection.png`,
        });
      if (story.id.endsWith("hearts-passing")) {
        await expect(
          page.getByRole("heading", { name: "passing", exact: true }),
        ).toBeVisible();
        const card = page
          .locator(".db-hand button[data-card]:not(:disabled)")
          .first();
        await expect(card.locator("..")).not.toHaveAttribute(
          "aria-disabled",
          "true",
        );
        await card.focus();
        await page.keyboard.press("Space");
        await expect(card).toHaveAttribute("aria-pressed", "true");
      }
      if (story.id.endsWith("hex-bandits-checkpoint")) {
        const svg = page.getByRole("group", { name: "Board", exact: true });
        await expect(svg).toBeVisible();
        const bounds = (await svg.boundingBox())!;
        const cursor = {
          x: bounds.x + bounds.width * 0.53,
          y: bounds.y + bounds.height * 0.43,
        };
        const local = await svg.evaluate((element, cursor) => {
          const svg = element as SVGSVGElement;
          const point = svg.createSVGPoint();
          point.x = cursor.x;
          point.y = cursor.y;
          const local = point.matrixTransform(
            svg.querySelector("g")!.getScreenCTM()!.inverse(),
          );
          return { x: local.x, y: local.y };
        }, cursor);
        const group = svg.locator(":scope > g");
        const before = await group.getAttribute("transform");
        const scroll = await page.evaluate(() => scrollY);
        await page.mouse.move(cursor.x, cursor.y);
        await page.mouse.wheel(0, -100);
        await expect(group).not.toHaveAttribute("transform", before!);
        const screen = () =>
          svg.evaluate((element, local) => {
            const svg = element as SVGSVGElement;
            const point = svg.createSVGPoint();
            point.x = local.x;
            point.y = local.y;
            const screen = point.matrixTransform(
              svg.querySelector("g")!.getScreenCTM()!,
            );
            return { x: screen.x, y: screen.y };
          }, local);
        const anchored = await screen();
        expect(Math.abs(anchored.x - cursor.x)).toBeLessThan(1);
        expect(Math.abs(anchored.y - cursor.y)).toBeLessThan(1);
        expect(await page.evaluate(() => scrollY)).toBe(scroll);
        await page.mouse.move(bounds.x + 2, bounds.y + 2);
        await page.mouse.down();
        await page.mouse.move(bounds.x + 42, bounds.y + 27, { steps: 3 });
        await page.mouse.up();
        const moved = await screen();
        expect(Math.abs(moved.x - anchored.x - 40)).toBeLessThan(1);
        expect(Math.abs(moved.y - anchored.y - 25)).toBeLessThan(1);
      }
      if (story.id.endsWith("number-steppers")) {
        const count = page.getByRole("spinbutton", {
          name: "Count",
          exact: true,
        });
        const increaseCount = page.getByRole("button", {
          name: "Increase Count",
        });
        const decreaseCount = page.getByRole("button", {
          name: "Decrease Count",
        });
        const fraction = page.getByRole("spinbutton", {
          name: "Fraction",
          exact: true,
        });
        const increaseFraction = page.getByRole("button", {
          name: "Increase Fraction",
        });
        const submit = page.locator('[data-action="submit"]');
        await expect(decreaseCount).toBeDisabled();
        for (const value of ["0", "2", "4", "4"]) {
          await increaseCount.click();
          await expect(count).toHaveValue(value);
        }
        for (const value of ["0.25", "0.5", "0.75", "0.75"]) {
          await increaseFraction.click();
          await expect(fraction).toHaveValue(value);
        }
        await fraction.fill("0.6");
        await expect(submit).toBeDisabled();
        await increaseFraction.click();
        await expect(fraction).toHaveValue("0.75");
        await page.getByRole("button", { name: "Decrease Fraction" }).click();
        await expect(fraction).toHaveValue("0.5");
        await count.fill("3");
        await expect(submit).toBeDisabled();
        await decreaseCount.click();
        await expect(count).toHaveValue("2");
        await expect(submit).toBeEnabled();
        await submit.click();
        await expect(page.getByTestId("scenario-view")).toContainText(
          '"total":2.5',
        );
      }
      if (story.id.endsWith("many-value-editors")) {
        await page
          .getByRole("button", { name: "Add value", exact: true })
          .click();
        await page.getByLabel("Counts 1", { exact: true }).fill("2");
        await page
          .getByRole("button", { name: "Add value", exact: true })
          .click();
        await page.getByLabel("Counts 2", { exact: true }).fill("4");
        await page.getByLabel("Counts 1", { exact: true }).fill("");
        await expect(page.getByTestId("scenario-drafts")).toHaveText(
          JSON.stringify({ "play.batch": { counts: [4] } }),
        );
        await expect(page.getByLabel("Counts 2", { exact: true })).toHaveCount(
          0,
        );
        await expect(page.getByLabel("Counts 1", { exact: true })).toHaveValue(
          "4",
        );
        await page.getByLabel("Counts 1", { exact: true }).fill("2");
        await page
          .getByRole("button", { name: "Add allocation", exact: true })
          .click();
        await page.locator('[data-resource="wood"]').fill("3");
        await expect(page.getByTestId("scenario-drafts")).toHaveText(
          JSON.stringify({
            "play.batch": { counts: [2], bags: [{ wood: 3 }] },
          }),
        );
        await page.locator('[data-action="submit"]').click();
        await expect
          .poll(
            async () =>
              z
                .object({ total: z.number() })
                .parse(
                  JSON.parse(
                    (await page.getByTestId("scenario-view").textContent()) ??
                      "{}",
                  ),
                ).total,
          )
          .toBe(5);
      }
      if (story.id.endsWith("resource-partial-draft")) {
        const wood = page.locator('[data-resource="wood"]');
        const stone = page.locator('[data-resource="stone"]');
        const submit = page.locator(
          '[data-action="submit"][data-interaction="play.pay"]',
        );
        await expect(wood).toBeVisible();
        await expect(
          page.getByRole("button", { name: "Decrease Wood" }),
        ).toBeDisabled();
        await page.getByRole("button", { name: "Increase Wood" }).click();
        await expect(wood).toHaveValue("1");
        await expect(stone).toHaveValue("0");
        await expect(submit).toBeDisabled();
        await stone.fill("2");
        await expect(submit).toBeEnabled();
        await submit.click();
        await expect(submit).toBeEnabled();
        await expect(page.getByTestId("scenario-view")).toContainText(
          '"total":0',
        );
        await expect(stone).toHaveValue("2");
        await stone.fill("1");
        await submit.click();
        await expect(page.getByTestId("scenario-view")).toContainText(
          '"total":2',
        );
      }
      if (story.id.endsWith("hex-setup-targets")) {
        const hit = page.locator('[data-hit-area="vertex"]').first();
        await expect(hit).toBeVisible();
        const box = (await hit.boundingBox())!;
        expect(box.width).toBeGreaterThanOrEqual(23.9);
        expect(box.height).toBeGreaterThanOrEqual(23.9);
        const before = await page
          .getByRole("heading", { level: 2 })
          .textContent();
        const x = box.x + box.width / 2 + Math.min(10, box.width / 2 - 1);
        const y = box.y + box.height / 2;
        if (touch) await page.touchscreen.tap(x, y);
        else await page.mouse.click(x, y);
        await expect(page.getByRole("heading", { level: 2 })).not.toHaveText(
          before!,
        );
      }
      const fits = await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      );
      if (!fits) throw new Error(`Horizontal overflow: ${story.id} at ${name}`);
      await page.screenshot({
        path: `${root}/build/screenshots/${story.id}-${name}.png`,
        fullPage: true,
      });
    }
    await page.close();
  }
  expect(errors).toEqual([]);
  console.log(
    `Rendered ${stories.length} stories on a phone, a landscape phone and a desktop; gesture, keyboard and overflow checks passed.`,
  );
} finally {
  await browser?.close();
  server.kill("SIGTERM");
}
