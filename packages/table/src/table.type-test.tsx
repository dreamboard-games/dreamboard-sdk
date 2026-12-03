import type game from "../../../examples/reference-games/hearts/app/game";
import { createTable, TileTableSurface } from "./index";
import type { TableZoneDefinition, TableZoneProps } from "./types";
type Hearts = typeof game;
const { GameTable, TableZone, Hand } = createTable<Hearts>();
declare const zone: TableZoneDefinition<Hearts>;
declare const hostId: TableZoneProps<Hearts>["hostId"];
export const narrowGame = (
  <>
    <GameTable
      surface={TileTableSurface}
      layout={{ hand: { display: "hand" } }}
      renderCard={(card) => {
        if (!card.hidden) {
          const rank:
            | "A"
            | "K"
            | "Q"
            | "J"
            | "10"
            | "9"
            | "8"
            | "7"
            | "6"
            | "5"
            | "4"
            | "3"
            | "2" = card.view.properties.rank;
          // @ts-expect-error Studio removed this property.
          void card.view.properties.manaCost;
          return rank;
        }
      }}
    />
    <TableZone
      zone={zone}
      hostId={hostId}
      drop={{ interaction: "playing.playCard", input: "cardId" }}
    />
    <TableZone
      zone={zone}
      hostId={hostId}
      shuffle={{
        interaction: "playing.playCard",
        params: { cardId: "clubs-2" },
      }}
    />
    {/* @ts-expect-error A shuffle command needs the chosen interaction's inputs. */}
    <TableZone
      zone={zone}
      hostId={hostId}
      shuffle={{ interaction: "playing.playCard" }}
    />
    {/* @ts-expect-error The other phase's payload is an array keyed by cardIds. */}
    <TableZone
      zone={zone}
      hostId={hostId}
      shuffle={{ interaction: "passing.submit", params: { cardId: "clubs-2" } }}
    />
    {/* @ts-expect-error Unknown shuffle action. */}
    <TableZone
      zone={zone}
      hostId={hostId}
      shuffle={{ interaction: "play.shuffle" }}
    />
    {/* @ts-expect-error This card id was never declared. */}
    <TableZone
      zone={zone}
      hostId={hostId}
      shuffle={{ interaction: "playing.playCard", params: { cardId: "joker" } }}
    />
    {/* @ts-expect-error Draw also discriminates action parameters. */}
    <TableZone
      zone={zone}
      hostId={hostId}
      draw={{
        destinationZoneId: "hand",
        destinationHostId: "player-1",
        interaction: "playing.playCard",
        params: { amount: 5 },
      }}
    />
    {/* @ts-expect-error No position-input interactions in this game. */}
    <TableZone
      zone={zone}
      hostId={hostId}
      reorder={{ interaction: "playing.playCard" }}
    />
    {/* @ts-expect-error Unknown layout slot. */}
    <GameTable layout={{ cemetery: { display: "pile" } }} />
    {/* @ts-expect-error Hand host is a player. */}
    <Hand zoneId="hand" hostId="table" renderCard={() => null} />
  </>
);
const wide = createTable<unknown>();
export const wideGame = (
  <wide.GameTable
    layout={{ community: { display: "row", size: "wide", newRow: true } }}
  />
);
