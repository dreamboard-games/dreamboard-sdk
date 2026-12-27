import { afterEach, expect, it, vi } from "vitest";
import { createHapticPlayer, hapticPatterns } from "./haptics";
import { PluginToHostPayloadSchema } from "./protocol/schema";

afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

it("only accepts named haptic styles across the iframe boundary", () => {
  const accepts = (style: unknown) =>
    PluginToHostPayloadSchema.safeParse({ type: "runtime.haptic", style })
      .success;
  for (const style of Object.keys(hapticPatterns))
    expect(accepts(style)).toBe(true);
  expect(accepts([1000])).toBe(false);
  expect(accepts("unknown")).toBe(false);
});

it("protects outcomes from overlapping taps and respects subtle and off", () => {
  vi.useFakeTimers();
  const vibrate = vi.fn(() => true);
  vi.stubGlobal("navigator", { vibrate });
  const player = createHapticPlayer();
  player.play("warning", "off");
  player.play("tick", "subtle");
  player.play("warning", "subtle");
  player.play("celebration");
  vi.advanceTimersByTime(80);
  player.play("medium");
  player.cancel();
  player.play("tick");
  expect(vibrate.mock.calls).toEqual([
    [14],
    [hapticPatterns.celebration],
    [0],
    [6],
  ]);
});
