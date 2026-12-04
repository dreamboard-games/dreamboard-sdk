import { expect, type Browser } from "@playwright/test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { fileURLToPath } from "node:url";
import { Seat, TableSurface } from "@dreamboard-games/table";

export async function proveStandaloneSurface(browser: Browser) {
  const page = await browser.newPage();
  try {
    const surface = renderToStaticMarkup(
      createElement(TableSurface, {
        players: [{ id: "viewer", name: "Viewer" }],
        viewerId: "viewer",
        zones: [
          {
            id: "hand",
            name: "Hand",
            scope: "perPlayer",
            visibility: "ownerOnly",
            layout: { display: "hand", size: "wide" },
          },
        ],
        renderZone: () =>
          createElement("span", {
            style: {
              display: "block",
              width: "var(--card-w-hand)",
              height: 50,
            },
          }),
        renderPlayer: (player) => player.name,
        controls: null,
      }),
    );
    await page.setContent(
      '<main style="width: 800px; height: 500px">' + surface + "</main>",
    );
    await page.addStyleTag({
      path: fileURLToPath(
        import.meta.resolve("@dreamboard-games/table/surface.css"),
      ),
    });
    const table = page.locator(".db-table-table");
    const row = page.locator(".db-table-hand-row");
    const slot = row.locator('[data-zone-id="hand"]');
    await expect(table).toHaveCSS("background-color", "rgb(231, 224, 211)");
    await expect(table).toHaveCSS("color", "rgb(43, 41, 37)");
    await expect(slot.locator("span")).toHaveCSS("width", "88px");
    const available = await row.evaluate((element) =>
      [...element.querySelectorAll(":scope > .db-table-seat-piles")].reduce(
        (width, piles) => width - piles.getBoundingClientRect().width,
        element.getBoundingClientRect().width,
      ),
    );
    const tableWidth = (await table.boundingBox())!.width;
    expect(available).toBeGreaterThan(tableWidth * 0.8);
    expect((await slot.boundingBox())!.width).toBeCloseTo(available, 0);
    await page.locator("main").evaluate((host) => {
      host.style.setProperty("--card-w-hand", "120px");
      host.style.setProperty("--table", "navy");
    });
    await expect(slot.locator("span")).toHaveCSS("width", "120px");
    await expect(table).toHaveCSS("background-color", "rgb(0, 0, 128)");
  } finally {
    await page.close();
  }
}

export async function proveLiveTableControls(browser: Browser) {
  const page = await browser.newPage({ hasTouch: true });
  try {
    const score = ["Energy 2", "Health 5"].map((label) =>
      createElement(
        "span",
        { key: label, className: "db-free-play-counter" },
        createElement("span", null, label),
        createElement("button", null, "−"),
        createElement("button", null, "+"),
      ),
    );
    const surface = renderToStaticMarkup(
      createElement(TableSurface, {
        players: [{ id: "viewer", name: "Player 1" }],
        viewerId: "viewer",
        zones: [
          {
            id: "battlefield",
            name: "Battlefield",
            scope: "shared",
            visibility: "public",
            layout: { display: "row", size: "wide" },
          },
        ],
        renderZone: () =>
          createElement(
            "div",
            { className: "db-table-zone", "data-display": "row" },
            createElement(
              "button",
              { className: "db-table-zone-label" },
              "Battlefield",
            ),
            createElement(
              "button",
              { className: "db-card-browse" },
              "Browse 18 cards",
            ),
          ),
        renderPlayer: () =>
          createElement(Seat, {
            playerId: "viewer",
            name: "Player 1",
            seat: 1,
            you: true,
            score,
          }),
        controls: createElement(
          "button",
          { style: { minWidth: "8rem", minHeight: "2.75rem" } },
          "End turn",
        ),
        utility: createElement(
          "button",
          { className: "db-table-help", "aria-label": "Controls" },
          "?",
        ),
      }),
    );
    await page.setContent(`<main class="db-table-game">${surface}</main>`);
    for (const stylesheet of ["styles.css", "free-play.css"]) {
      await page.addStyleTag({
        path: fileURLToPath(
          import.meta.resolve(`@dreamboard-games/table/${stylesheet}`),
        ),
      });
    }

    for (const width of [1280, 390, 320]) {
      await page.setViewportSize({ width, height: 800 });
      const controls = page.getByRole("button", { name: "Controls" });
      await controls.evaluate((button) => {
        button.removeAttribute("data-activated");
        button.addEventListener(
          "click",
          () => button.setAttribute("data-activated", ""),
          { once: true },
        );
      });
      await controls.tap();
      await expect(controls).toHaveAttribute("data-activated", "");
      const counter = page.locator(".db-free-play-counter").first();
      const [label, minus, plus] = await counter
        .locator(":scope > *")
        .evaluateAll((parts) =>
          parts.map((part) => {
            const { y, height } = part.getBoundingClientRect();
            return { y, height };
          }),
        );
      expect(minus.y).toBeCloseTo(plus.y);
      expect(label.height).toBeLessThan(plus.height);

      const row = page.locator(".db-table-zone");
      const outerRadius = await row.evaluate((element) =>
        parseFloat(getComputedStyle(element).borderTopLeftRadius),
      );
      const parent = (await row.boundingBox())!;
      for (const [name, edge] of [
        ["Battlefield", "left"],
        ["Browse 18 cards", "right"],
      ] as const) {
        const control = page.getByRole("button", { name, exact: true });
        const innerRadius = await control.evaluate((element) =>
          parseFloat(getComputedStyle(element).borderTopLeftRadius),
        );
        const child = (await control.boundingBox())!;
        const inset = child.y - parent.y;
        const sideInset =
          edge === "left"
            ? child.x - parent.x
            : parent.x + parent.width - child.x - child.width;
        expect(inset).toBeCloseTo(sideInset);
        expect(innerRadius + inset).toBeCloseTo(outerRadius);
        expect(innerRadius * 2).toBeLessThanOrEqual(child.height);
      }
    }
  } finally {
    await page.close();
  }
}
