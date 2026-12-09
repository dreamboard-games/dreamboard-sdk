import { afterEach, expect, it, vi } from "vitest";
import { presentationFeature } from "./presentation.js";
afterEach(() => vi.useRealTimers());
it("holds each projected beat and releases the live view", () => {
  vi.useFakeTimers();
  const queue = presentationFeature<number>();
  queue.present([
    { id: "land", view: 1, durationMs: 100 },
    { id: "win", view: 2, durationMs: 200 },
  ]);
  expect(queue.state.get()?.view).toBe(1);
  vi.advanceTimersByTime(100);
  expect(queue.state.get()?.view).toBe(2);
  vi.advanceTimersByTime(200);
  expect(queue.state.get()).toBeNull();
});
it("retires old timers on replacement, skip, reduced motion and disposal", () => {
  vi.useFakeTimers();
  const queue = presentationFeature<number>();
  const beat = { id: "win", view: 1, durationMs: 200 };
  queue.present([beat, beat]);
  queue.present([{ ...beat, durationMs: 300, view: 2 }]);
  vi.advanceTimersByTime(200);
  expect(queue.state.get()?.view).toBe(2);
  queue.skip();
  vi.advanceTimersByTime(300);
  expect(queue.state.get()).toBeNull();
  queue.present([beat], true);
  expect(queue.state.get()).toBeNull();
  queue.present([beat]);
  queue.dispose();
  expect(vi.getTimerCount()).toBe(0);
});
it("locks dismiss until minDurationMs has elapsed, then allows dismissal before durationMs", () => {
  vi.useFakeTimers();
  const queue = presentationFeature<number>();
  queue.present([{ id: "win", view: 1, minDurationMs: 800, durationMs: 2500 }]);
  expect(queue.dismissible.get()).toBe(false);
  expect(queue.dismiss()).toBe(false);
  expect(queue.state.get()?.id).toBe("win");

  vi.advanceTimersByTime(799);
  expect(queue.dismissible.get()).toBe(false);
  expect(queue.dismiss()).toBe(false);

  vi.advanceTimersByTime(1);
  expect(queue.dismissible.get()).toBe(true);
  expect(queue.dismiss()).toBe(true);
  expect(queue.state.get()).toBeNull();
  expect(vi.getTimerCount()).toBe(0);
});
