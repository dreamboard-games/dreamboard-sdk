import { type ReactNode, useEffect, useState } from "react";
import type { Meta, StoryObj } from "@storybook/react-vite";
import { defineTutorial, type CommandSource } from "@dreamboard-games/sdk";
import { localSource } from "@dreamboard-games/sdk/testing";
import {
  ActionDock,
  TutorialOverlay,
  TableStage,
  OpponentStrip,
  Card,
} from "@dreamboard-games/table";
import { GameProvider, useGame, CardControl, Hand } from "./table";
import { createHandGame, handGame } from "./hand-game";
function Stage({ fanned, overlay }: { fanned?: boolean; overlay?: ReactNode }) {
  const game = useGame();
  if (!game.me) return null;
  const hand = game.zones.get("hand", game.me.id);
  return (
    <TableStage
      overlay={overlay}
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
const committedGame = createHandGame(9, 1, false, true);
function StageStory({
  fanned,
  committed,
  tutorial,
  popup,
}: {
  fanned?: boolean;
  committed?: boolean;
  tutorial?: boolean;
  popup?: boolean;
}) {
  const [showCoach, setShowCoach] = useState(true);
  const [complete, setComplete] = useState(false);
  const [source, setSource] = useState<CommandSource>();
  useEffect(() => {
    let disposed = false;
    void localSource(committed ? committedGame : handGame, {
      players: 2,
      seed: 3,
    }).then((value) => (disposed ? value.dispose() : setSource(value)));
    return () => {
      disposed = true;
    };
  }, [committed]);
  return source ? (
    <GameProvider source={source}>
      <Stage
        fanned={fanned}
        overlay={
          tutorial &&
          showCoach && (
            <TutorialOverlay
              lesson={lesson}
              progress={{
                chapterIndex: 0,
                stepIndex: 0,
                complete,
                canGoBack: complete,
              }}
              typewriter={false}
              onNext={() => setComplete(true)}
              onPrev={() => setComplete(false)}
              onReplay={() => setComplete(false)}
              onExit={() => setShowCoach(false)}
            />
          )
        }
      />
      {popup && (
        <div
          role="dialog"
          aria-label="Game over"
          style={{
            position: "fixed",
            inset: 0,
            zIndex: 50,
            background: "rgb(0 0 0 / 60%)",
          }}
        />
      )}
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

export const CommittedChoice: StoryObj<typeof StageStory> = {
  args: { committed: true },
};

const lesson = defineTutorial({
  title: "Learn the table",
  chapters: [
    {
      id: "first-move",
      title: "First move",
      setup: { players: 2, learnerSeat: 1, seed: 3 },
      steps: [
        {
          kind: "explain",
          prompts: [
            {
              text: "Play a card from your hand.",
              banner: { title: "Round one", subtitle: "You lead", tone: "win" },
            },
          ],
        },
      ],
    },
  ],
});
export const TutorialBanner: StoryObj<typeof StageStory> = {
  args: { tutorial: true },
};
export const TutorialOverGamePopup: StoryObj<typeof StageStory> = {
  args: { tutorial: true, popup: true },
};
