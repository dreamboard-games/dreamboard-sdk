import { Actions, useGame } from "./game";
import { HandRow } from "./components/hand-row";
import { TrickArea } from "./components/trick-area";
import type { PresentationBeat, ViewOf } from "@dreamboard-games/sdk";
import type hearts from "../app/game";
import {
  ActionDock,
  OpponentStrip,
  TableSheet,
  TableStage,
  PlayingCard,
  StageBanner,
  usePresentation,
  Results,
} from "@dreamboard-games/table";

type HeartsView = ViewOf<typeof hearts>;
function trickBeats(
  previous: HeartsView,
  next: HeartsView,
  playerName: (id: HeartsView["playerId"]) => string,
): PresentationBeat<HeartsView>[] {
  const result = next.trickHistory.at(-1);
  if (!result || next.tricksCompleted !== previous.tricksCompleted + 1)
    return [];
  const view = {
    ...next,
    currentTrick: next.lastTrickCards,
    currentTrickPlays: result.plays,
  };
  return [
    { id: "land", durationMs: 240, view },
    {
      id: "winner",
      durationMs: 760,
      view,
      banner: {
        title: `${playerName(result.winnerPlayerId)} wins trick ${result.number}`,
        tone: "win",
        seatId: result.winnerPlayerId,
      },
      cue: "moment.win",
      haptic: "success",
    },
  ];
}
export default function App() {
  const game = useGame();
  const { me, phase, turn, players } = game;
  const { view, beat, skip, announcement } = usePresentation(
    game.view,
    game.snapshot?.version,
    game.me?.id,
    (previous, next) =>
      trickBeats(previous, next, (id) => players.get(id).name),
  );
  if (!view || !me)
    return <main aria-live="polite">Connecting to Hearts…</main>;
  const playerName = (id: typeof me.id | null) =>
    id ? players.get(id).name : "the table";
  const recipient = players.next(me.id);
  const passing = game.interactions.find("passing.submit");
  const phaseLabel = phase.switch({
    setup: () => "Shuffling and dealing",
    passing: () => "Sealed pass left",
    playing: () => (view.isFirstTrick ? "Opening trick" : "Trick play"),
    scoreHand: () => "Scoring the hand",
    gameOver: () => "Hand complete",
  });
  const status = phase.is("passing")
    ? passing?.getIsAvailable()
      ? `Select three cards for ${recipient.name}.`
      : "Your three cards are sealed while the table finishes."
    : phase.is("playing")
      ? game.interactions.find("playing.playCard")?.getIsAvailable()
        ? "Choose one highlighted legal card."
        : `Waiting for ${playerName(turn.currentPlayerId)}.`
      : view.moonShooter
        ? `${playerName(view.moonShooter)} shot the moon.`
        : "The lowest penalty score wins this one-hand game.";
  const selected = game.zones.find("hand", me.id)?.getSelectedCardIds() ?? [];
  const seats = players.getAll().map((player) => ({
    id: player.id,
    label: player.isMe ? "You" : player.name,
    active: turn.activePlayerIds.includes(player.id),
    detail: (
      <>
        <span className="sr-only">
          {view.handCountByPlayer[player.id]} cards,{" "}
          {view.tricksWonByPlayer[player.id]} tricks won
        </span>
        <b aria-hidden="true">
          {view.handCountByPlayer[player.id]} 🂠 ·{" "}
          {view.tricksWonByPlayer[player.id]} won
        </b>
      </>
    ),
  }));
  return (
    <div className="hearts-room">
      <TableStage
        presentationKey={beat?.id}
        top={
          <>
            <header className="hearts-hud">
              <h1>
                <i aria-hidden="true">♥</i> Hearts
              </h1>
              <span>{view.tricksCompleted}/13 tricks</span>
              <TableSheet
                title="Scorecard"
                trigger={<button type="button">Scorecard</button>}
              >
                <p>{view.heartsBroken ? "Hearts broken" : "Hearts unbroken"}</p>
                <ul>
                  {players.getAll().map((player) => (
                    <li key={player.id}>
                      {player.name} ·{" "}
                      {view.completed
                        ? view.pointsByPlayer[player.id]
                        : (view.capturedHeartsByPlayer[player.id] ?? 0) +
                          (view.queenOfSpadesCapturedBy === player.id
                            ? 13
                            : 0)}{" "}
                      points
                    </li>
                  ))}
                </ul>
                <h3>Recent tricks</h3>
                {view.trickHistory.length ? (
                  <ol>
                    {view.trickHistory
                      .slice(-3)
                      .reverse()
                      .map((trick) => (
                        <li key={trick.number}>
                          Trick {trick.number} ·{" "}
                          {playerName(trick.winnerPlayerId)}
                        </li>
                      ))}
                  </ol>
                ) : (
                  <p>No completed tricks yet.</p>
                )}
              </TableSheet>
            </header>
            <OpponentStrip seats={seats} />
          </>
        }
        hand={(phase.is("passing") || phase.is("playing")) && <HandRow />}
        footer={
          <ActionDock prompt={announcement?.title ?? status}>
            {phase.is("playing") && (
              <button
                type="button"
                className="hearts-play-placeholder"
                disabled
              >
                Play card
              </button>
            )}
            {phase.is("passing") && passing?.getIsAvailable() && (
              <Actions
                interaction="passing.submit"
                className="hearts-pass-actions"
              />
            )}
          </ActionDock>
        }
      >
        <div className="hearts-felt">
          {beat || phase.is("playing") ? (
            <TrickArea
              trick={view.currentTrick}
              winner={beat?.banner?.seatId}
              result={
                beat && (
                  <StageBanner
                    title={beat.banner?.title ?? "Completing the trick"}
                    tone={beat.banner?.tone}
                    onSkip={skip}
                  />
                )
              }
            />
          ) : view.outcome ? (
            <Results
              scoreLabel="Penalty points"
              standings={view.outcome.standings.map((standing) => ({
                id: standing.playerId,
                rank: standing.rank,
                name: playerName(standing.playerId),
                score: `${standing.score} · ${standing.result}`,
              }))}
            />
          ) : (
            <section className="hearts-pass">
              <h2>{phaseLabel}</h2>
              <div className="hearts-slots">
                {[0, 1, 2].map((index) => {
                  const card = view.hand.find(
                    (card) => card.id === selected[index],
                  );
                  return card ? (
                    <PlayingCard
                      key={card.id}
                      rank={card.properties.rank}
                      suit={card.properties.suit}
                    />
                  ) : (
                    <div
                      key={index}
                      aria-hidden="true"
                      className="hearts-slot"
                    />
                  );
                })}
              </div>
              <p>
                {passing?.getIsAvailable()
                  ? `${selected.length}/3 selected for ${recipient.name}`
                  : "Pass sealed"}
              </p>
            </section>
          )}
        </div>
      </TableStage>
    </div>
  );
}
