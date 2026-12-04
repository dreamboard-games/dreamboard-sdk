import { zoneDropRoutes } from "./components/zone";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, test } from "vitest";
import { TableSlot, TileTableSurface } from "./components/table-surface";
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
    <TableSlot zoneId="draw" hostId="table" display="pile">
      Library
    </TableSlot>,
  );
  expect(html).toContain('data-zone-id="draw"');
  expect(html).toContain('data-host-id="table"');
  expect(html).toContain('data-display="pile"');
  expect(html).toContain('data-size="standard"');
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
