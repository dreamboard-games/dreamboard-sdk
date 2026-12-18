import { GlobalRegistrator } from "@happy-dom/global-registrator";
import { act, StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { afterAll, beforeAll, expect, test, vi } from "vitest";
import {
  BoardCallout,
  BoardCamera,
  boardCameraTransform,
  useBoardCallouts,
} from "./board-camera";

beforeAll(() => {
  GlobalRegistrator.register();
  Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
});
afterAll(() => GlobalRegistrator.unregister());

test("boardCameraTransform centres the focus without showing past the board", () => {
  const board = { width: 1000, height: 500 };
  expect(boardCameraTransform({ ...board, focus: null })).toEqual({
    x: 0,
    y: 0,
    scale: 1,
  });
  expect(
    boardCameraTransform({ ...board, focus: { x: 500, y: 250 }, zoom: 2 }),
  ).toEqual({ x: -500, y: -250, scale: 2 });
  // A corner piece pins the view to the board's edge instead of centring.
  expect(
    boardCameraTransform({ ...board, focus: { x: 10, y: 490 }, zoom: 2 }),
  ).toEqual({ x: 0, y: -500, scale: 2 });
  expect(
    boardCameraTransform({
      ...board,
      focus: { x: 500, y: 250 },
      zoom: 2,
      offset: { y: 30 },
    }).y,
  ).toBe(-220);
});

test("BoardCamera and BoardCallout render SVG groups", async () => {
  const host = document.createElement("div");
  document.body.append(host);
  const root = createRoot(host);
  try {
    await act(async () => {
      root.render(
        <svg viewBox="0 0 1000 500">
          <BoardCamera width={1000} height={500} focus={{ x: 500, y: 250 }}>
            <BoardCallout x={500} y={250} tone="good">
              Spring Ramp!
            </BoardCallout>
          </BoardCamera>
        </svg>,
      );
    });
    const camera = host.querySelector<SVGGElement>(".db-board-camera");
    expect(camera?.dataset.focused).toBe("true");
    expect(camera?.style.transform).toContain("scale(1.25)");
    const callout = host.querySelector<SVGGElement>(".db-board-callout");
    expect(callout?.getAttribute("data-tone")).toBe("good");
    expect(callout?.textContent).toBe("Spring Ramp!");
    expect(callout?.style.animationDuration).toBe("1800ms");
    expect(
      host.querySelector(".db-board-callout-anchor")?.getAttribute("transform"),
    ).toBe("translate(500 178)");
  } finally {
    act(() => root.unmount());
    host.remove();
  }
});

test("useBoardCallouts keeps callouts mounted after latest clears and caps overlapping items", async () => {
  vi.useFakeTimers();
  type Entry = { key: string; label: string };
  let latestItems: readonly Entry[] = [];
  function Probe({
    latest,
    maxItems = 2,
    ttlMs = 2400,
  }: {
    latest: Entry | null;
    maxItems?: number;
    ttlMs?: number;
  }) {
    latestItems = useBoardCallouts(latest, { maxItems, ttlMs });
    return null;
  }
  const host = document.createElement("div");
  document.body.append(host);
  const root = createRoot(host);
  const show = (latest: Entry | null, maxItems = 2) =>
    act(async () => {
      root.render(<Probe latest={latest} maxItems={maxItems} />);
    });
  try {
    await show({ key: "m1", label: "Boarded!" });
    expect(latestItems.map((i) => i.key)).toEqual(["m1"]);

    // Clearing the beat/latest value leaves the callout mounted so the player can read it.
    await show(null);
    expect(latestItems.map((i) => i.key)).toEqual(["m1"]);

    // Repeating the same key does not duplicate it.
    await show({ key: "m1", label: "Boarded!" });
    expect(latestItems.map((i) => i.key)).toEqual(["m1"]);

    // Overlapping callouts respect maxItems (including maxItems = 1).
    await show({ key: "m2", label: "Castle Built" }, 2);
    await show({ key: "m3", label: "Raided!" }, 2);
    expect(latestItems.map((i) => i.key)).toEqual(["m2", "m3"]);

    await show({ key: "m4", label: "Iceland!" }, 1);
    expect(latestItems.map((i) => i.key)).toEqual(["m4"]);

    // After ttlMs elapses, the callout retires cleanly.
    await act(async () => vi.advanceTimersByTime(2400));
    expect(latestItems).toEqual([]);
  } finally {
    act(() => root.unmount());
    host.remove();
    vi.useRealTimers();
  }
});

test("an initial callout expires once under StrictMode even if latest stays set", async () => {
  vi.useFakeTimers();
  function Probe() {
    const items = useBoardCallouts({ key: "first" }, { ttlMs: 1000 });
    return items.map((item) => item.key).join();
  }
  const host = document.createElement("div");
  const root = createRoot(host);
  try {
    await act(async () => {
      root.render(
        <StrictMode>
          <Probe />
        </StrictMode>,
      );
    });
    await act(async () => vi.advanceTimersByTime(999));
    expect(host.textContent).toBe("first");
    await act(async () => vi.advanceTimersByTime(1));
    expect(host.textContent).toBe("");
  } finally {
    act(() => root.unmount());
    vi.useRealTimers();
  }
});
