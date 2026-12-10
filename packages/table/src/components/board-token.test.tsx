import { GlobalRegistrator } from "@happy-dom/global-registrator";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterAll, beforeAll, expect, test } from "vitest";
import { BoardToken, spreadTokens } from "./board-token";

beforeAll(() => {
  GlobalRegistrator.register();
  Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
});
afterAll(() => GlobalRegistrator.unregister());

test("spreadTokens centers single tokens and separates stacked tokens", () => {
  expect(spreadTokens(0, 1, 16)).toEqual({ dx: 0, dy: 0 });
  expect(spreadTokens(0, 2, 16)).toEqual({ dx: -12, dy: 0 });
  expect(spreadTokens(1, 2, 16)).toEqual({ dx: 12, dy: 0 });

  const three = [0, 1, 2].map((i) => spreadTokens(i, 3, 20));
  expect(three[0]).toEqual({ dx: 0, dy: -20 });
  expect(three[1].dx).toBeGreaterThan(0);
  expect(three[2].dx).toBeLessThan(0);
});

test("BoardToken renders SVG coordinate mode, HTML coordinate mode, and DOM layoutId mode", async () => {
  const host = document.createElement("div");
  document.body.append(host);
  const root = createRoot(host);
  try {
    await act(async () => {
      root.render(
        <>
          <svg>
            <BoardToken
              as="g"
              x={100}
              y={80}
              motion="hop"
              active
              aria-label="Fox"
            >
              <circle r={12} />
            </BoardToken>
          </svg>
          <BoardToken
            x={40}
            y={60}
            motion="arc"
            color="#e1563f"
            aria-label="Frog"
          >
            <span>Frog</span>
          </BoardToken>
          <BoardToken layoutId="worker-1" motion="slide" aria-label="Worker">
            <span>W1</span>
          </BoardToken>
        </>,
      );
    });

    const svgToken = host.querySelector('g[aria-label="Fox"]');
    expect(svgToken?.getAttribute("data-token-mode")).toBe("coordinate");
    expect(svgToken?.getAttribute("data-token-motion")).toBe("hop");
    expect(svgToken?.getAttribute("data-active")).toBe("true");

    const htmlToken = host.querySelector('div[aria-label="Frog"]');
    expect(htmlToken?.getAttribute("data-token-mode")).toBe("coordinate");
    expect(htmlToken?.getAttribute("data-token-motion")).toBe("arc");

    const layoutToken = host.querySelector('div[aria-label="Worker"]');
    expect(layoutToken?.getAttribute("data-token-mode")).toBe("layout");
    expect(layoutToken?.getAttribute("data-token-motion")).toBe("slide");
  } finally {
    await act(async () => root.unmount());
    host.remove();
  }
});
