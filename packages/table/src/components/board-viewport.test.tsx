import { GlobalRegistrator } from "@happy-dom/global-registrator";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterAll, beforeAll, expect, test, vi } from "vitest";
import { BoardViewport, clampBoardViewport } from "./board-viewport";

beforeAll(() => {
  GlobalRegistrator.register();
  Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
});
afterAll(() => GlobalRegistrator.unregister());

test("clampBoardViewport constrains scale and pan within the board bounds", () => {
  expect(clampBoardViewport(-50, -50, 1, 800, 600)).toEqual({
    x: 0,
    y: 0,
    scale: 1,
  });
  expect(clampBoardViewport(40, 25, 2, 800, 600)).toEqual({
    x: 0,
    y: 0,
    scale: 2,
  });
  expect(clampBoardViewport(-999, -999, 2, 800, 600)).toEqual({
    x: -800,
    y: -600,
    scale: 2,
  });
  expect(clampBoardViewport(0, 0, 5, 800, 600, 1, 2.6).scale).toBe(2.6);
});

test("BoardViewport ignores desktop mouse zoom by default and supports zoom controls + pinch click suppression", async () => {
  const host = document.createElement("div");
  document.body.append(host);
  const root = createRoot(host);
  const onBackground = vi.fn();
  const onCell = vi.fn();
  try {
    await act(async () => {
      root.render(
        <BoardViewport
          width={800}
          height={800}
          ariaLabel="Nordic map"
          onBackgroundClick={onBackground}
        >
          {({ guardClick }) => (
            <rect
              data-testid="cell"
              x={100}
              y={100}
              width={50}
              height={50}
              onClick={guardClick(() => {
                onCell();
              })}
            />
          )}
        </BoardViewport>,
      );
    });

    const viewportEl = host.querySelector<HTMLDivElement>(".db-board-viewport");
    const svg = host.querySelector<SVGSVGElement>(".db-board-viewport-svg");
    const zoomIn = host.querySelector<HTMLButtonElement>(
      'button[aria-label="Zoom in"]',
    );
    const zoomOut = host.querySelector<HTMLButtonElement>(
      'button[aria-label="Zoom out"]',
    );

    expect(svg?.getAttribute("aria-label")).toBe("Nordic map");
    expect(zoomOut?.disabled).toBe(true);
    expect(viewportEl?.hasAttribute("data-zoomed")).toBe(false);

    // Zoom in via mobile button control and then reset.
    await act(async () => {
      zoomIn?.click();
    });
    expect(viewportEl?.hasAttribute("data-zoomed")).toBe(true);
    const reset = host.querySelector<HTMLButtonElement>(
      'button[aria-label="Reset zoom"]',
    );
    expect(reset?.textContent).toBe("130%");

    await act(async () => {
      reset?.click();
    });
    expect(viewportEl?.hasAttribute("data-zoomed")).toBe(false);

    // Clicking empty background triggers onBackgroundClick when not suppressed.
    await act(async () => {
      svg?.dispatchEvent(new MouseEvent("click", { bubbles: true }));
    });
    expect(onBackground).toHaveBeenCalledTimes(1);

    // Clicking an inner target triggers guarded handler.
    const cell = host.querySelector('[data-testid="cell"]');
    await act(async () => {
      cell?.dispatchEvent(new MouseEvent("click", { bubbles: true }));
    });
    expect(onCell).toHaveBeenCalledTimes(1);
  } finally {
    await act(async () => root.unmount());
    host.remove();
  }
});

test("pinch and pan use the letterboxed SVG coordinate system", async () => {
  const host = document.createElement("div");
  const root = createRoot(host);
  try {
    await act(async () => {
      root.render(
        <BoardViewport width={800} height={600}>
          <rect />
        </BoardViewport>,
      );
    });
    const svg = host.querySelector("svg")!;
    // A 400 x 500 viewport at (10, 20) has 100px of padding above and below the board.
    svg.getBoundingClientRect = () => new DOMRect(10, 20, 400, 500);
    svg.getScreenCTM = () => new DOMMatrix([0.5, 0, 0, 0.5, 10, 120]);
    const stage = svg.querySelector(".db-board-viewport-stage")!;
    const touch = (
      type: string,
      pointerId: number,
      clientX: number,
      clientY: number,
    ) =>
      svg.dispatchEvent(
        new PointerEvent(type, {
          bubbles: true,
          pointerType: "touch",
          pointerId,
          clientX,
          clientY,
        }),
      );

    // Double the finger separation around board point (300, 200).
    await act(async () => {
      touch("pointerdown", 1, 135, 220);
      touch("pointerdown", 2, 185, 220);
      touch("pointermove", 1, 110, 220);
      touch("pointermove", 2, 210, 220);
      touch("pointerup", 1, 110, 220);
      touch("pointerup", 2, 210, 220);
    });
    expect(stage.getAttribute("transform")).toBe(
      "translate(-300, -200) scale(2)",
    );

    await act(async () => {
      touch("pointerdown", 3, 160, 220);
      touch("pointermove", 3, 170, 230);
      touch("pointerup", 3, 170, 230);
    });
    expect(stage.getAttribute("transform")).toBe(
      "translate(-280, -180) scale(2)",
    );
  } finally {
    act(() => root.unmount());
  }
});
