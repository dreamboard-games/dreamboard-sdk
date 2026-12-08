import type { InteractionKey } from "@dreamboard-games/sdk";
import { ActionDock, TableStage, createTable } from "@dreamboard-games/table";
import type game from "../app/game";

export const coverage = { "play.increment": Counter } satisfies Record<
  InteractionKey<typeof game>,
  typeof Counter
>;
export const { GameProvider, useGame } = createTable<typeof game>();

export function Counter() {
  const view = useGame((game) => game.view);
  const increment = useGame((game) =>
    game.interactions
      .list()
      .find((interaction) => interaction.key === "play.increment"),
  );
  if (!view) return <p>Connecting…</p>;
  return (
    <TableStage
      top={<h1>Counter</h1>}
      footer={
        <ActionDock prompt="Add one to the counter">
          {increment && (
            <button {...increment.getSubmitProps()}>Add one</button>
          )}
        </ActionDock>
      }
    >
      <p>
        Count: <output>{view.count}</output>
      </p>
    </TableStage>
  );
}
