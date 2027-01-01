import { useTableMessages } from "../table-locale";
import {
  Fragment,
  useEffect,
  useId,
  useRef,
  useState,
  type CSSProperties,
  type ReactNode,
} from "react";
import type {
  TableSurfaceTexture,
  TableZoneDefinition as TableZone,
} from "../types";
import type { ZoneHostId } from "@dreamboard-games/sdk";
import { usePileFit } from "./use-pile-fit";

export const TABLE_SURFACE_TEXTURES = [
  "felt",
  "marbled",
  "dots",
  "linen",
  "flat",
] as const satisfies readonly TableSurfaceTexture[];

export const DEFAULT_TABLE_SURFACE: TableSurfaceTexture = "felt";

/** Resolve light/dark tone from a `#rgb` or `#rrggbb` table color for automatic contrast. */
export function resolveTableTone(
  color: string | undefined,
): "light" | "dark" | undefined {
  if (!color) return undefined;
  const trimmed = color.trim();
  const match = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(trimmed);
  if (!match) return undefined;
  const raw = match[1];
  const hex =
    raw.length === 3
      ? raw[0] + raw[0] + raw[1] + raw[1] + raw[2] + raw[2]
      : raw;
  const r = Number.parseInt(hex.slice(0, 2), 16) / 255;
  const g = Number.parseInt(hex.slice(2, 4), 16) / 255;
  const b = Number.parseInt(hex.slice(4, 6), 16) / 255;
  const luminance = 0.2126 * r + 0.7152 * g + 0.0722 * b;
  return luminance > 0.56 ? "light" : "dark";
}

export function tableColorVariables(tableColor: string | undefined): {
  style?: CSSProperties;
  tone?: "light" | "dark";
} {
  if (!tableColor) return {};
  const tone = resolveTableTone(tableColor);
  return {
    tone,
    style: {
      "--table": tableColor,
      ...(tone
        ? { "--table-foreground": tone === "light" ? "#2b251e" : "#faf8f5" }
        : {}),
    } as CSSProperties,
  };
}

export interface TablePlayer {
  readonly id: string;
  readonly name: string;
}

export interface TableSurfaceProps<G = unknown> {
  readonly attached?: ReactNode;
  readonly zones: readonly TableZone<G>[];
  readonly players: readonly TablePlayer[];
  readonly viewerId: string;
  /** Whose turn it is. The opponents' area opens up while one of them acts. */
  readonly activePlayerIds?: readonly string[];
  /** Adapters supply already-projected cards and their controls. */
  renderZone(zone: TableZone<G>, hostId: ZoneHostId<G>): ReactNode;
  renderPlayer(player: TablePlayer): ReactNode;
  /** Optional card count per slot, powering hand-tab badges and compact empty rows. */
  zoneCount?(zone: TableZone<G>, hostId: ZoneHostId<G>): number | undefined;
  /** Whether a card drag is currently active. */
  readonly dragging?: boolean;
  /** The viewer's turn controls, opposite their seat above the hand. */
  readonly controls: ReactNode;
  /** Quiet utility controls (such as Controls help) paired with the viewer's seat. */
  readonly utility?: ReactNode;
  /** Optional compact shared tray strip (e.g. dice & tokens) shown above shared zones. */
  readonly tray?: ReactNode;
  /** Optional compact personal tray strip (e.g. viewer's dice & tokens) shown in the bottom dock above the hand. */
  readonly playerTray?: ReactNode;
  /** Optional custom table color overriding `--table` with automatic foreground contrast. */
  readonly tableColor?: string;
  /** Optional tabletop surface micro-texture; defaults to `"felt"`. */
  readonly tableSurface?: TableSurfaceTexture;
}

/** Zones that wrap within the room they are given, as beside a seat. */
function ZoneArea({
  zones,
  hostId,
  renderZone,
  zoneCount,
}: Pick<TableSurfaceProps, "zones" | "renderZone" | "zoneCount"> & {
  readonly hostId: string;
}) {
  return (
    <div className="db-table-zone-area">
      {zones.map((zone, index) => {
        const count = zoneCount?.(zone, hostId);
        return (
          <Fragment key={zone.id}>
            {zone.layout.newRow && index > 0 ? (
              <div className="db-table-row-break" />
            ) : null}
            <TableSlot
              zoneId={zone.id}
              hostId={hostId}
              display={zone.layout.display}
              size={zone.layout.size}
              slots={zone.layout.slots}
              prominence={zone.layout.prominence}
              empty={count === 0}
            >
              {renderZone(zone, hostId)}
            </TableSlot>
          </Fragment>
        );
      })}
    </div>
  );
}

/**
 * The table's frame. Other players sit along the top and the viewer's dock
 * runs along the bottom; the bands between them share the height that is
 * left, so the whole table fits its screen. Only when every row is at its
 * smallest does the middle scroll, and the top and dock stay in place.
 */
export function TableLayout({
  top,
  dock,
  tableColor,
  tableSurface = DEFAULT_TABLE_SURFACE,
  children,
}: {
  /** Other players' seats and anything shared along the top edge. */
  readonly top?: ReactNode;
  /** The viewer's own area, usually a `TableDock`. */
  readonly dock?: ReactNode;
  /** Optional custom table color overriding `--table`. */
  readonly tableColor?: string;
  /** Tabletop surface texture; defaults to `"felt"`. */
  readonly tableSurface?: TableSurfaceTexture;
  /** `TableBand`s, top to bottom. */
  readonly children?: ReactNode;
}) {
  const { style, tone } = tableColorVariables(tableColor);
  return (
    <div
      className="db-table-table"
      data-table-surface={tableSurface}
      data-table-tone={tone}
      style={style}
    >
      {top ? <div className="db-table-table-top">{top}</div> : null}
      <div className="db-table-table-middle">{children}</div>
      {dock}
    </div>
  );
}

/**
 * One line of zones across the table. Bands holding a row share the height
 * left between them, and the row's cards grow or shrink to fit; a band of
 * piles keeps their size.
 */
export function TableBand({
  label,
  children,
}: {
  readonly label?: string;
  /** `TableSlot`s, left to right. */
  readonly children: ReactNode;
}) {
  return (
    <div
      className="db-table-band"
      role={label ? "group" : undefined}
      aria-label={label}
    >
      {children}
    </div>
  );
}

/** A zone's place on the table. Its display and size set how big its cards are. */
export function TableSlot({
  display,
  size,
  slots,
  prominence,
  empty,
  zoneId,
  hostId,
  children,
}: {
  readonly display: TableZone["layout"]["display"];
  readonly zoneId?: string;
  readonly hostId?: string;
  readonly size?: TableZone["layout"]["size"];
  readonly slots?: number;
  readonly prominence?: TableZone["layout"]["prominence"];
  readonly empty?: boolean;
  readonly children: ReactNode;
}) {
  const positiveSlots =
    typeof slots === "number" && Number.isFinite(slots) && slots > 0
      ? Math.round(slots)
      : undefined;
  return (
    <div
      className="db-table-zone-slot"
      data-display={display}
      data-zone-id={zoneId}
      data-host-id={hostId}
      data-size={size ?? "standard"}
      data-slots={positiveSlots}
      data-prominence={prominence}
      data-empty={empty || undefined}
      style={
        positiveSlots
          ? ({ "--zone-slots": positiveSlots } as CSSProperties)
          : undefined
      }
    >
      {children}
    </div>
  );
}

/** The viewer's seat and turn controls flanking the hand in landscape, or sharing a bar above it on narrow screens. */
export function TableDock({
  seat,
  utility,
  controls,
  tray,
  start,
  handTabs,
  hand,
  end,
}: {
  readonly seat?: ReactNode;
  readonly utility?: ReactNode;
  readonly controls?: ReactNode;
  /** Optional personal tray strip (e.g. viewer's dice & tokens) centered above the hand. */
  readonly tray?: ReactNode;
  /** `TableSlot`s for piles at the hand's left end. */
  readonly start?: ReactNode;
  /** Optional tab strip when the viewer has multiple private hand zones. */
  readonly handTabs?: ReactNode;
  /** The hand's `TableSlot`. */
  readonly hand?: ReactNode;
  /** `TableSlot`s for piles at the hand's right end. */
  readonly end?: ReactNode;
}) {
  return (
    <footer
      className="db-table-dock"
      data-tabbed-hand={handTabs ? "true" : undefined}
    >
      <div className="db-table-player-bar">
        <div className="db-table-player-seat">
          {seat}
          {utility}
        </div>
        <div className="db-table-turn-controls">{controls}</div>
      </div>
      <div className="db-table-hand-row">
        <div className="db-table-seat-piles">
          <div className="db-table-zone-area">{start}</div>
        </div>
        <div className="db-table-hand-stack">
          {tray ? <div className="db-table-player-tray-bar">{tray}</div> : null}
          {handTabs}
          <div className="db-table-zone-area">{hand}</div>
        </div>
        <div className="db-table-seat-piles">
          <div className="db-table-zone-area">{end}</div>
        </div>
      </div>
    </footer>
  );
}

function Slots({
  zones,
  hostId,
  renderZone,
  zoneCount,
}: Pick<TableSurfaceProps, "zones" | "renderZone" | "zoneCount"> & {
  readonly hostId: string;
}) {
  return zones.map((zone) => {
    const count = zoneCount?.(zone, hostId);
    return (
      <TableSlot
        key={zone.id}
        zoneId={zone.id}
        hostId={hostId}
        display={zone.layout.display}
        size={zone.layout.size}
        slots={zone.layout.slots}
        prominence={zone.layout.prominence}
        empty={count === 0}
      >
        {renderZone(zone, hostId)}
      </TableSlot>
    );
  });
}

/** A band for each row of zones, split where a zone starts a new row. */
function Bands({
  zones,
  hostId,
  renderZone,
  zoneCount,
  facing = false,
}: Pick<TableSurfaceProps, "zones" | "renderZone" | "zoneCount"> & {
  readonly hostId: string;
  /** Across the table, the first row is the one nearest the middle. */
  readonly facing?: boolean;
}) {
  const rows: TableZone[][] = [];
  for (const zone of zones)
    if (zone.layout.newRow || rows.length === 0) rows.push([zone]);
    else rows.at(-1)!.push(zone);
  if (facing) rows.reverse();
  return rows.map((row) => (
    <TableBand key={row[0].id}>
      <Slots
        zones={row}
        hostId={hostId}
        renderZone={renderZone}
        zoneCount={zoneCount}
      />
    </TableBand>
  ));
}

/** One composition for editor previews and games; visibility stays with the projection. */
export function TableSurface<G>(props: TableSurfaceProps<G>): ReactNode;
export function TableSurface({
  zones,
  attached,
  players,
  viewerId,
  activePlayerIds = [],
  renderZone,
  renderPlayer,
  zoneCount,
  dragging = false,
  controls,
  utility,
  tray,
  playerTray,
  tableColor,
  tableSurface,
}: TableSurfaceProps) {
  const text = useTableMessages();
  const references = zones.filter(
    (zone) => zone.layout.display === "reference",
  );
  const shared = zones.filter(
    (zone) => zone.scope === "shared" && zone.layout.display !== "reference",
  );
  const playerZones = zones.filter((zone) => zone.scope === "perPlayer");
  const tableZones = playerZones.filter(
    (zone) =>
      zone.layout.display !== "hand" &&
      zone.layout.display !== "reference" &&
      zone.layout.display !== "pile",
  );
  const handZones = playerZones.filter(
    (zone) => zone.layout.display === "hand",
  );
  // The viewer's own piles dock at the ends of their hand, in authored order,
  // so their rows get the table's whole width.
  const ownPiles = playerZones.filter((zone) => zone.layout.display === "pile");
  const leftPiles = ownPiles.slice(0, Math.ceil(ownPiles.length / 2));
  const rightPiles = ownPiles.slice(leftPiles.length);
  const opponentZones = playerZones.filter((zone) => {
    if (zone.layout.display === "reference") return false;
    return zone.layout.display === "hand"
      ? zone.visibility === "public"
      : zone.visibility !== "ownerOnly";
  });
  // Another player's piles shrink beside their seat; their cards stay in view.
  const opponentPiles = opponentZones.filter(
    (zone) => zone.layout.display === "pile",
  );
  const opponentCards = opponentZones.filter(
    (zone) => zone.layout.display !== "pile",
  );
  const opponents = players.filter((player) => player.id !== viewerId);
  const viewer = players.find((player) => player.id === viewerId);
  // Opponents share one area across the table. It opens up on an opponent's
  // turn and rests small on the viewer's, or while everyone acts together.
  const acting = activePlayerIds.includes(viewerId)
    ? undefined
    : opponents.find((player) => activePlayerIds.includes(player.id))?.id;
  // A narrow table shows one opponent's cards at a time; wide tables show all.
  // A choice lasts until another opponent acts.
  const [chosenOpponent, setChosenOpponent] = useState<{
    readonly id: string;
    readonly acting: string | undefined;
  }>();
  const shownOpponent =
    opponents.find(
      (player) =>
        player.id === chosenOpponent?.id &&
        (!acting || chosenOpponent.acting === acting),
    )?.id ??
    acting ??
    opponents[0]?.id;
  const chooseOpponent = (id: string) => setChosenOpponent({ id, acting });
  const opponentsRest =
    !acting &&
    opponents.every((player) =>
      opponentCards.every((zone) => zoneCount?.(zone, player.id) === 0),
    );
  // Multiple private hand zones share one docked fan via named tabs with counts.
  const [chosenHand, setChosenHand] = useState<string>();
  const defaultHandId =
    (viewer &&
      handZones.find((zone) => (zoneCount?.(zone, viewer.id) ?? 0) > 0)?.id) ??
    handZones[0]?.id;
  const activeHandId = handZones.some((zone) => zone.id === chosenHand)
    ? chosenHand
    : defaultHandId;
  const activeHandZones =
    handZones.length > 1
      ? handZones.filter((zone) => zone.id === activeHandId)
      : handZones;

  // Optional shared sections render as local viewer tabs (e.g. Table / Market).
  const hasNamedSections = shared.some((zone) => Boolean(zone.layout.section));
  const sections: {
    readonly key: string;
    readonly label: string;
    readonly zones: TableZone[];
  }[] = [];
  if (hasNamedSections) {
    const byKey = new Map<string, TableZone[]>();
    for (const zone of shared) {
      const key = zone.layout.section?.trim() || "";
      let list = byKey.get(key);
      if (!list) {
        list = [];
        byKey.set(key, list);
        sections.push({
          key,
          label: key || text.tableSection,
          zones: list,
        });
      }
      list.push(zone);
    }
  }
  const [chosenSection, setChosenSection] = useState<string>();
  const activeSectionKey = sections.some(
    (section) => section.key === chosenSection,
  )
    ? chosenSection
    : sections[0]?.key;
  const visibleShared = hasNamedSections
    ? (sections.find((section) => section.key === activeSectionKey)?.zones ??
      shared)
    : shared;
  const sharedSection = useRef<HTMLElement>(null);
  usePileFit(
    sharedSection,
    JSON.stringify([
      visibleShared.map((zone) => [zone.id, zone.layout]),
      tableZones.map((zone) => [zone.id, zone.layout]),
      players.length,
      Boolean(tray),
    ]),
  );
  const handTabList = useRef<HTMLDivElement>(null);
  const sectionTabList = useRef<HTMLElement>(null);
  const hasHandTabs = !!viewer && handZones.length > 1;
  const hasSectionTabs = sections.length > 1;
  useEffect(() => {
    if (!dragging || (!hasHandTabs && !hasSectionTabs)) return;
    const doc = (handTabList.current ?? sectionTabList.current)!.ownerDocument;
    // Pointer capture routes movement to the pressed card or body.
    function switchTab(event: PointerEvent) {
      if (!event.isPrimary) return;
      const tab = doc
        .elementFromPoint(event.clientX, event.clientY)
        ?.closest<HTMLButtonElement>(
          'button[role="tab"][aria-selected="false"]',
        );
      if (!tab) return;
      if (handTabList.current?.contains(tab)) setChosenHand(tab.dataset.zoneId);
      if (sectionTabList.current?.contains(tab))
        setChosenSection(tab.dataset.sectionKey);
    }
    doc.addEventListener("pointermove", switchTab, {
      capture: true,
      passive: true,
    });
    return () => doc.removeEventListener("pointermove", switchTab, true);
  }, [dragging, hasHandTabs, hasSectionTabs]);
  const id = useId();
  const top =
    opponents.length > 0 || references.length > 0 ? (
      <>
        {opponents.length > 0 ? (
          <header className="db-table-opponents" aria-label={text.otherPlayers}>
            {opponents.map((player) => (
              <section
                key={player.id}
                className="db-table-opponent"
                aria-label={player.name}
              >
                <div
                  className="db-table-opponent-summary"
                  data-expandable={
                    opponents.length > 1 && opponentCards.length > 0
                      ? "true"
                      : undefined
                  }
                  data-selected={
                    opponents.length > 1 &&
                    opponentCards.length > 0 &&
                    shownOpponent === player.id
                      ? "true"
                      : undefined
                  }
                  onClick={
                    opponents.length > 1 && opponentCards.length > 0
                      ? (event) => {
                          if (
                            (event.target as Element).closest(
                              'button, a, input, [role="button"]',
                            )
                          )
                            return;
                          chooseOpponent(player.id);
                        }
                      : undefined
                  }
                >
                  {renderPlayer(player)}
                  <div className="db-table-seat-piles">
                    <ZoneArea
                      zones={opponentPiles}
                      hostId={player.id}
                      renderZone={renderZone}
                      zoneCount={zoneCount}
                    />
                  </div>
                  {opponents.length > 1 && opponentCards.length > 0 ? (
                    <button
                      type="button"
                      className="db-table-opponent-toggle"
                      aria-label={text.showPlayerCards(player.name)}
                      aria-pressed={shownOpponent === player.id}
                      aria-controls={`${id}-${player.id}`}
                      onClick={() => chooseOpponent(player.id)}
                    >
                      <span
                        className="db-table-opponent-chevron"
                        aria-hidden="true"
                      />
                    </button>
                  ) : null}
                </div>
              </section>
            ))}
          </header>
        ) : null}
        {references.length > 0 ? (
          <aside
            className="db-table-references"
            aria-label={text.referenceCards}
          >
            <ZoneArea
              zones={references.filter((zone) => zone.scope === "shared")}
              hostId="table"
              renderZone={renderZone}
              zoneCount={zoneCount}
            />
            {players.map((player) => (
              <ZoneArea
                key={player.id}
                zones={references.filter(
                  (zone) =>
                    zone.scope === "perPlayer" &&
                    (player.id === viewerId || zone.visibility !== "ownerOnly"),
                )}
                hostId={player.id}
                renderZone={renderZone}
                zoneCount={zoneCount}
              />
            ))}
          </aside>
        ) : null}
      </>
    ) : null;
  const own = (owned: readonly TableZone[]) =>
    viewer ? (
      <Slots
        zones={owned}
        hostId={viewer.id}
        renderZone={renderZone}
        zoneCount={zoneCount}
      />
    ) : null;
  const handTabs = hasHandTabs ? (
    <div
      ref={handTabList}
      role="tablist"
      aria-label={text.handZones}
      className="db-table-hand-tabs"
    >
      {handZones.map((zone) => {
        const selected = zone.id === activeHandId;
        const count = zoneCount?.(zone, viewer.id);
        return (
          <button
            key={zone.id}
            type="button"
            role="tab"
            aria-selected={selected}
            className="db-table-tab"
            data-zone-id={zone.id}
            data-host-id={viewer.id}
            onClick={() => setChosenHand(zone.id)}
          >
            <span>{zone.name}</span>
            {count !== undefined ? (
              <span className="db-table-tab-count">{count}</span>
            ) : null}
          </button>
        );
      })}
    </div>
  ) : null;
  return (
    <TableLayout
      top={top}
      tableColor={tableColor}
      tableSurface={tableSurface}
      dock={
        <TableDock
          seat={viewer ? renderPlayer(viewer) : null}
          utility={utility}
          controls={controls}
          tray={playerTray}
          start={own(leftPiles)}
          handTabs={handTabs}
          hand={own(activeHandZones)}
          end={own(rightPiles)}
        />
      }
    >
      {opponents.length > 0 && opponentCards.length > 0 ? (
        <div
          className="db-table-opponent-area"
          data-acting={acting ? "true" : undefined}
          data-rest={opponentsRest || undefined}
        >
          {opponents.map((player) => (
            <section
              key={player.id}
              id={`${id}-${player.id}`}
              className="db-table-opponent-cards"
              aria-label={text.playerCards(player.name)}
              data-shown={shownOpponent === player.id}
            >
              <Bands
                zones={opponentCards}
                hostId={player.id}
                renderZone={renderZone}
                zoneCount={zoneCount}
                facing
              />
            </section>
          ))}
        </div>
      ) : null}
      {hasSectionTabs ? (
        <nav
          ref={sectionTabList}
          role="tablist"
          aria-label={text.tableSections}
          className="db-table-section-tabs"
        >
          {sections.map((section) => {
            const selected = section.key === activeSectionKey;
            const total = zoneCount
              ? section.zones.reduce(
                  (sum, zone) => sum + (zoneCount(zone, "table") ?? 0),
                  0,
                )
              : undefined;
            return (
              <button
                key={section.key || "__default__"}
                type="button"
                role="tab"
                aria-selected={selected}
                className="db-table-tab"
                data-section-key={section.key}
                onClick={() => setChosenSection(section.key)}
              >
                <span>{section.label}</span>
                {total !== undefined ? (
                  <span className="db-table-tab-count">{total}</span>
                ) : null}
              </button>
            );
          })}
        </nav>
      ) : null}
      {tray ? <div className="db-table-tray-bar">{tray}</div> : null}
      {visibleShared.length > 0 ? (
        <section
          ref={sharedSection}
          className="db-table-shared"
          aria-label={text.sharedTable}
        >
          <Bands
            zones={visibleShared}
            hostId="table"
            renderZone={renderZone}
            zoneCount={zoneCount}
          />
        </section>
      ) : null}
      {viewer ? (
        <section className="db-table-player-area" aria-label={viewer.name}>
          <Bands
            zones={tableZones}
            hostId={viewer.id}
            renderZone={renderZone}
            zoneCount={zoneCount}
          />
        </section>
      ) : null}
      {attached}
    </TableLayout>
  );
}

/**
 * A table where every player's cards stay in view: a tile per player, shared
 * zones along the top and the viewer's hand docked below. Like `TableSurface`,
 * it serves editor previews and games alike.
 */
export type TileTableSurfaceProps<G = unknown> = TableSurfaceProps<G> & {
  /** Replaces the plain tile, for a game with more to show around the cards. */
  renderTile?(player: TablePlayer, cards: ReactNode): ReactNode;
  /** Sits between the shared zones and any reference cards. */
  readonly status?: ReactNode;
};
export function TileTableSurface<G>(props: TileTableSurfaceProps<G>): ReactNode;
export function TileTableSurface({
  zones,
  attached,
  players,
  viewerId,
  renderZone,
  renderPlayer,
  controls,
  utility,
  tray,
  playerTray,
  tableColor,
  tableSurface,
  renderTile = (player, cards) => (
    <div className="db-table-tile">
      {renderPlayer(player)}
      {cards}
    </div>
  ),
  status,
}: TileTableSurfaceProps) {
  const text = useTableMessages();
  const shared = zones.filter((zone) => zone.scope === "shared");
  const playerZones = zones.filter((zone) => zone.scope === "perPlayer");
  const hands = playerZones.filter((zone) => zone.layout.display === "hand");
  const viewerRows = playerZones.filter(
    (zone) => zone.layout.display !== "hand",
  );
  const opponentRows = playerZones.filter((zone) =>
    zone.layout.display === "hand"
      ? zone.visibility === "public"
      : zone.visibility !== "ownerOnly",
  );
  return (
    <TableLayout
      tableColor={tableColor}
      tableSurface={tableSurface}
      top={
        <div className="db-table-tile-top">
          <Slots
            zones={shared.filter((zone) => zone.layout.display !== "reference")}
            hostId="table"
            renderZone={renderZone}
          />
          <div className="db-table-tile-status">{status}</div>
          <Slots
            zones={shared.filter((zone) => zone.layout.display === "reference")}
            hostId="table"
            renderZone={renderZone}
          />
        </div>
      }
      dock={
        <TableDock
          utility={utility}
          controls={controls}
          tray={playerTray}
          hand={
            <div className="db-table-tile-hand">
              <Slots zones={hands} hostId={viewerId} renderZone={renderZone} />
            </div>
          }
        />
      }
    >
      {tray ? <div className="db-table-tray-bar">{tray}</div> : null}
      <div role="group" aria-label={text.players} className="db-table-tiles">
        {players.map((player) => (
          <Fragment key={player.id}>
            {renderTile(
              player,
              (player.id === viewerId ? viewerRows : opponentRows).map(
                (zone) => (
                  <Fragment key={zone.id}>
                    {renderZone(zone, player.id)}
                  </Fragment>
                ),
              ),
            )}
          </Fragment>
        ))}
      </div>
      {attached}
    </TableLayout>
  );
}
