import { useEffect, useState } from "react";
import type { Meta, StoryObj } from "@storybook/react-vite";
import type { CommandSource } from "@dreamboard-games/sdk";
import { localSource } from "@dreamboard-games/sdk/testing";
import {
  ActionDock,
  TableStage,
  OpponentStrip,
  Card,
} from "@dreamboard-games/table";
import { GameProvider, useGame, CardControl, Hand } from "./table";
import { handGame } from "./hand-game";
function Stage({ fanned }: { fanned?: boolean }) {
  const game = useGame();
  if (!game.me) return null;
  const hand = game.zones.get("hand", game.me.id);
  return (
    <TableStage
      top={
        <OpponentStrip
          seats={game.players
            .getAll()
            .map((p) => ({ id: p.id, label: p.name }))}
        />
      }
      footer={
        <ActionDock prompt="Choose a card">
          <button disabled>Play</button>
        </ActionDock>
      }
      hand={
        fanned ? (
          <Hand
            zoneId="hand"
            hostId={game.me.id}
            renderCard={(c, state) => <Card state={state}>{c.id}</Card>}
          />
        ) : (
          <div
            className="flex h-full overflow-x-auto"
            data-zone="hand"
            data-zone-host={game.me.id}
          >
            {hand.getCards().map((card) => (
              <CardControl
                key={card.id}
                cardId={card.id}
                drag={{}}
                renderCard={(c, state) => <Card state={state}>{c.id}</Card>}
              />
            ))}
          </div>
        )
      }
    >
      <section
        aria-label="Played cards"
        data-zone="table"
        data-zone-host="table"
      >
        {game.zones
          .get("table", "table")
          .getCards()
          .map((c) => (
            <Card key={c.id} data-card={c.id}>
              {c.id}
            </Card>
          ))}
      </section>
    </TableStage>
  );
}
function StageStory({ fanned }: { fanned?: boolean }) {
  const [source, setSource] = useState<CommandSource>();
  useEffect(() => {
    let disposed = false;
    void localSource(handGame, { players: 2, seed: 3 }).then((value) =>
      disposed ? value.dispose() : setSource(value),
    );
    return () => {
      disposed = true;
    };
  }, []);
  return source ? (
    <GameProvider source={source}>
      <Stage fanned={fanned} />
    </GameProvider>
  ) : (
    <p>Dealing…</p>
  );
}
export default {
  title: "Table/TableStage",
  component: StageStory,
  parameters: { layout: "fullscreen" },
} satisfies Meta<typeof StageStory>;
export const DirectPlay: StoryObj<typeof StageStory> = {};

export const Fanned: StoryObj<typeof StageStory> = { args: { fanned: true } };
