import { expect, type Locator } from "@playwright/test";

/** A transient collapse between clicks is invisible to before/after checks. */
export async function expectStableBounds(
  region: Locator,
  act: () => Promise<void>,
) {
  const monitor = await region.evaluateHandle((element) => {
    const start = element.getBoundingClientRect();
    let drift = 0;
    let frame: number;
    function measure() {
      const box = element.getBoundingClientRect();
      for (const edge of ["top", "right", "bottom", "left"] as const) {
        drift = Math.max(drift, Math.abs(start[edge] - box[edge]));
      }
    }
    function sample() {
      measure();
      frame = requestAnimationFrame(sample);
    }
    sample();
    return () => {
      cancelAnimationFrame(frame);
      measure();
      return drift;
    };
  });
  let drift: number;
  try {
    await act();
  } finally {
    drift = await monitor.evaluate((stop) => stop());
    await monitor.dispose();
  }
  expect(drift, `Movement in ${region} (px)`).toBeLessThanOrEqual(1);
}
