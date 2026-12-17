import { zoneDropRoutes } from "./components/zone";
import { renderToStaticMarkup } from "react-dom/server";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { GlobalRegistrator } from "@happy-dom/global-registrator";
import { expect, test } from "vitest";
import {
  resolveTableTone,
  TableSlot,
  TableSurface,
  TileTableSurface,
} from "./components/table-surface";
import type { TableZoneDefinition } from "./types";

const zones: TableZoneDefinition[] = [
  {
    id: "market",
    name: "Market",
    scope: "shared",
    visibility: "public",
    layout: { display: "row" },
  },
  {
    id: "keeps",
    name: "Keeps",
    scope: "perPlayer",
    visibility: "public",
    layout: { display: "row" },
  },
  {
    id: "hand",
    name: "Hand",
    scope: "perPlayer",
    visibility: "ownerOnly",
    layout: { display: "hand" },
  },
  {
    id: "open-hand",
    name: "Open hand",
    scope: "perPlayer",
    visibility: "public",
    layout: { display: "hand" },
  },
];
test("the tile layout addresses each public seat and docks only the viewer's hand", () => {
  const html = renderToStaticMarkup(
    <TileTableSurface
      zones={zones}
      players={[
        { id: "A", name: "Alice" },
        { id: "B", name: "Bob" },
      ]}
      viewerId="A"
      controls={<button>Pass</button>}
      renderPlayer={(player) => <b>{player.name}</b>}
      renderZone={(zone, hostId) => (
        <span>
          {zone.name}/{hostId}
        </span>
      )}
    />,
  );
  for (const label of [
    "Market/table",
    "Keeps/A",
    "Keeps/B",
    "Hand/A",
    "Alice",
    "Bob",
    "Pass",
  ])
    expect(html).toContain(label);
  const [tiles, dock] = html.split("<footer");
  expect(tiles).toContain("Open hand/B");
  expect(tiles).not.toContain("Open hand/A");
  expect(dock).toContain("Open hand/A");
  expect(dock).not.toContain("Open hand/B");
  expect(html).not.toContain("Hand/B");
});
test("the table dock separates seat utility controls from turn controls", () => {
  const html = renderToStaticMarkup(
    <TileTableSurface
      zones={zones}
      players={[{ id: "A", name: "Alice" }]}
      viewerId="A"
      utility={<button>Help</button>}
      controls={<button>End turn</button>}
      renderPlayer={(player) => <b>{player.name}</b>}
      renderZone={(zone, hostId) => (
        <span>
          {zone.name}/{hostId}
        </span>
      )}
    />,
  );
  const seatCluster = html.split("db-table-player-seat")[1].split("</div>")[0];
  const turnCluster = html
    .split("db-table-turn-controls")[1]
    .split("</div>")[0];
  expect(seatCluster).toContain("Help");
  expect(seatCluster).not.toContain("End turn");
  expect(turnCluster).toContain("End turn");
  expect(turnCluster).not.toContain("Help");
});
test("zone slots expose stable selectors independent of their display label", () => {
  const html = renderToStaticMarkup(
    <TableSlot
      zoneId="draw"
      hostId="table"
      display="row"
      slots={4}
      prominence="secondary"
      empty
    >
      Library
    </TableSlot>,
  );
  expect(html).toContain('data-zone-id="draw"');
  expect(html).toContain('data-host-id="table"');
  expect(html).toContain('data-display="row"');
  expect(html).toContain('data-size="standard"');
  expect(html).toContain('data-slots="4"');
  expect(html).toContain('data-prominence="secondary"');
  expect(html).toContain('data-empty="true"');
  expect(html).toContain("--zone-slots:4");
});

test("TableSurface tabs multiple private hands with counts and switches on click or drag hover", async () => {
  GlobalRegistrator.register();
  Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
  const host = document.createElement("div");
  document.body.append(host);
  const root = createRoot(host);
  const multiHandZones: TableZoneDefinition[] = [
    {
      id: "trick",
      name: "Current trick",
      scope: "shared",
      visibility: "public",
      layout: { display: "row", size: "wide", prominence: "primary" },
    },
    {
      id: "hand",
      name: "Hand",
      scope: "perPlayer",
      visibility: "ownerOnly",
      layout: { display: "hand", size: "wide" },
    },
    {
      id: "build",
      name: "Your build deck",
      scope: "perPlayer",
      visibility: "ownerOnly",
      layout: { display: "hand", size: "standard" },
    },
    {
      id: "charms",
      name: "Owned charms",
      scope: "perPlayer",
      visibility: "public",
      layout: { display: "row", size: "standard" },
    },
  ];
  const counts: Record<string, number> = {
    "hand:A": 0,
    "build:A": 4,
    "charms:B": 0,
    "charms:A": 0,
    "trick:table": 0,
  };
  try {
    await act(async () =>
      root.render(
        <TableSurface
          zones={multiHandZones}
          players={[
            { id: "A", name: "Alice" },
            { id: "B", name: "Bob" },
          ]}
          viewerId="A"
          controls={null}
          renderPlayer={(player) => <b>{player.name}</b>}
          renderZone={(zone, hostId) => (
            <span data-rendered={`${zone.id}:${hostId}`}>{zone.name}</span>
          )}
          zoneCount={(zone, hostId) => counts[`${zone.id}:${hostId}`]}
        />,
      ),
    );
    const tabs = host.querySelectorAll<HTMLButtonElement>(
      '.db-table-hand-tabs [role="tab"]',
    );
    expect(tabs).toHaveLength(2);
    expect(tabs[0].textContent).toBe("Hand0");
    expect(tabs[1].textContent).toBe("Your build deck4");
    // Opens on the first non-empty private hand instead of an empty one.
    expect(tabs[1].getAttribute("aria-selected")).toBe("true");
    expect(host.querySelector('[data-rendered="build:A"]')).not.toBeNull();
    expect(host.querySelector('[data-rendered="hand:A"]')).toBeNull();
    expect(
      host
        .querySelector('[data-zone-id="charms"][data-host-id="A"]')
        ?.getAttribute("data-empty"),
    ).toBe("true");

    await act(async () => tabs[0].click());
    expect(tabs[0].getAttribute("aria-selected")).toBe("true");
    expect(host.querySelector('[data-rendered="hand:A"]')).not.toBeNull();
    expect(host.querySelector('[data-rendered="build:A"]')).toBeNull();
  } finally {
    await act(async () => root.unmount());
    host.remove();
    await GlobalRegistrator.unregister();
    Reflect.deleteProperty(globalThis, "IS_REACT_ACT_ENVIRONMENT");
  }
});

test("TableSurface groups shared zones into local section tabs when section is set", async () => {
  GlobalRegistrator.register();
  Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
  const host = document.createElement("div");
  document.body.append(host);
  const root = createRoot(host);
  const sectionedZones: TableZoneDefinition[] = [
    {
      id: "trick",
      name: "Current trick",
      scope: "shared",
      visibility: "public",
      layout: { display: "row", size: "wide" },
    },
    {
      id: "build_market",
      name: "Build row",
      scope: "shared",
      visibility: "public",
      layout: { display: "row", slots: 4, section: "Market" },
    },
    {
      id: "curse_market",
      name: "Curse row",
      scope: "shared",
      visibility: "public",
      layout: { display: "row", slots: 2, section: "Market" },
    },
  ];
  const counts: Record<string, number> = {
    trick: 0,
    build_market: 4,
    curse_market: 2,
  };
  try {
    await act(async () =>
      root.render(
        <TableSurface
          zones={sectionedZones}
          players={[{ id: "A", name: "Alice" }]}
          viewerId="A"
          controls={null}
          renderPlayer={(player) => <b>{player.name}</b>}
          renderZone={(zone) => (
            <span data-rendered={zone.id}>{zone.name}</span>
          )}
          zoneCount={(zone) => counts[zone.id]}
        />,
      ),
    );
    const tabs = host.querySelectorAll<HTMLButtonElement>(
      '.db-table-section-tabs [role="tab"]',
    );
    expect(tabs).toHaveLength(2);
    expect(tabs[0].textContent).toBe("Table0");
    expect(tabs[1].textContent).toBe("Market6");
    expect(host.querySelector('[data-rendered="trick"]')).not.toBeNull();
    expect(host.querySelector('[data-rendered="build_market"]')).toBeNull();

    await act(async () => tabs[1].click());
    expect(tabs[1].getAttribute("aria-selected")).toBe("true");
    expect(host.querySelector('[data-rendered="trick"]')).toBeNull();
    expect(host.querySelector('[data-rendered="build_market"]')).not.toBeNull();
    expect(host.querySelector('[data-rendered="curse_market"]')).not.toBeNull();
  } finally {
    await act(async () => root.unmount());
    host.remove();
    await GlobalRegistrator.unregister();
    Reflect.deleteProperty(globalThis, "IS_REACT_ACT_ENVIRONMENT");
  }
});

test("a zone reorders its own cards and routes incoming cards to its move fallback", () => {
  const zone = zones[1];
  const fallbackDrop = {
    interaction: "play.move",
    params: { destination: "Keeps/A" },
  };
  const reorder = { interaction: "play.reorder" };
  const props = { fallbackDrop, reorder };
  const own = {
    id: "ace",
    zone: zone.id,
    hostId: "A",
    getInteractions: () => [],
  };
  const anotherZone = { ...own, zone: "hand" };
  const anotherSeat = { ...own, hostId: "B" };
  expect(zoneDropRoutes(zone, "A", [own], props)).toEqual({
    binding: fallbackDrop,
    positionReorder: reorder,
  });
  for (const cards of [[anotherZone], [anotherSeat], [own, anotherSeat]]) {
    expect(zoneDropRoutes(zone, "A", cards, props)).toEqual({
      binding: fallbackDrop,
      positionReorder: undefined,
    });
  }
  const insert = { interaction: "play.place" };
  const precise = { ...props, insert };
  expect(zoneDropRoutes(zone, "A", [anotherZone], precise)).toEqual({
    binding: fallbackDrop,
    positionReorder: insert,
  });
  expect(zoneDropRoutes(zone, "A", [own], precise).positionReorder).toBe(
    reorder,
  );
  expect(
    zoneDropRoutes(zone, "A", [anotherZone, anotherSeat], precise)
      .positionReorder,
  ).toBeUndefined();
  const primary = { interaction: "play.card" };
  expect(
    zoneDropRoutes(zone, "A", [own, anotherZone], { drop: primary }, [
      { interactionKey: fallbackDrop.interaction },
    ]).binding,
  ).toBeNull();
  expect(
    zoneDropRoutes(zone, "A", [anotherZone], {
      drop: primary,
      insert,
      reorder,
    }),
  ).toEqual({
    binding: null,
    positionReorder: insert,
  });
  expect(zoneDropRoutes(zone, "A", [anotherZone], { drop: primary })).toEqual({
    binding: primary,
    positionReorder: undefined,
  });
  expect(
    zoneDropRoutes(zone, "A", [anotherZone], { reorder }).positionReorder,
  ).toBe(reorder);
});

test("TableSurface applies surface texture defaults, custom table color, and automatic light/dark tone", () => {
  expect(resolveTableTone("#5c4334")).toBe("dark");
  expect(resolveTableTone("#dfd6c5")).toBe("light");
  expect(resolveTableTone("#fff")).toBe("light");
  expect(resolveTableTone("navy")).toBeUndefined();

  const defaultHtml = renderToStaticMarkup(
    <TableSurface
      zones={zones}
      players={[{ id: "A", name: "Alice" }]}
      viewerId="A"
      controls={null}
      renderPlayer={(player) => <b>{player.name}</b>}
      renderZone={(zone) => <span>{zone.name}</span>}
    />,
  );
  expect(defaultHtml).toContain('data-table-surface="felt"');

  const customHtml = renderToStaticMarkup(
    <TableSurface
      zones={zones}
      players={[{ id: "A", name: "Alice" }]}
      viewerId="A"
      tableColor="#dfd6c5"
      tableSurface="marbled"
      controls={null}
      renderPlayer={(player) => <b>{player.name}</b>}
      renderZone={(zone) => <span>{zone.name}</span>}
    />,
  );
  expect(customHtml).toContain('data-table-surface="marbled"');
  expect(customHtml).toContain('data-table-tone="light"');
  expect(customHtml).toContain("--table:#dfd6c5");
  expect(customHtml).toContain("--table-foreground:#2b251e");
});
