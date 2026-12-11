import { GlobalRegistrator } from "@happy-dom/global-registrator";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterAll, beforeAll, expect, test } from "vitest";
import {
  BoardCallout,
  BoardCamera,
  boardCameraTransform,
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
    const callout = host.querySelector(".db-board-callout");
    expect(callout?.getAttribute("data-tone")).toBe("good");
    expect(callout?.textContent).toBe("Spring Ramp!");
    expect(
      host.querySelector(".db-board-callout-anchor")?.getAttribute("transform"),
    ).toBe("translate(500 178)");
  } finally {
    act(() => root.unmount());
    host.remove();
  }
});
