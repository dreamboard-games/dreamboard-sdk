import { GlobalRegistrator } from "@happy-dom/global-registrator";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterAll, beforeAll, expect, test } from "vitest";
import { MoveHistory } from "./move-history";

beforeAll(() => {
  GlobalRegistrator.register();
  Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
});
afterAll(() => GlobalRegistrator.unregister());

test("MoveHistory renders empty state and turn-grouped entries with badges, details, routes, and tones", async () => {
  const host = document.createElement("div");
  document.body.append(host);
  const root = createRoot(host);
  try {
    await act(async () => {
      root.render(
        <MoveHistory groups={[]} emptyMessage="No moves played yet." />,
      );
    });
    expect(host.querySelector(".db-move-history-empty")?.textContent).toBe(
      "No moves played yet.",
    );

    await act(async () => {
      root.render(
        <MoveHistory
          title="Turn Log"
          groups={[
            {
              key: "g1",
              actor: "Sami",
              color: "#eab308",
              badge: "R3",
              entries: [
                {
                  id: "e1",
                  title: "Boarded you",
                  detail: "1 die next turn",
                  route: "E6 -> G6",
                  tone: "bad",
                  icon: <span>!</span>,
                },
                {
                  id: "e2",
                  title: "Built Castle",
                  route: "D11",
                  tone: "good",
                },
              ],
            },
          ]}
        />,
      );
    });

    expect(host.querySelector(".db-move-history-head")?.textContent).toBe(
      "Turn Log",
    );
    expect(host.querySelector(".db-move-history-actor")?.textContent).toBe(
      "Sami",
    );
    expect(host.querySelector(".db-move-history-badge")?.textContent).toBe(
      "R3",
    );
    const items = host.querySelectorAll(".db-move-history-item");
    expect(items).toHaveLength(2);
    expect(items[0]?.getAttribute("data-tone")).toBe("bad");
    expect(
      items[0]?.querySelector(".db-move-history-detail")?.textContent,
    ).toBe("1 die next turn");
    expect(items[0]?.querySelector(".db-move-history-route")?.textContent).toBe(
      "E6 -> G6",
    );
    expect(items[1]?.getAttribute("data-tone")).toBe("good");
    // Without artwork, the empty icon slot still occupies the first grid column.
    expect(items[1]?.firstElementChild?.className).toBe("db-move-history-icon");
    expect(items[1]?.firstElementChild?.textContent).toBe("");
    expect(items[1]?.children[1]?.className).toBe("db-move-history-main");
    expect(items[1]?.children[2]?.className).toBe("db-move-history-route");
  } finally {
    await act(async () => root.unmount());
    host.remove();
  }
});
