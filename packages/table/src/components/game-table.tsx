import { useTableMessages } from "../table-locale";
import { useEffect, useMemo } from "react";
import {
  parseCardSlotHostId,
  type ShortcutBinding,
} from "@dreamboard-games/sdk";
import { useAmbientMusic } from "../ambient";
import { useDragOverlay, useGame, useGameShortcuts } from "../runtime";
import type { GameTableProps, TableZoneDefinition, ZoneLayout } from "../types";
import { TableSurface, tableColorVariables } from "./table-surface";
import { TableActionsContext } from "./action-surface";
import { TableZone } from "./zone";
import { Controls, PendingAction, SeatSummary } from "./controls";
import { DealShuffleCue } from "./pile-riffle";
import { useDealIntro } from "./deal-intro";
import { FreePlayComponentsProvider } from "../free-play-components";

const EMPTY_BINDINGS: readonly ShortcutBinding<unknown>[] = [];
function defaultLayout(
  zone: Pick<TableZoneDefinition, "scope" | "visibility">,
): ZoneLayout {
  if (zone.visibility === "ownerOnly" && zone.scope === "perPlayer")
    return { display: "hand" };
  return { display: zone.visibility === "hidden" ? "pile" : "row" };
}
export function GameTable({
  className = "",
  ambient,
  bindings = EMPTY_BINDINGS,
  layout,
  tableColor,
  tableSurface,
  cardActionsLayout,
  renderZone,
  renderCard,
  renderPlayer,
  actions,
  turn,
  tray,
  playerTray,
  status,
  footer,
  dealIntro = false,
  surface: Surface = TableSurface,
}: GameTableProps) {
  const text = useTableMessages();
  const game = useGame();
  const overlay = useDragOverlay();
  const { dealing, shuffle } = useDealIntro(dealIntro);
  useAmbientMusic(ambient);
  useGameShortcuts({ bindings });
  useEffect(() => {
    function clear(event: KeyboardEvent) {
      if (
        event.key === "Escape" &&
        !event.defaultPrevented &&
        !document.querySelector('[role="dialog"]')
      )
        game.cardSelection.clear();
    }
    document.addEventListener("keydown", clear);
    return () => document.removeEventListener("keydown", clear);
  }, [game.cardSelection]);
  const resolvedActionsLayout =
    cardActionsLayout ??
    (/\bdb-free-play\b/.test(className) ? "toolbar" : "menu");
  const tableActions = useMemo(
    () => ({
      layout: resolvedActionsLayout,
      ...tableColorVariables(tableColor),
    }),
    [resolvedActionsLayout, tableColor],
  );
  if (!game.snapshot || !game.me)
    return (
      <main className="db-table-game grid place-items-center">
        {text.connecting}
      </main>
    );
  const definitions = new Map<string, TableZoneDefinition>();
  const projected = game.zones.getAll();
  for (const { id, metadata } of projected) {
    if (metadata && !definitions.has(id)) {
      const zoneLayout = layout?.[id] ?? defaultLayout(metadata);
      if (zoneLayout.display === "tray") continue;
      definitions.set(id, {
        id,
        ...metadata,
        layout: zoneLayout,
      });
    }
  }
  const players = game.players.getAll();
  function zoneSlot(zone: TableZoneDefinition, hostId: string) {
    if (renderZone) return renderZone(zone, hostId, dealing);
    return game.zones.find(zone.id, hostId) ? (
      <TableZone zone={zone} hostId={hostId} renderCard={renderCard} />
    ) : null;
  }
  /** Counts a dropped card where it shows while the move is pending. */
  function zoneCount({ id }: TableZoneDefinition, hostId: string) {
    const zone = game.zones.find(id, hostId);
    const landing = overlay?.landing;
    if (!zone || !landing) return zone?.count;
    const moving = zone
      .getCards()
      .filter((card) => overlay.cardIds.includes(card.id)).length;
    const here = landing.zoneId === id && landing.hostId === hostId;
    return zone.count - moving + (here ? overlay.cardIds.length : 0);
  }
  const dragging = Boolean(game.drag.active);
  return (
    <TableActionsContext.Provider value={tableActions}>
      <FreePlayComponentsProvider>
        <DealShuffleCue value={shuffle}>
          <main
            className={`db-table-game db-table ${className}`}
            data-phase={game.phase.current ?? undefined}
            data-dealing={dealing || undefined}
            data-dragging={dragging || undefined}
            data-table-tone={tableActions.tone}
            style={tableActions.style}
          >
            <Surface
              zones={[...definitions.values()]}
              players={players}
              viewerId={game.me.id}
              activePlayerIds={game.turn.activePlayerIds}
              renderZone={zoneSlot}
              zoneCount={zoneCount}
              dragging={dragging}
              tableColor={tableColor}
              tableSurface={tableSurface}
              renderPlayer={(player) => {
                const full = game.players.get(player.id);
                return renderPlayer ? (
                  renderPlayer(full)
                ) : (
                  <SeatSummary player={full} />
                );
              }}
              utility={<Controls bindings={bindings} />}
              tray={tray}
              playerTray={playerTray}
              controls={
                <>
                  {actions}
                  {turn}
                </>
              }
              attached={projected.flatMap(({ id, hostId }) => {
                const zone = definitions.get(id);
                if (zone?.scope !== "attached" || parseCardSlotHostId(hostId))
                  return [];
                return [
                  <div key={JSON.stringify([id, hostId])}>
                    {zoneSlot(zone, hostId)}
                  </div>,
                ];
              })}
            />
            {footer}
            <p className="sr-only" role="status" aria-atomic="true">
              {status}
            </p>
            <PendingAction />
          </main>
        </DealShuffleCue>
      </FreePlayComponentsProvider>
    </TableActionsContext.Provider>
  );
}
