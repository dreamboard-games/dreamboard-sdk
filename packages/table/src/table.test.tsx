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
