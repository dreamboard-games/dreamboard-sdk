import { useTableMessages } from "../table-locale";
import { Fragment, useId, useState, type ReactNode } from "react";
import type { TableZoneDefinition as TableZone } from "../types";
import type { ZoneHostId } from "@dreamboard-games/sdk";

export interface TablePlayer {
  readonly id: string;
  readonly name: string;
}

export interface TableSurfaceProps<G = unknown> {
  readonly attached?: ReactNode;
  readonly zones: readonly TableZone<G>[];
  readonly players: readonly TablePlayer[];
  readonly viewerId: string;
  /** Adapters supply already-projected cards and their controls. */
  renderZone(zone: TableZone<G>, hostId: ZoneHostId<G>): ReactNode;
  renderPlayer(player: TablePlayer): ReactNode;
  /** The viewer's turn controls, opposite their seat above the hand. */
  readonly controls: ReactNode;
  /** Quiet utility controls (such as Controls help) paired with the viewer's seat. */
  readonly utility?: ReactNode;
}

/** Zones that wrap within the room they are given, as beside a seat. */
function ZoneArea({
  zones,
  hostId,
  renderZone,
}: Pick<TableSurfaceProps, "zones" | "renderZone"> & {
  readonly hostId: string;
}) {
  return (
    <div className="db-table-zone-area">
      {zones.map((zone, index) => (
        <Fragment key={zone.id}>
          {zone.layout.newRow && index > 0 ? (
            <div className="db-table-row-break" />
          ) : null}
          <TableSlot
            zoneId={zone.id}
            hostId={hostId}
            display={zone.layout.display}
            size={zone.layout.size}
          >
            {renderZone(zone, hostId)}
          </TableSlot>
        </Fragment>
      ))}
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
  children,
}: {
  /** Other players' seats and anything shared along the top edge. */
  readonly top?: ReactNode;
  /** The viewer's own area, usually a `TableDock`. */
  readonly dock?: ReactNode;
  /** `TableBand`s, top to bottom. */
  readonly children?: ReactNode;
}) {
  return (
    <div className="db-table-table">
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
  zoneId,
  hostId,
  children,
}: {
  readonly display: TableZone["layout"]["display"];
  readonly zoneId?: string;
  readonly hostId?: string;
  readonly size?: TableZone["layout"]["size"];
  readonly children: ReactNode;
}) {
  return (
    <div
      className="db-table-zone-slot"
      data-display={display}
      data-zone-id={zoneId}
      data-host-id={hostId}
      data-size={size ?? "standard"}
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
  start,
  hand,
  end,
}: {
  readonly seat?: ReactNode;
  readonly utility?: ReactNode;
  readonly controls?: ReactNode;
  /** `TableSlot`s for piles at the hand's left end. */
  readonly start?: ReactNode;
  /** The hand's `TableSlot`. */
  readonly hand?: ReactNode;
  /** `TableSlot`s for piles at the hand's right end. */
  readonly end?: ReactNode;
}) {
  return (
    <footer className="db-table-dock">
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
        <div className="db-table-zone-area">{hand}</div>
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
}: Pick<TableSurfaceProps, "zones" | "renderZone"> & {
  readonly hostId: string;
}) {
  return zones.map((zone) => (
    <TableSlot
      key={zone.id}
      zoneId={zone.id}
      hostId={hostId}
      display={zone.layout.display}
      size={zone.layout.size}
    >
      {renderZone(zone, hostId)}
    </TableSlot>
  ));
}

/** A band for each row of zones, split where a zone starts a new row. */
function Bands({
  zones,
  hostId,
  renderZone,
  facing = false,
}: Pick<TableSurfaceProps, "zones" | "renderZone"> & {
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
      <Slots zones={row} hostId={hostId} renderZone={renderZone} />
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
  renderZone,
  renderPlayer,
  controls,
  utility,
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
  // A lone opponent faces the viewer across the table: their rows mirror the
  // viewer's at the same size. More opponents share the top edge, smaller.
  const facing = opponents.length === 1 ? opponents[0] : undefined;
  // A narrow table shows one opponent's cards at a time; wide tables show all.
  const [chosenOpponent, setChosenOpponent] = useState<string>();
  const shownOpponent = opponents.some((player) => player.id === chosenOpponent)
    ? chosenOpponent
    : opponents[0]?.id;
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
                          setChosenOpponent(player.id);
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
                    />
                  </div>
                  {opponents.length > 1 && opponentCards.length > 0 ? (
                    <button
                      type="button"
                      className="db-table-opponent-toggle"
                      aria-label={text.showPlayerCards(player.name)}
                      aria-pressed={shownOpponent === player.id}
                      aria-controls={`${id}-${player.id}`}
                      onClick={() => setChosenOpponent(player.id)}
                    >
                      <span
                        className="db-table-opponent-chevron"
                        aria-hidden="true"
                      />
                    </button>
                  ) : null}
                </div>
                {facing ? null : (
                  <div
                    id={`${id}-${player.id}`}
                    className="db-table-opponent-cards"
                    data-shown={shownOpponent === player.id}
                  >
                    <ZoneArea
                      zones={opponentCards}
                      hostId={player.id}
                      renderZone={renderZone}
                    />
                  </div>
                )}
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
              />
            ))}
          </aside>
        ) : null}
      </>
    ) : null;
  const own = (owned: readonly TableZone[]) =>
    viewer ? (
      <Slots zones={owned} hostId={viewer.id} renderZone={renderZone} />
    ) : null;
  return (
    <TableLayout
      top={top}
      dock={
        <TableDock
          seat={viewer ? renderPlayer(viewer) : null}
          utility={utility}
          controls={controls}
          start={own(leftPiles)}
          hand={own(handZones)}
          end={own(rightPiles)}
        />
      }
    >
      {facing && opponentCards.length > 0 ? (
        <section
          className="db-table-opponent-area"
          aria-label={text.playerCards(facing.name)}
        >
          <Bands
            zones={opponentCards}
            hostId={facing.id}
            renderZone={renderZone}
            facing
          />
        </section>
      ) : null}
      {shared.length > 0 ? (
        <section className="db-table-shared" aria-label={text.sharedTable}>
          <Bands zones={shared} hostId="table" renderZone={renderZone} />
        </section>
      ) : null}
      {viewer ? (
        <section className="db-table-player-area" aria-label={viewer.name}>
          <Bands
            zones={tableZones}
            hostId={viewer.id}
            renderZone={renderZone}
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
          hand={
            <div className="db-table-tile-hand">
              <Slots zones={hands} hostId={viewerId} renderZone={renderZone} />
            </div>
          }
        />
      }
    >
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
