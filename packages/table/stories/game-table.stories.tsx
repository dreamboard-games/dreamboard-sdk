import { useEffect, useState } from "react";
import type { Meta, StoryObj } from "@storybook/react-vite";
import { localSource, type LocalSource } from "@dreamboard-games/sdk/testing";
import { createTable, TileTableSurface } from "@dreamboard-games/table";
import hearts from "../../../examples/reference-games/hearts/app/game";

const { GameProvider, GameTable } = createTable<typeof hearts>();

function HeartsTable({ tiles = false }: { tiles?: boolean }) {
  const [source, setSource] = useState<LocalSource<typeof hearts>>();
  useEffect(() => {
    let mounted = true;
    void localSource(hearts, { players: 4, seed: 17 }).then((created) => {
      if (mounted) setSource(created);
      else created.dispose();
    });
    return () => {
      mounted = false;
    };
  }, []);
  if (!source) return <p>Dealing…</p>;
  return (
    <GameProvider source={source}>
      <GameTable
        surface={tiles ? TileTableSurface : undefined}
        layout={{
          "draw-pile": { display: "pile" },
          "current-trick": { display: "row" },
          hand: { display: "hand" },
        }}
      />
    </GameProvider>
  );
}
const meta = {
  title: "Table/GameTable",
  component: HeartsTable,
  parameters: { layout: "fullscreen" },
} satisfies Meta<typeof HeartsTable>;
export default meta;
type Story = StoryObj<typeof meta>;
export const Standard: Story = {};
export const PlayerTiles: Story = { args: { tiles: true } };
