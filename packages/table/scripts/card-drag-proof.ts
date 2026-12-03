import { z } from "zod";
import {
  perPlayerInstanceId,
  tileSpaceId,
} from "@dreamboard-games/sdk/reducer";
import { expect, type Locator, type Page } from "@playwright/test";

type Point = { x: number; y: number };

/** Physical browser proof against a real localSource and authored reducer. */
export async function proveCardDrag(page: Page, touch: boolean) {
  const cards = page.locator(
    'section[aria-label="Hand"] button[data-action="select"][data-value]',
  );
  const card = cards.first();
  await expect(cards).toHaveCount(2);
  const boardId = perPlayerInstanceId("board", "mat", "player-2");
  const spaceId = tileSpaceId(
    perPlayerInstanceId("tile", "cell", "player-2"),
    "cell",
  );
  const escapedBoard = await page.evaluate((id) => CSS.escape(id), boardId);
  const destination = page
    .locator(`svg [data-board="${escapedBoard}"][data-action="select"]`)
    .first();
  const discard = page.locator('[aria-label="Drop for play.discard"]');
  const drafts = page.getByTestId("scenario-drafts");
  const active = page.getByTestId("scenario-drag");
  const view = page.getByTestId("scenario-view");
  const center = async (locator: Locator): Promise<Point> => {
    const box = (await locator.boundingBox())!;
    return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
  };
  const reset = async () => {
    await page.reload();
    await expect(card).toBeVisible();
    await expect(drafts).toHaveText("{}");
  };
  const cdp = touch ? await page.context().newCDPSession(page) : null;
  const pointer = {
    async down(point: Point) {
      if (cdp)
        await cdp.send("Input.dispatchTouchEvent", {
          type: "touchStart",
          touchPoints: [{ ...point, id: 1 }],
        });
      else {
        await page.mouse.move(point.x, point.y);
        await page.mouse.down();
      }
    },
    async move(point: Point) {
      if (cdp)
        await cdp.send("Input.dispatchTouchEvent", {
          type: "touchMove",
          touchPoints: [{ ...point, id: 1 }],
        });
      else await page.mouse.move(point.x, point.y, { steps: 6 });
    },
    async up() {
      if (cdp)
        await cdp.send("Input.dispatchTouchEvent", {
          type: "touchEnd",
          touchPoints: [],
        });
      else await page.mouse.up();
    },
  };
  /** A finger lifts a card upward; sideways is browsing. */
  const lift = async (start: Point) => {
    await pointer.down(start);
    await pointer.move({ x: start.x, y: start.y - 16 });
    await expect(active).not.toHaveText("null");
  };

  await expect(card).toBeVisible();
  const cardId = (await card.getAttribute("data-value"))!;
  const seatTarget = z
    .object({ boardId: z.string(), spaceId: z.string() })
    .parse(JSON.parse((await destination.getAttribute("data-value"))!));
  expect(seatTarget.boardId).toBe(boardId);
  expect(seatTarget.spaceId).toMatch(/^space-ref:sha256:/);
  expect(cardId).toBe(perPlayerInstanceId("card", "card", "player-1"));
  const escapedCardId = await page.evaluate((id) => CSS.escape(id), cardId);

  // Drop on a board space, through transformed SVG geometry.
  const svg = page.locator("svg").last();
  const zoomAt = await center(destination);
  await page.mouse.move(zoomAt.x, zoomAt.y);
  await page.mouse.wheel(0, -100);
  await expect(svg.locator(":scope > g")).not.toHaveAttribute(
    "transform",
    "translate(0 0) scale(1)",
  );
  await lift(await center(card));
  await expect(card).toHaveAttribute("data-dragging", "true");
  await expect(page.locator("[data-drag-overlay]")).toHaveCount(1);
  await expect(destination).toHaveAttribute("data-drop-target", "true");
  await expect(discard).toHaveAttribute("data-drop-target", "true");
  const polygon = (await destination.locator("polygon").boundingBox())!;
  await pointer.move({ x: polygon.x + 1, y: polygon.y + 1 });
  await expect(destination).not.toHaveAttribute("data-drop-over", "true");
  await pointer.move(await center(destination));
  await expect(destination).toHaveAttribute("data-drop-over", "true");
  await pointer.up();
  await expect(active).toHaveText("null");
  await expect(page.locator("[data-drag-overlay]")).toHaveCount(0);
  await expect
    .poll(async (): Promise<unknown> =>
      JSON.parse((await drafts.textContent())!),
    )
    .toEqual({
      "play.place": {
        card: cardId,
        space: seatTarget,
      },
    });
  await page
    .locator('[data-action="submit"][data-interaction="play.place"]')
    .click();
  await expect(view).toContainText(
    `"placed":${JSON.stringify({ boardId, spaceId })}`,
  );

  // Drop on an area that runs a card-only interaction.
  await reset();
  await lift(await center(card));
  const edge = (await discard.boundingBox())!;
  const near = { x: edge.x + edge.width / 2, y: edge.y - 12 };
  await pointer.move(near);
  await expect(discard).toHaveAttribute("data-drop-over", "true");
  await pointer.move({ ...near, y: edge.y - (touch ? 40 : 26) });
  await expect(discard).toHaveAttribute("data-drop-over", "true");
  await pointer.move({ ...near, y: edge.y - 65 });
  await expect(discard).not.toHaveAttribute("data-drop-over", "true");
  await pointer.move(near);
  await pointer.up();
  await expect(view).toContainText(`"discarded":${JSON.stringify(cardId)}`);
  await expect(page.locator("[data-drag-overlay]")).toHaveCount(0);

  // One move interaction, two bound destinations; hovering must not merge them.
  for (const selected of ["left", "right"]) {
    await reset();
    const left = page.getByRole("region", {
      name: "Drop for play.move left",
      exact: true,
    });
    const right = page.getByRole("region", {
      name: "Drop for play.move right",
      exact: true,
    });
    await lift(await center(card));
    await expect(left).toHaveAttribute("data-drop-target", "true");
    await expect(right).toHaveAttribute("data-drop-target", "true");
    await pointer.move(await center(selected === "right" ? left : right));
    await pointer.move(await center(selected === "right" ? right : left));
    await expect(selected === "right" ? right : left).toHaveAttribute(
      "data-drop-over",
      "true",
    );
    await expect(selected === "right" ? left : right).not.toHaveAttribute(
      "data-drop-over",
      "true",
    );
    await pointer.up();
    await expect(view).toContainText(`"destination":"${selected}"`);
    await expect(drafts).toHaveText("{}");
  }

  // Releasing over empty space changes nothing.
  await reset();
  const origin = await center(card);
  await lift(origin);
  await pointer.move({ x: 4, y: origin.y - 40 });
  await pointer.up();
  await expect(active).toHaveText("null");
  await expect(drafts).toHaveText("{}");

  if (touch) {
    // A sideways finger slides along the hand instead of dragging. Lifting it
    // over a card opens that card's menu once, without selecting it.
    for (const distance of [9, 12, "next card"] as const) {
      // Wait for the previous release or menu dismissal to return the card.
      await card.tap({ trial: true });
      const start = await center(card);
      const endX =
        distance === "next card"
          ? (await center(cards.nth(1))).x
          : start.x + distance;
      await pointer.down(start);
      await pointer.move({ x: endX, y: start.y });
      await expect(active).toHaveText("null");
      await expect(card).not.toHaveAttribute("data-dragging", "true");
      await pointer.up();
      // Native compatibility mouse events target the initial card even when
      // releasing the finger opened the neighboring card’s menu.
      await expect(
        cards.and(page.locator('[aria-expanded="true"]')),
      ).toHaveCount(1);
      if (distance === "next card")
        await expect(cards.nth(1)).toHaveAttribute("aria-expanded", "true");
      await expect(drafts).toHaveText("{}");
      await page.keyboard.press("Escape");
      await expect(
        cards.and(page.locator('[aria-expanded="true"]')),
      ).toHaveCount(0);
      // Escape returns keyboard focus to the card; start the next press clear.
      await page.evaluate(() =>
        (document.activeElement as HTMLElement | null)?.blur(),
      );
    }
    // Holding still inspects; the click that follows does not select. The
    // hand first settles from the last raised card.
    await card.tap({ trial: true });
    await pointer.down(await center(card));
    await expect(card).toHaveAttribute("data-inspecting", "hold");
    await pointer.up();
    await expect(card).not.toHaveAttribute("data-inspecting", "hold");
    await expect(drafts).toHaveText("{}");
  } else {
    // Alt/Option inspects until the pointer leaves. Hovering waits for the
    // released card to glide back; a card arriving under a still pointer is not entered.
    await card.hover();
    await page.keyboard.down("Alt");
    await expect(card).toHaveAttribute("data-inspecting", "hover");
    await page.mouse.move(4, 4);
    await expect(card).not.toHaveAttribute("data-inspecting", "hover");
    await page.keyboard.up("Alt");
  }

  // Keyboard players choose the card and the destination without dragging.
  await reset();
  await page
    .locator(
      `button[data-interaction="play.place"][data-input="card"][data-value="${escapedCardId}"]`,
    )
    .press("Enter");
  await destination.press("Enter");
  await expect(drafts).toContainText(JSON.stringify(boardId));

  // A new authoritative frame cancels the drag in progress.
  await reset();
  await lift(await center(card));
  await page
    .locator('[data-action="submit"][data-interaction="play.refresh"]')
    .focus();
  await page.keyboard.press("Enter");
  await expect(active).toHaveText("null");
  await expect(page.locator("[data-drag-overlay]")).toHaveCount(0);
  // Keep the cancelled press down beyond the former click-suppression timeout.
  await page.waitForTimeout(1500);
  await pointer.up();
  await expect(drafts).toHaveText("{}");
  await cdp?.detach();
}
