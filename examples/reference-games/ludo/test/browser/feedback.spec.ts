import { expect, test, type Page } from "@playwright/test";

async function open(page: Page, at: string, seat = "player-1") {
  await page.goto(`/test/browser/host.html?scenario=ludo&at=${at}&as=${seat}`);
  const game = page.frameLocator("iframe");
  await expect(game.locator("[data-ludo-board]")).toBeVisible();
  return game;
}

async function submission(page: Page) {
  await page.waitForFunction(() => window.host.commands.length > 0);
  const { commands, busy } = await page.evaluate(() => ({
    commands: window.host.commands,
    busy: window.host.busy,
  }));
  expect(busy).toBe(false);
  expect(commands).toHaveLength(1);
  return commands[0];
}

for (const input of ["die", "button"] as const) {
  test(`one pending roll from the ${input}, then a single pass`, async ({
    page,
    isMobile,
  }) => {
    const game = await open(page, "opening");
    const control = game.locator(
      input === "die" ? ".db-die" : ".ludo-roll-btn",
    );
    if (isMobile) await control.tap();
    else await control.click();
    await expect(game.locator(".ludo-tumble")).toBeVisible();
    await expect(game.locator("[data-roll-seq]")).toHaveAttribute(
      "data-roll-seq",
      "0",
    );
    await expect(control).toHaveAttribute("aria-busy", "true");
    await expect(game.locator(".ludo-roll-btn")).toHaveText("Rolling…");
    // The second activation cannot admit another command.
    await control.press("Enter");
    expect(await submission(page)).toMatchObject({
      interactionId: "roll",
      params: {},
    });
    await page.evaluate(() => window.host.commit());
    await expect(game.getByText("You rolled 3. No legal move.")).toBeVisible();
    expect(await game.locator("[data-rolling], [data-preview]").count()).toBe(
      0,
    );
    await expect(game.getByLabel("Ludo die: 3", { exact: true })).toBeVisible();
    await expect(game.getByText("Waiting for Blue to roll…")).toBeVisible();
    await expect(game.locator("[data-roll-seq]")).toHaveAttribute(
      "data-roll-seq",
      "1",
    );
    expect(await page.evaluate(() => window.host.commands.length)).toBe(1);
  });
}

const start = new Date("2026-12-25T12:00:00Z");
const paused = new Date(start.getTime() + 30000);

for (const reducedMotion of ["reduce", "no-preference"] as const) {
  test(`keyboard roll with ${reducedMotion} motion settles at the long wait threshold`, async ({
    page,
  }) => {
    await page.emulateMedia({ reducedMotion });
    await page.clock.install({ time: start });
    const game = await open(page, "opening");
    const button = game.locator(".ludo-roll-btn");
    await button.evaluate(() => {
      window.contacts = 0;
      const start = AudioBufferSourceNode.prototype.start;
      AudioBufferSourceNode.prototype.start = function (...args) {
        start.apply(this, args);
        window.contacts++;
      };
    });
    const contacts = () =>
      game.locator(".db-die").evaluate(() => window.contacts);
    await page.clock.pauseAt(paused);
    await button.press("Enter");
    await expect(button).toBeFocused();
    const waiting = game.getByText("Waiting for confirmation…");
    await page.clock.runFor(1499);
    await expect(waiting).toHaveCount(0);
    // Animated rolls play three contacts in the preview. Reduced motion
    // waits for the confirmed die and plays one contact.
    await expect.poll(contacts).toBe(reducedMotion === "reduce" ? 0 : 3);
    if (reducedMotion === "reduce") {
      await expect(game.locator(".ludo-tumble")).toHaveCSS(
        "animation-name",
        "none",
      );
      await page.clock.runFor(2);
      await expect(waiting).toBeVisible();
    }
    await expect(game.locator("[data-roll-seq]")).toHaveAttribute(
      "data-roll-seq",
      "0",
    );
    await page.evaluate(() => window.host.commit());
    await expect(game.locator("[data-roll-seq]")).toHaveAttribute(
      "data-roll-seq",
      "1",
    );
    await page.clock.runFor(17);
    await expect(
      game.locator(
        ".ludo-tumble, [data-preview], .ludo-waiting, [data-rolling]",
      ),
    ).toHaveCount(0);
    await page.clock.runFor(1000);
    await expect.poll(contacts).toBe(reducedMotion === "reduce" ? 1 : 3);
    await expect(game.getByText("Waiting for Blue to roll…")).toBeVisible();
  });
}

for (const input of ["board", "dock"] as const) {
  test(`only the token selected on the ${input} moves, then unlocks a bonus roll`, async ({
    page,
    isMobile,
  }) => {
    const game = await open(page, "rolled-six");
    const control = game
      .locator(input === "board" ? "[data-legal-token]" : "[data-token-choice]")
      .nth(1);
    const tokenId = await control.getAttribute(
      input === "board" ? "data-token-id" : "data-token-choice",
    );
    if (isMobile) await control.tap();
    else await control.click();
    const pending = game.locator("[data-preview-space]");
    await expect(pending).toHaveAttribute("data-token-id", tokenId!);
    await expect(pending).toHaveAttribute("data-preview-space", "track-0");
    await expect(pending).toHaveAttribute("data-token-space", "yard-0-1");
    await expect(game.getByRole("button", { name: "Roll Die" })).toHaveCount(0);
    expect((await submission(page)).params).toEqual({ tokenId });
    await page.evaluate(() => window.host.commit());
    await expect(game.locator('[data-token-space="track-0"]')).toHaveAttribute(
      "data-token-id",
      tokenId!,
    );
    await expect(game.getByRole("button", { name: "Roll Die" })).toBeEnabled();
    await expect(pending).toHaveCount(0);
  });
}

test("a rejected move returns to the yard and leaves the error dismissible", async ({
  page,
}) => {
  const game = await open(page, "rolled-six");
  const button = game.locator("[data-token-choice]").first();
  await button.press("Enter");
  await expect(game.locator("[data-preview-space]")).toBeVisible();
  await submission(page);
  await page.evaluate(() => window.host.reject());
  await expect(game.getByRole("alert")).toContainText(
    "Please retry your turn.",
  );
  await expect(
    game.locator("[data-preview-space], [data-preview]"),
  ).toHaveCount(0);
  await expect(game.locator("[data-legal-token]")).toHaveCount(4);
  await expect(game.locator('[data-token-space="track-0"]')).toHaveCount(0);
  await game.getByRole("button", { name: "Dismiss" }).click();
  await expect(button).toBeEnabled();
});

for (const until of ["mid-flight", "landed"]) {
  for (const ack of ["bundled", "separate"]) {
    test(`capture ${until} with ${ack} acknowledgment keeps one continuous path`, async ({
      page,
      isMobile,
    }) => {
      const game = await open(page, "capture-ready");
      const choice = game.locator('[data-capture="true"]');
      // Observe actual coordinate-mode motion as well as its targets. From
      // track 22 to 28 Red goes right, down, then left, never back up.
      await choice.evaluate((button) => {
        const id = button.getAttribute("data-token-choice")!;
        const selector = `[data-token-id="${CSS.escape(id)}"]`;
        const path: string[] = [];
        const ys: number[] = [];
        function observe() {
          const tokens = document.querySelectorAll<SVGGElement>(selector);
          const token = tokens[0];
          const space =
            tokens.length === 1
              ? (token.dataset.previewSpace ?? token.dataset.tokenSpace!)
              : "missing or duplicated";
          if (space !== path.at(-1)) path.push(space);
          const pose = token
            ?.closest<SVGGElement>("[data-token-mode=coordinate]")
            ?.getCTM();
          if (pose) ys.push(pose.f);
          requestAnimationFrame(observe);
        }
        window.capture = { path, ys };
        observe();
      });
      if (isMobile) await choice.tap();
      else await choice.click();
      await submission(page);
      const red = game.locator('[data-token-seat="0"][data-preview-space]');
      const target = until === "landed" ? "track-28" : "track-25";
      await expect
        .poll(
          () => game.locator(".ludo-room").evaluate(() => window.capture.path),
          { intervals: [50] },
        )
        .toContain(target);
      if (until === "landed") {
        // The waiting label is shown after the final animation has settled.
        await expect(game.getByText("Waiting for confirmation…")).toBeVisible();
      }
      await expect(red).toHaveAttribute("data-token-space", "track-22");
      await expect(
        game.locator('[data-token-seat="1"][data-token-space="track-28"]'),
      ).toHaveCount(1);
      await expect(game.getByText("Captured!", { exact: true })).toHaveCount(0);
      await page.evaluate(
        (bundled) => window.host.commit(bundled),
        ack === "bundled",
      );
      await expect(game.getByText("Captured!", { exact: true })).toBeVisible();
      await expect(
        game.locator('[data-token-seat="1"][data-token-space="yard-1-0"]'),
      ).toHaveCount(1);
      await expect(
        game.locator('[data-token-seat="0"][data-token-space="track-28"]'),
      ).toHaveCount(1);
      if (ack === "separate") {
        await expect(game.locator("[data-preview]")).toHaveCount(0);
        await page.evaluate(() => window.host.acknowledge());
      }
      await expect(
        game.getByRole("button", { name: "Roll Die" }),
      ).toBeEnabled();
      const { path, ys } = await game
        .locator(".ludo-room")
        .evaluate(() => window.capture);
      expect(path).toEqual([
        "track-22",
        "track-23",
        "track-24",
        "track-25",
        "track-26",
        "track-27",
        "track-28",
      ]);
      expect(ys.at(-1)!).toBeGreaterThan(ys[0]);
      expect(ys.every((y, i) => i === 0 || y >= ys[i - 1] - 0.1)).toBe(true);
      if (isMobile)
        expect(await page.evaluate(() => window.host.ticks)).toBe(6);
    });
  }
}

declare global {
  interface Window {
    contacts: number;
    capture: { path: string[]; ys: number[] };
  }
}

test("an unrelated frame retires the preview and the later matching frame moves normally", async ({
  page,
}) => {
  const game = await open(page, "capture-ready");
  await game.locator('[data-capture="true"]').click();
  await expect(game.locator('[data-preview-space="track-28"]')).toBeVisible();
  await page.evaluate(() => window.host.unrelated());
  await expect(game.locator("[data-preview]")).toHaveCount(0);
  await expect(game.locator('[data-token-space="track-22"]')).toBeVisible();
  await page.evaluate(() => window.host.commit());
  await expect(
    game.locator('[data-token-seat="0"][data-token-space="track-23"]'),
  ).toBeVisible();
  await expect(game.getByRole("button", { name: "Roll Die" })).toBeEnabled();
});

test("changing seats through a fresh iframe discards the pending roll", async ({
  page,
}) => {
  const yellow = await open(page, "mid-game", "player-3");
  await yellow.getByRole("button", { name: "Roll Die" }).click();
  await expect(yellow.locator(".ludo-tumble")).toBeVisible();
  await submission(page);
  const red = await open(page, "mid-game", "player-1");
  await expect(red.getByText("Waiting for Yellow to roll…")).toBeVisible();
  await expect(red.locator("[data-preview], .ludo-tumble")).toHaveCount(0);
});

for (const source of ["iframe", "local"]) {
  test(`${source} result before the first animation frame keeps the committed toss`, async ({
    page,
  }) => {
    await page.clock.install({ time: start });
    await page.goto(
      source === "iframe"
        ? "/test/browser/host.html?scenario=ludo&at=opening&delay=0"
        : "/?scenario=ludo&at=opening",
    );
    const game = source === "iframe" ? page.frameLocator("iframe") : page;
    const button = game.getByRole("button", { name: "Roll Die" });
    await expect(button).toBeEnabled();
    await page.clock.pauseAt(paused);
    await button.press("Enter");
    await expect(game.locator("[data-roll-seq]")).toHaveAttribute(
      "data-roll-seq",
      "1",
    );
    await page.clock.runFor(17);
    await expect(game.locator("[data-preview]")).toHaveCount(0);
    await expect(game.locator("[data-rolling]")).toBeVisible();
    await page.clock.runFor(1100);
    await expect(game.locator("[data-rolling]")).toHaveCount(0);
    await expect(game.getByText("Waiting for Blue to roll…")).toBeVisible();
  });
}
