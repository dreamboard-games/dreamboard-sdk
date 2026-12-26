import type { HostToPluginEnvelope } from "@dreamboard-games/sdk";
import { expect, test } from "@playwright/test";

// From the Ludo directory, run LUDO_SAMPLES=100 pnpm exec playwright test
// latency --project=desktop. In a clean pre-preview checkout, copy host.html,
// host.ts and this spec into test/browser and run with LUDO_BASELINE=1 too.
// LUDO_PRESS_MS=0 probes immediate down/up on a cold page (including audio
// startup). No flag changes game behavior. Keep traces off for timings.
const pressMs = Number(process.env.LUDO_PRESS_MS ?? 100);
const count = Number(process.env.LUDO_SAMPLES);
const baseline = process.env.LUDO_BASELINE === "1";
test.use({ trace: "off" });

type Sample = {
  dispatch: number;
  first: number;
  preview: number;
  delivered: number;
  confirmed: number;
  handoff: number;
};
declare global {
  interface Window {
    sample: Promise<Sample>;
  }
}

// Run entirely inside the iframe. Capture the native click timestamp, including
// dispatch delay, and observe actual visible feedback at paint opportunities.
function instrument(button: Element, action: "roll" | "move") {
  const roll = action === "roll";
  const pending = roll ? ".ludo-tumble" : "[data-token-choice][aria-busy=true]";
  const result = roll ? '[data-roll-seq="1"]' : '[data-token-space="track-0"]';
  // The opening three passes to Blue. The move enables Red's bonus roll.
  const ready = roll
    ? '[data-seat="1"][data-active]'
    : ".ludo-roll-btn:enabled";
  window.sample = new Promise((resolve, reject) => {
    button.addEventListener(
      "click",
      ({ timeStamp }) => {
        const dispatch = performance.now() - timeStamp;
        let delivered = 0;
        let preview = 0;
        let confirmed = 0;
        window.addEventListener(
          "message",
          ({ data }: MessageEvent<HostToPluginEnvelope>) => {
            if (data.payload?.type === "gameplay.frame")
              delivered = performance.now() - timeStamp;
          },
          true,
        );
        function observe() {
          const elapsed = performance.now() - timeStamp;
          if (!confirmed) {
            if (document.querySelector(result)?.checkVisibility())
              confirmed = elapsed;
            else if (
              !preview &&
              document.querySelector(pending)?.checkVisibility()
            )
              preview = elapsed;
          }
          if (confirmed && document.querySelector(ready)?.checkVisibility()) {
            resolve({
              first: preview || confirmed,
              dispatch,
              delivered,
              confirmed,
              preview,
              handoff: elapsed,
            });
          } else if (elapsed > 5000) {
            reject(new Error("Missing confirmation or turn handoff"));
          } else requestAnimationFrame(observe);
        }
        requestAnimationFrame(observe);
      },
      { once: true, capture: true },
    );
  });
}

for (const action of ["roll", "move"] as const) {
  for (const delay of count ? [0, 500] : []) {
    test(`first feedback for ${action} with ${delay}ms added`, async ({
      page,
      browser,
      isMobile,
    }) => {
      test.skip(isMobile);
      test.setTimeout(30000 + count * 5000);
      const samples: Sample[] = [];
      const at = action === "roll" ? "opening" : "rolled-six";
      const frame = page.frameLocator("iframe");
      for (let i = 0; i < count; i++) {
        await page.goto(
          `/test/browser/host.html?scenario=ludo&at=${at}&delay=${delay}`,
        );
        const control = frame
          .locator(action === "roll" ? ".ludo-roll-btn" : "[data-token-choice]")
          .first();
        await control.evaluate(instrument, action);
        await control.click({ delay: pressMs });
        samples.push(
          await frame.locator(".ludo-room").evaluate(() => window.sample),
        );
        expect(await page.evaluate(() => window.host.commands.length)).toBe(1);
      }
      const percentile = (key: keyof Sample, p = 0.95) =>
        samples.map((s) => s[key]).sort((a, b) => a - b)[
          Math.ceil(count * p) - 1
        ];
      const summary = {
        action,
        delay,
        pressMs,
        baseline,
        count,
        browser: browser.version(),
        previewBeforeDelivery: samples.filter(
          (s) => s.preview && s.preview < s.delivered,
        ).length,
        confirmedFirst: samples.filter((s) => !s.preview).length,
        p50: percentile("first", 0.5),
        p95: percentile("first"),
        dispatchP95: percentile("dispatch"),
        deliveryP95: percentile("delivered"),
        confirmedP95: percentile("confirmed"),
        handoffP95: percentile("handoff"),
      };
      console.log(JSON.stringify(summary));
      expect(
        samples.every((s) => s.delivered > 0 && s.delivered <= s.confirmed),
      ).toBe(true);
      if (baseline) expect(summary.confirmedFirst).toBe(count);
      else {
        if (delay) expect(summary.previewBeforeDelivery).toBe(count);
        expect(summary.p95).toBeLessThanOrEqual(50);
      }
    });
  }
}
