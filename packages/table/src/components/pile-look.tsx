import { Tooltip } from "@base-ui/react/tooltip";
import { Search } from "lucide-react";
import { useRef } from "react";
import type { FreePlayView } from "../free-play-state";
import { useGame } from "../runtime";
import { useTableMessages } from "../table-locale";
import { hostCollisionPadding } from "./host-insets";

/**
 * A magnifier sweeping over a deck while someone looks through it, with a label
 * naming them. It shows who and how many, which is all other seats are told.
 */
export function PileLook({
  zoneId,
  hostId,
}: {
  zoneId: string;
  hostId: string;
}) {
  const text = useTableMessages();
  const game = useGame();
  const anchor = useRef<HTMLSpanElement>(null);
  const looks = (game.view as Pick<FreePlayView, "looks"> | null)?.looks;
  const here = looks?.filter(
    (look) => look.zoneId === zoneId && look.hostId === hostId,
  );
  if (!here?.length) return null;
  const players = game.players.getAll();
  return (
    <>
      <span ref={anchor} className="db-pile-look" data-pile-look={zoneId}>
        <span className="db-pile-look-glass" aria-hidden="true">
          <Search strokeWidth={2.25} />
        </span>
      </span>
      {/* A small pile has no room for the name, and may sit at the table's edge. */}
      <Tooltip.Root open>
        <Tooltip.Portal>
          <Tooltip.Positioner
            anchor={anchor}
            side="bottom"
            sideOffset={-18}
            collisionPadding={hostCollisionPadding()}
            className="db-pile-look-positioner"
          >
            <Tooltip.Popup className="db-pile-look-label">
              {here.map((look) => {
                const name =
                  players.find((player) => player.id === look.playerId)?.name ??
                  look.playerId;
                return (
                  <span key={look.playerId}>
                    {look.kind === "search"
                      ? text.searchingDeck(name)
                      : text.lookingAtTop(name, look.count)}
                  </span>
                );
              })}
            </Tooltip.Popup>
          </Tooltip.Positioner>
        </Tooltip.Portal>
      </Tooltip.Root>
    </>
  );
}
