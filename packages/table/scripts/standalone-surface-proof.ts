import { expect, type Browser } from "@playwright/test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { fileURLToPath } from "node:url";
import { TableSurface } from "@dreamboard-games/table";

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
