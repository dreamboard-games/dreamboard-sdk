import { expect, type Browser } from "@playwright/test";

/**
 * Resizing the window with the Controls guide open raises no error. WebKit
 * reports a ResizeObserver loop as an uncaught error, and a host may end the
 * game on one.
 */
export async function proveControlsGuide(webkit: Browser, base: string) {
  const page = await webkit.newPage({ viewport: { width: 1300, height: 340 } });
  try {
    await page.goto(
      `${base}/iframe.html?id=table-free-play-market-table--four-players&viewMode=story`,
    );
    const button = page.getByRole("button", { name: "Controls", exact: true });
    await button.click();
    const guide = page.getByRole("dialog", { name: "Controls", exact: true });
    await expect(guide).toBeInViewport({ ratio: 1 });
    const errors = await page.evaluateHandle(() => {
      const messages: string[] = [];
      addEventListener("error", (event) => messages.push(event.message));
      return messages;
    });
    // These sizes move the button far enough to start the loop most times.
    for (let turn = 0; turn < 6; turn++)
      for (const [width, height] of [
        [370, 500],
        [1300, 340],
      ] as const) {
        await page.setViewportSize({ width, height });
        // The loop is reported a frame or two after the table settles.
        await page.waitForTimeout(150);
        await expect(guide).toBeInViewport({ ratio: 1 });
      }
    expect(await errors.jsonValue()).toEqual([]);

    // With room above its button, the guide leaves the button uncovered.
    await page.setViewportSize({ width: 390, height: 844 });
    await expect
      .poll(async () => {
        const [above, below] = [
          await guide.boundingBox(),
          await button.boundingBox(),
        ];
        return above!.y + above!.height <= below!.y;
      })
      .toBe(true);
  } finally {
    await page.close();
  }
}
