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

type Suit = "sun" | "moon";
type HandCard = Parameters<ComponentProps<typeof Hand>["renderCard"]>[0];
type TableRowCard = Parameters<ComponentProps<typeof CardRow>["renderCard"]>[0];

function suitName(suit: Suit) {
  return suit === "sun" ? "Sun" : "Moon";
}

function SunEmblem({
  className,
  onDark = false,
}: {
  className?: string;
  onDark?: boolean;
}) {
  const primary = onDark ? "#f2b84b" : "#b84a18";
  const secondary = onDark ? "#f7d47c" : "#d97c24";
  const ringFill = onDark ? "#142b23" : "#f6eedb";
  const core = onDark ? "#fde6a2" : "#f3cf7a";
  return (
    <svg
      viewBox="0 0 48 48"
      className={className}
      aria-hidden="true"
      focusable="false"
    >
      {/* Eight primary compass rays */}
      <g fill={primary}>
        <polygon points="24,2 26.8,13.5 21.2,13.5" />
        <polygon points="24,46 26.8,34.5 21.2,34.5" />
        <polygon points="2,24 13.5,21.2 13.5,26.8" />
        <polygon points="46,24 34.5,21.2 34.5,26.8" />
        <polygon points="8.4,8.4 17.6,15 15,17.6" />
        <polygon points="39.6,39.6 30.4,33 33,30.4" />
        <polygon points="39.6,8.4 33,17.6 30.4,15" />
        <polygon points="8.4,39.6 15,30.4 17.6,33" />
      </g>
      {/* Eight delicate secondary amber rays */}
      <g fill={secondary}>
        <polygon points="15.4,4.2 19.6,13.8 16.5,14.9" />
        <polygon points="32.6,4.2 31.5,14.9 28.4,13.8" />
        <polygon points="43.8,15.4 34.2,19.6 33.1,16.5" />
        <polygon points="43.8,32.6 33.1,31.5 34.2,28.4" />
        <polygon points="32.6,43.8 28.4,34.2 31.5,33.1" />
        <polygon points="15.4,43.8 16.5,33.1 19.6,34.2" />
        <polygon points="4.2,32.6 13.8,28.4 14.9,31.5" />
        <polygon points="4.2,15.4 14.9,16.5 13.8,19.6" />
      </g>
      {/* Engraved medallion core */}
      <circle
        cx="24"
        cy="24"
        r="10.2"
        fill={ringFill}
        stroke={primary}
        strokeWidth="1.6"
      />
      <circle cx="24" cy="24" r="7.2" fill={secondary} />
      <circle cx="24" cy="24" r="3.4" fill={core} />
    </svg>
  );
}

function MoonEmblem({
  className,
  onDark = false,
}: {
  className?: string;
  onDark?: boolean;
}) {
  const primary = onDark ? "#9ec4ff" : "#1f3c78";
  const secondary = onDark ? "#cfe2ff" : "#3b64b0";
  return (
    <svg
      viewBox="0 0 48 48"
      className={className}
      aria-hidden="true"
      focusable="false"
    >
      {/* Sculpted crescent moon */}
      <path
        d="M29.4 7.8a16.4 16.4 0 1 0 10.8 27.6 13.6 13.6 0 0 1-17.2-17.2 13.5 13.5 0 0 1 6.4-10.4Z"
        fill={primary}
      />
      <path
        d="M25.6 11.4a13.2 13.2 0 1 0 10.6 22.8 11.9 11.9 0 0 1-14.2-14.4 11.8 11.8 0 0 1 3.6-8.4Z"
        fill={secondary}
        opacity="0.45"
      />
      {/* Two four-point twilight stars */}
      <path
        d="M34.5 12.2 35.8 16 39.6 17.3 35.8 18.6 34.5 22.4 33.2 18.6 29.4 17.3 33.2 16Z"
        fill={secondary}
      />
      <path
        d="M29.2 24.4 29.9 26.5 32 27.2 29.9 27.9 29.2 30 28.5 27.9 26.4 27.2 28.5 26.5Z"
        fill={primary}
      />
    </svg>
  );
}

function SuitEmblem({ suit, className }: { suit: Suit; className?: string }) {
  return suit === "sun" ? (
    <SunEmblem className={className} />
  ) : (
    <MoonEmblem className={className} />
  );
}

function ClashCardFace({
  suit,
  rank,
  state = "idle",
}: {
  suit: Suit;
  rank: number;
  state?: CardState;
}) {
  return (
    <Card state={state} data-suit={suit} className="clash-card">
      <span className="clash-card-corner" aria-hidden="true">
        <b>{rank}</b>
        <SuitEmblem suit={suit} className="clash-card-pip" />
      </span>
      <span className="clash-card-center" aria-hidden="true">
        <SuitEmblem suit={suit} className="clash-card-emblem" />
        <span className="clash-card-rank">{rank}</span>
      </span>
      <span
        className="clash-card-corner clash-card-corner-bottom"
        aria-hidden="true"
      >
        <b>{rank}</b>
        <SuitEmblem suit={suit} className="clash-card-pip" />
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
    <CardBack className="clash-deck-back" />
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
    <CardBack className="clash-deck-back" />
  ) : (
    <ClashCardFace
      suit={card.view.properties.suit}
      rank={card.view.properties.rank}
    />
  );
}

export function ClashTable({
  onSeatChange,
  botsEnabled,
  onToggleBots,
  onReset,
}: {
  onSeatChange?: (id: string) => void;
  botsEnabled?: boolean;
  onToggleBots?: () => void;
  onReset?: () => void;
}) {
  const table = useGame();
  const { view, me, phase, turn, players } = table;

  if (!view || !me) {
    return (
      <main className="clash-loading" aria-live="polite">
        Connecting to High Card Clash...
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
    ? "Match complete. Final standings on the table."
    : canPlay
      ? view.table.length === 0
        ? `Round ${view.round}: select a card to lead the clash.`
        : `Round ${view.round}: select a card to answer the clash.`
      : botsEnabled
        ? `${playerLabel(turn.currentPlayerId)} is choosing a card...`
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
              {onToggleBots && (
                <button
                  type="button"
                  className="clash-mode-button"
                  aria-pressed={Boolean(botsEnabled)}
                  onClick={onToggleBots}
                >
                  <span className="clash-mode-dot" aria-hidden="true" />
                  {botsEnabled ? "vs Bot" : "Hot-seat"}
                </button>
              )}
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
                    12 cards across two suits: Sun and Moon, ranks 1 to 6. Each
                    player starts with 3 cards for 3 rounds.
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
            {phase.is("gameOver") && onReset ? (
              <button
                type="button"
                className="clash-primary-action"
                onClick={onReset}
              >
                Play again
              </button>
            ) : onSeatChange && activeSeat && activeSeat !== me.id ? (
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
                    : botsEnabled
                      ? "Bot thinking..."
                      : "Waiting..."}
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
                    {view.table.length === 1 ? (
                      `${playerLabel(view.table[0].playerId)} played ${view.table[0].card.name}`
                    ) : lastClashSummary ? (
                      lastClashSummary
                    ) : (
                      <span className="clash-tie-hint">
                        Sun <SunEmblem className="clash-inline-suit" onDark />{" "}
                        beats Moon{" "}
                        <MoonEmblem className="clash-inline-suit" onDark /> on
                        equal rank
                      </span>
                    )}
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
