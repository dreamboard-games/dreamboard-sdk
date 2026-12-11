import { afterEach, expect, it, vi } from "vitest";
import { planPathBeats, presentationFeature } from "./presentation.js";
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
it("expands movement paths into step-indexed presentation beats with planPathBeats", () => {
  expect(planPathBeats({ path: [], viewAt: (space: string) => space })).toEqual(
    [],
  );

  const beats = planPathBeats({
    path: ["space-1", "space-2", "space-3"],
    idPrefix: "fox-move",
    stepMs: 160,
    viewAt: (space, index) => ({ space, index }),
  });
  expect(beats).toEqual([
    {
      id: "fox-move-0",
      durationMs: 160,
      blocking: true,
      view: { space: "space-1", index: 0 },
      cue: "piece.hop",
      haptic: "tick",
      step: 0,
      remaining: 2,
    },
    {
      id: "fox-move-1",
      durationMs: 160,
      blocking: true,
      view: { space: "space-2", index: 1 },
      cue: "piece.hop",
      haptic: "tick",
      step: 1,
      remaining: 1,
    },
    {
      id: "fox-move-2",
      durationMs: 160,
      blocking: true,
      view: { space: "space-3", index: 2 },
      cue: "piece.hop",
      haptic: "tick",
      step: 2,
      remaining: 0,
    },
  ]);

  const silent = planPathBeats({
    path: ["a"],
    cue: false,
    haptic: false,
    blocking: false,
    viewAt: (space) => space,
  });
  expect(silent[0]).toMatchObject({
    id: "path-0",
    durationMs: 180,
    blocking: false,
    cue: undefined,
    haptic: undefined,
    step: 0,
  });
});

it("tags path beats with who is moving and holds the landing with settleMs", () => {
  const beats = planPathBeats({
    path: ["a", "b"],
    subject: "fox",
    settleMs: 400,
    viewAt: (space) => space,
  });
  expect(
    beats.map(({ id, subject, remaining, view, durationMs }) => ({
      id,
      subject,
      remaining,
      view,
      durationMs,
    })),
  ).toEqual([
    { id: "path-0", subject: "fox", remaining: 1, view: "a", durationMs: 180 },
    { id: "path-1", subject: "fox", remaining: 0, view: "b", durationMs: 180 },
    {
      id: "path-settle",
      subject: "fox",
      remaining: 0,
      view: "b",
      durationMs: 400,
    },
  ]);
  expect(beats.at(-1)?.cue).toBeUndefined();
});
