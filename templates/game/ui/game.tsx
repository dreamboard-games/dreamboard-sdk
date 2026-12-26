import type { ComponentProps } from "react";
import type { InteractionKey } from "@dreamboard-games/sdk";
import {
  ActionDock,
  Card,
  CardBack,
  OpponentStrip,
  Results,
  TableSheet,
  TableStage,
  createTable,
  type CardState,
} from "@dreamboard-games/table";
import type game from "../app/game";

export const { GameProvider, useGame, Hand, CardRow } =
  createTable<typeof game>();

export const coverage = {
  "play.playCard": ClashTable,
} satisfies Record<InteractionKey<typeof game>, typeof ClashTable>;

type HandCard = Parameters<ComponentProps<typeof Hand>["renderCard"]>[0];
type TableRowCard = Parameters<ComponentProps<typeof CardRow>["renderCard"]>[0];

function suitSymbol(suit: "sun" | "moon") {
  return suit === "sun" ? "☀" : "☾";
}

function suitName(suit: "sun" | "moon") {
  return suit === "sun" ? "Sun" : "Moon";
}

function ClashCardFace({
  suit,
  rank,
  state = "idle",
}: {
  suit: "sun" | "moon";
  rank: number;
  state?: CardState;
}) {
  const symbol = suitSymbol(suit);
  return (
    <Card state={state} data-suit={suit} className="clash-card">
      <span className="clash-card-corner" aria-hidden="true">
        <b>{rank}</b>
        <i>{symbol}</i>
      </span>
      <span className="clash-card-center" aria-hidden="true">
        <span className="clash-card-emblem">{symbol}</span>
        <span className="clash-card-rank">{rank}</span>
      </span>
      <span
        className="clash-card-corner clash-card-corner-bottom"
        aria-hidden="true"
      >
        <b>{rank}</b>
        <i>{symbol}</i>
      </span>
    </Card>
  );
}

const cardLabel = (card: HandCard) =>
  card.hidden
    ? "Face-down card"
    : `${suitName(card.view.properties.suit)} ${card.view.properties.rank}`;

function renderHandCard(card: HandCard, state: CardState) {
  return card.hidden ? (
    <CardBack />
  ) : (
    <ClashCardFace
      suit={card.view.properties.suit}
      rank={card.view.properties.rank}
      state={state}
    />
  );
}

function renderTableCard(card: TableRowCard) {
  return card.hidden ? (
    <CardBack />
  ) : (
    <ClashCardFace
      suit={card.view.properties.suit}
      rank={card.view.properties.rank}
    />
  );
}

export function ClashTable({
  onSeatChange,
}: {
  onSeatChange?: (id: string) => void;
}) {
  const table = useGame();
  const { view, me, phase, turn, players } = table;

  if (!view || !me) {
    return (
      <main className="clash-loading" aria-live="polite">
        Connecting to High Card Clash…
      </main>
    );
  }

  const playCard = table.interactions.find("play.playCard");
  const canPlay = Boolean(playCard?.getIsAvailable());
  const playerLabel = (playerId: typeof me.id | null) => {
    if (!playerId) return "the table";
    const player = players.find(playerId);
    if (!player) return playerId;
    return player.isMe ? "You" : player.name;
  };

  const seats = players.getAll().map((player) => {
    const score = view.scores[player.id] ?? 0;
    const cardsLeft = view.handCounts[player.id] ?? 0;
    return {
      id: player.id,
      label: player.isMe ? "You" : player.name,
      active: turn.activePlayerIds.includes(player.id),
      detail: `${score} ${score === 1 ? "pt" : "pts"} · ${cardsLeft} ${cardsLeft === 1 ? "card" : "cards"}`,
    };
  });

  const activeSeat = view.activePlayerId;
  const prompt = phase.is("gameOver")
    ? "Match complete — final standings on the table."
    : canPlay
      ? view.table.length === 0
        ? `Round ${view.round}: select a card to lead the clash.`
        : `Round ${view.round}: select a card to answer the clash.`
      : `Waiting for ${playerLabel(turn.currentPlayerId)} to play.`;

  const resultsTitle = (() => {
    if (!view.outcome) return undefined;
    const winners = view.outcome.standings.filter((s) => s.rank === 1);
    if (winners.length > 1) return "It’s a draw";
    const winner = winners[0];
    if (!winner) return undefined;
    return winner.playerId === me.id
      ? "You win"
      : `${playerLabel(winner.playerId)} wins`;
  })();
  const lastClashSummary = view.lastClash
    ? `Round ${view.lastClash.round}: ${playerLabel(view.lastClash.winnerId)} won (${view.lastClash.cards
        .map((entry) => entry.card.name)
        .join(" vs ")})`
    : null;

  return (
    <div className="clash-room">
      <TableStage
        top={
          <div className="clash-top">
            <header className="clash-hud">
              <h1>High Card Clash</h1>
              <span className="clash-round-pill">
                {phase.is("gameOver")
                  ? "Final"
                  : `Round ${view.round}/${view.totalRounds}`}
              </span>
              <TableSheet
                title="High Card Clash"
                surface="table"
                trigger={
                  <button type="button" className="clash-rules-button">
                    Rules
                  </button>
                }
              >
                <div className="clash-sheet-content">
                  <p>
                    12 cards across two suits: Sun (☀) and Moon (☾), ranks 1–6.
                    Each player starts with 3 cards for 3 rounds.
                  </p>
                  <p>
                    Higher rank wins the clash. On a rank tie, Sun beats Moon.
                    The round winner earns 1 point and leads the next round.
                  </p>
                  <h3>Scoreboard</h3>
                  <ul>
                    {players.getAll().map((player) => (
                      <li key={player.id}>
                        {player.isMe ? "You" : player.name}:{" "}
                        {view.scores[player.id] ?? 0} pts (
                        {view.handCounts[player.id] ?? 0} in hand)
                      </li>
                    ))}
                  </ul>
                  {lastClashSummary && <p>{lastClashSummary}</p>}
                </div>
              </TableSheet>
            </header>
            <OpponentStrip seats={seats} />
          </div>
        }
        hand={
          phase.is("play") ? (
            <Hand
              zoneId="hand"
              hostId={me.id}
              label="Your hand"
              className="clash-hand"
              options={{
                tuck: 0.04,
                focusScale: 1.12,
                angle: 2,
                spacing: 0.92,
              }}
              getCardLabel={cardLabel}
              renderCard={renderHandCard}
            />
          ) : null
        }
        footer={
          <ActionDock
            prompt={prompt}
            inspectLabel={null}
            cardPrompt={(id) => {
              const card = view.hand.find((entry) => entry.id === id);
              return card
                ? `Play ${card.name} into Round ${view.round}?`
                : prompt;
            }}
          >
            {onSeatChange && activeSeat && activeSeat !== me.id ? (
              <button
                type="button"
                className="clash-switch-seat"
                onClick={() => onSeatChange(activeSeat)}
              >
                Play as {activeSeat}
              </button>
            ) : (
              <button type="button" className="clash-dock-placeholder" disabled>
                {phase.is("gameOver")
                  ? "Match complete"
                  : canPlay
                    ? "Play card"
                    : "Waiting…"}
              </button>
            )}
          </ActionDock>
        }
      >
        <div className="clash-felt">
          {phase.is("gameOver") && view.outcome ? (
            <div className="clash-results-wrap">
              <Results
                title={resultsTitle}
                scoreLabel="Clashes won"
                standings={view.outcome.standings.map((standing) => ({
                  id: standing.playerId,
                  rank: standing.rank,
                  name: playerLabel(standing.playerId),
                  score: `${standing.score} · ${standing.result}`,
                }))}
              />
              {lastClashSummary && (
                <p className="clash-last-summary">{lastClashSummary}</p>
              )}
            </div>
          ) : (
            <section className="clash-arena" aria-label="Clash table">
              <div className="clash-table-stage">
                <div className="clash-deck-stack" aria-label="Deck">
                  <CardBack className="clash-deck-back" />
                  <span className="clash-deck-badge">{view.deckCount}</span>
                </div>
                <div className="clash-center-mat">
                  <div className="clash-row-frame">
                    <CardRow
                      zoneId="table"
                      hostId="table"
                      label="Current clash"
                      className="clash-table-row"
                      renderCard={renderTableCard}
                    />
                    {view.table.length === 0 && (
                      <div className="clash-empty-slot" aria-hidden="true">
                        <span>Lead</span>
                      </div>
                    )}
                    {view.table.length < 2 && (
                      <div className="clash-empty-slot" aria-hidden="true">
                        <span>Clash</span>
                      </div>
                    )}
                  </div>
                  <p className="clash-table-caption">
                    {view.table.length === 1
                      ? `${playerLabel(view.table[0].playerId)} played ${view.table[0].card.name}`
                      : (lastClashSummary ??
                        "Sun ☀ beats Moon ☾ on equal rank")}
                  </p>
                </div>
              </div>
            </section>
          )}
        </div>
      </TableStage>
    </div>
  );
}
