import type game from "../../../examples/reference-games/hearts/app/game";
import { createTable, TileTableSurface } from "./index";
import type { TableZoneDefinition, TableZoneProps } from "./types";
type Hearts = typeof game;
declare const seat: import("@dreamboard-games/sdk").IdOf<Hearts, "playerId">;
const { GameTable, TableZone, Hand, Die, Dice } = createTable<Hearts>();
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
    {/* @ts-expect-error Unknown layout slot. */}
    <GameTable layout={{ cemetery: { display: "pile" } }} />
    {/* @ts-expect-error Hand host is a player. */}
    <Hand zoneId="hand" hostId="table" renderCard={() => null} />
    <Die value={4} sides={20} label="D20" interaction="playing.playCard" />
    {/* @ts-expect-error Unknown interaction key on bound Die. */}
    <Die value={4} label="Bad" interaction="playing.unknownRoll" />
    <Dice
      dice={[{ id: "d1", value: 6, label: "D6" }]}
      interaction="playing.playCard"
    />
  </>
);
const wide = createTable<unknown>();
export const wideGame = (
  <wide.GameTable
    layout={{ community: { display: "row", size: "wide", newRow: true } }}
  />
);

// Compile the complete bound prop contracts, including parameters required by direct submissions.
function checkZone(props: Partial<TableZoneProps<Hearts>>) {
  return props;
}
// @ts-expect-error The command is missing its card input.
checkZone({ shuffle: { interaction: "playing.playCard" } });
checkZone({
  // @ts-expect-error A different phase takes a multi-card parameter.
  shuffle: { interaction: "passing.submit", params: { cardId: "clubs-2" } },
});
// @ts-expect-error Unknown shuffle action.
checkZone({ shuffle: { interaction: "play.shuffle" } });
checkZone({
  // @ts-expect-error Undeclared card id.
  shuffle: { interaction: "playing.playCard", params: { cardId: "joker" } },
});
// @ts-expect-error A concrete game without position inputs cannot reorder.
checkZone({ reorder: { interaction: "playing.playCard" } });
// @ts-expect-error The incoming placement binding also needs a position input.
checkZone({ insert: { interaction: "playing.playCard" } });
checkZone({
  draw: {
    destinationZoneId: "hand",
    destinationHostId: seat,
    interaction: "playing.playCard",
    // @ts-expect-error Draw parameters come from the selected interaction.
    params: { amount: 5 },
  },
});

const previewTable = createTable<Hearts, { card: string }>();
export function PreviewProof() {
  const action = previewTable.useGame().interactions.get("playing.playCard");
  const preview = previewTable.useActionPreview();
  const intent = { card: "clubs-2" };
  void preview.submit(action, { cardId: "clubs-2" }, intent);
  preview.getSubmitHandler(action, { cardId: "clubs-2" }, intent);
  // @ts-expect-error Command inputs must still match the bound interaction.
  void preview.submit(action, { cardId: "joker" }, intent);
  // @ts-expect-error Every consumer uses the same intent schema.
  preview.getSubmitHandler(action, { cardId: "clubs-2" }, { token: "one" });
  // @ts-expect-error Intent is bound at createTable, not chosen by each reader.
  previewTable.useActionPreview<{ token: string }>();
  return preview.active?.card;
}
