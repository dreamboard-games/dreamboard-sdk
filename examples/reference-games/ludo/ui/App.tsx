import { useEffect, useMemo, useState, type ReactNode } from "react";
import { planPathBeats, type PresentationBeat } from "@dreamboard-games/sdk";
import {
  ActionDock,
  MoveHistory,
  Results,
  TableSheet,
  TableStage,
  useBoardCallouts,
  usePresentation,
  type MoveHistoryGroup,
} from "@dreamboard-games/table";
import {
  SEAT_VISUALS,
  formatSpaceShort,
  spaceCoords,
  type SeatIndex,
} from "./board-layout";
import { SeatEmblemIcon } from "./Emblems";
import { Die, useGame, type GameView } from "./game";
import { LudoBoard, type LudoCallout } from "./LudoBoard";
import {
  HOP_MS,
  useLudoPreview,
  type DisplayedPreview,
} from "./use-ludo-preview";

type LudoPhase = "setup" | "rolling" | "moving" | "gameOver";

function planLudoBeats(
  previous: GameView,
  next: GameView,
  handoff: DisplayedPreview | null,
): readonly PresentationBeat<GameView>[] {
  const move = next.lastMove;
  const preview = handoff?.intent;
  const rollCue = preview?.kind === "roll" ? undefined : "dice.roll";
  const hasNewMove = Boolean(move && move.seq !== previous.lastMove?.seq);

  if (hasNewMove && move) {
    const actorSeatIndex = Math.max(
      0,
      next.playerIds.indexOf(move.actorId),
    ) as SeatIndex;

    // Case 1: Pass roll (no legal move)
    if (move.kind === "noMove") {
      return [
        {
          id: `ludo-pass-${move.seq}`,
          durationMs: 900,
          blocking: true,
          cue: rollCue,
          phase: "rolling",
          subject: move.actorId,
          view: {
            ...next,
            activePlayerId: move.actorId,
            activePlayerIndex: actorSeatIndex,
            turnNumber: previous.turnNumber,
            currentRoll: move.roll,
            lastRollValue: move.roll,
            rollSeq: next.rollSeq,
            lastMove: move,
            legalMoves: [],
          },
        },
      ];
    }

    // Case 2: Triple-six forfeit
    if (move.kind === "tripleSix") {
      return [
        {
          id: `ludo-triple-six-${move.seq}`,
          durationMs: 1100,
          blocking: true,
          cue: rollCue,
          phase: "rolling",
          subject: move.actorId,
          view: {
            ...next,
            activePlayerId: move.actorId,
            activePlayerIndex: actorSeatIndex,
            turnNumber: previous.turnNumber,
            currentRoll: move.roll,
            lastRollValue: move.roll,
            rollSeq: next.rollSeq,
            lastMove: move,
            legalMoves: [],
          },
        },
      ];
    }

    // Case 4: Token move (hop-by-hop motion)
    if (move.kind === "move" && move.tokenId && move.path.length > 0) {
      const movingTokenId = move.tokenId;
      const settleMs = move.captured || move.reachedHome ? 380 : 180;

      const beats = planPathBeats<GameView, string>({
        path: move.path,
        idPrefix: `ludo-move-${move.seq}`,
        stepMs: HOP_MS,
        settleMs,
        cue: "piece.hop",
        haptic: "tick",
        subject: movingTokenId,
        viewAt(spaceId, index) {
          // Keep all victims, scores and history in place until the landing hop.
          const frame = index === move.path.length - 1 ? next : previous;
          return {
            ...frame,
            legalMoves: [],
            activePlayerId: move.actorId,
            activePlayerIndex: actorSeatIndex,
            turnNumber: previous.turnNumber,
            currentRoll: move.roll,
            tokens: frame.tokens.map((token) => {
              if (token.id === movingTokenId) {
                return {
                  ...token,
                  spaceId: spaceId as GameView["tokens"][number]["spaceId"],
                };
              }
              return token;
            }),
          };
        },
      });

      if (
        !handoff ||
        preview?.kind !== "move" ||
        move.actorId !== handoff.seat ||
        move.tokenId !== preview.tokenId ||
        move.fromSpace !== preview.fromSpace ||
        move.path.length !== preview.path.length ||
        !move.path.every((space, i) => space === preview.path[i])
      )
        return beats;

      // Keep the current coordinate target and let the existing hop finish.
      // The remaining beats retain their indices, landing effects and settlement.
      const remaining = beats.slice(handoff.step + 1);
      if (handoff.remainingMs > 0) {
        remaining.unshift({
          ...beats[handoff.step],
          durationMs: handoff.remainingMs,
          cue: undefined,
          haptic: undefined,
        });
      }
      return remaining;
    }
  }

  // Case 3: Roll that opened legal moves
  if (
    next.rollSeq !== previous.rollSeq &&
    next.currentRoll !== null &&
    next.legalMoves.length > 0
  ) {
    return [
      {
        id: `ludo-roll-${next.rollSeq}`,
        durationMs: 650,
        blocking: true,
        cue: rollCue,
        phase: "moving",
        subject: next.activePlayerId,
        view: next,
      },
    ];
  }

  return [];
}

function buildMoveHistoryGroups(
  view: GameView,
  playerName: (id: GameView["playerId"]) => string,
): MoveHistoryGroup[] {
  const recent = [...view.history].slice(-18).reverse();
  const groups: MoveHistoryGroup[] = [];

  for (const entry of recent) {
    const seatIdx = Math.max(
      0,
      view.playerIds.indexOf(entry.actorId),
    ) as SeatIndex;
    const visual = SEAT_VISUALS[seatIdx];
    const key = `turn-${entry.turn}-${entry.actorId}`;
    const tone =
      entry.kind === "finish"
        ? "good"
        : entry.kind === "capture" || entry.kind === "tripleSix"
          ? "bad"
          : entry.bonusTurn
            ? "accent"
            : "neutral";
    const route =
      entry.fromSpace && entry.toSpace
        ? `${formatSpaceShort(entry.fromSpace)} → ${formatSpaceShort(entry.toSpace)}`
        : undefined;
    const icon =
      entry.kind === "finish"
        ? "★"
        : entry.kind === "capture"
          ? "✕"
          : entry.kind === "tripleSix"
            ? "!"
            : (`⚀⚁⚂⚃⚄⚅`[entry.roll - 1] ?? String(entry.roll));

    const tokenShort = entry.tokenLabel
      ? entry.tokenLabel.replace(/^Token /, "T")
      : null;
    const victimSeatName = entry.capturedOwnerId
      ? SEAT_VISUALS[
          Math.max(
            0,
            view.playerIds.indexOf(entry.capturedOwnerId),
          ) as SeatIndex
        ].name
      : null;
    const title =
      entry.kind === "finish"
        ? `${tokenShort ?? "Token"} reached Home!`
        : entry.kind === "capture"
          ? `${tokenShort ?? "Token"} captured ${victimSeatName ?? "foe"}!`
          : entry.kind === "enter"
            ? `${tokenShort ?? "Token"} entered`
            : entry.kind === "advance"
              ? `${tokenShort ?? "Token"} moved +${entry.roll}`
              : entry.kind === "tripleSix"
                ? "3 sixes · turn lost"
                : `Rolled ${entry.roll} · pass`;

    const item = {
      id: `seq-${entry.seq}`,
      title,
      detail: entry.bonusTurn ? "Bonus roll" : undefined,
      route,
      icon,
      tone,
    } as const;

    const existing = groups.at(-1);
    if (existing && existing.key === key) {
      groups[groups.length - 1] = {
        ...existing,
        entries: [...existing.entries, item],
      };
    } else {
      groups.push({
        key,
        actor: `${visual.name} (${playerName(entry.actorId)})`,
        color: visual.color,
        badge: `T${entry.turn}`,
        entries: [item],
      });
    }
  }

  return groups;
}

function RulesContent() {
  return (
    <div className="db-prose ludo-rules-prose">
      <p>
        Race all four of your tokens clockwise around the 52-space track, up
        your colored home column, and into the center finish zone.
      </p>
      <h3>Turn Rules</h3>
      <ul>
        <li>
          <strong>Leaving the Yard:</strong> Roll a <strong>6</strong> to enter
          a token onto your colored start square.
        </li>
        <li>
          <strong>Safe Squares:</strong> The 4 colored start squares and 4 star
          squares protect all tokens on them from capture.
        </li>
        <li>
          <strong>Captures:</strong> Landing on an opponent&apos;s token on any
          non-safe square sends it back to its yard and awards a{" "}
          <strong>bonus roll</strong>.
        </li>
        <li>
          <strong>Bonus Rolls &amp; Triple Six:</strong> Rolling a 6, capturing
          an opponent, or bringing a token home grants another roll. Rolling
          three consecutive 6s forfeits your turn.
        </li>
        <li>
          <strong>Exact Finish:</strong> Tokens must roll the exact number
          required to enter the center finish triangle.
        </li>
      </ul>
      <h3>Color-Blind Emblems</h3>
      <ul className="ludo-emblem-legend">
        {([0, 1, 2, 3] as const).map((seat) => {
          const visual = SEAT_VISUALS[seat];
          return (
            <li key={seat}>
              <span
                className="ludo-legend-swatch"
                style={{ backgroundColor: visual.color }}
              >
                <SeatEmblemIcon seat={seat} size={14} color={visual.ink} />
              </span>
              <strong>{visual.name}</strong> ({visual.emblemName})
            </li>
          );
        })}
      </ul>
    </div>
  );
}

export function App({
  notice,
  onSeatChange,
  botsEnabled = false,
  onToggleBots,
  onBotStep,
  onNewGame,
}: {
  readonly notice?: ReactNode;
  readonly onSeatChange?: (id: string) => void;
  readonly botsEnabled?: boolean;
  readonly onToggleBots?: () => void;
  readonly onBotStep?: (expectedVersion?: number) => Promise<boolean>;
  readonly onNewGame?: () => void;
}) {
  const game = useGame();
  const preview = useLudoPreview();
  const [hoveredMoveId, setHoveredMoveId] = useState<string | null>(null);
  const {
    view,
    phase: presentedPhase,
    isMyTurn,
    busy,
    beat,
  } = usePresentation<GameView, LudoPhase>(
    game.view,
    game.snapshot?.version,
    game.me?.id,
    (previous, next) => planLudoBeats(previous, next, preview.handoff),
  );

  const snapshotVersion = game.snapshot?.version;
  const myId = game.me?.id;
  const activePlayerId = view?.activePlayerId;
  const activePhase: LudoPhase = presentedPhase ?? "rolling";

  // Automatically play non-human seats in local live play when bots are enabled.
  useEffect(() => {
    if (
      !botsEnabled ||
      !onBotStep ||
      busy ||
      snapshotVersion === undefined ||
      !myId ||
      !activePlayerId ||
      activePhase === "gameOver" ||
      activePhase === "setup" ||
      activePlayerId === myId
    ) {
      return;
    }
    // A committed frame schedules the next step. Never retry a failed turn in a loop.
    const timer = window.setTimeout(
      () => {
        void onBotStep(snapshotVersion).catch((error) =>
          console.error("Bot step failed:", error),
        );
      },
      activePhase === "moving" ? 550 : 450,
    );
    return () => window.clearTimeout(timer);
  }, [
    botsEnabled,
    onBotStep,
    busy,
    myId,
    activePlayerId,
    activePhase,
    snapshotVersion,
  ]);

  // Derive on-board callout from presented move so it stays synchronized with beats
  const latestCallout = useMemo<LudoCallout | null>(() => {
    const move = view?.lastMove;
    if (!move || !view) return null;
    if (move.kind === "noMove") {
      const seat = Math.max(
        0,
        view.playerIds.indexOf(move.actorId),
      ) as SeatIndex;
      const startTrack = `track-${seat * 13}`;
      const pos = spaceCoords(startTrack);
      return {
        key: `callout-${move.seq}`,
        text: `Rolled ${move.roll} · pass`,
        x: pos.x,
        y: pos.y,
        tone: "neutral",
      };
    }
    if (move.kind === "tripleSix") {
      const seat = Math.max(
        0,
        view.playerIds.indexOf(move.actorId),
      ) as SeatIndex;
      const startTrack = `track-${seat * 13}`;
      const pos = spaceCoords(startTrack);
      return {
        key: `callout-${move.seq}`,
        text: "3 sixes: turn lost!",
        x: pos.x,
        y: pos.y,
        tone: "bad",
      };
    }
    if (move.kind === "move" && move.toSpace) {
      const pos = spaceCoords(move.toSpace);
      if (move.reachedHome) {
        return {
          key: `callout-${move.seq}`,
          text: "Home!",
          x: pos.x,
          y: pos.y,
          tone: "good",
        };
      }
      if (move.captured) {
        return {
          key: `callout-${move.seq}`,
          text: "Captured!",
          x: pos.x,
          y: pos.y,
          tone: "bad",
        };
      }
      if (move.bonusTurn && move.roll === 6) {
        return {
          key: `callout-${move.seq}`,
          text: "Bonus roll!",
          x: pos.x,
          y: pos.y,
          tone: "accent",
        };
      }
    }
    return null;
  }, [view]);

  const callouts = useBoardCallouts(latestCallout, {
    ttlMs: 2200,
    maxItems: 2,
  });

  if (!view || !game.me) {
    return (
      <main className="ludo-loading" role="status">
        Setting up the Ludo board…
      </main>
    );
  }

  const phase = presentedPhase ?? "rolling";
  const me = game.me;
  const players = game.players.getAll();
  const playerName = (id: GameView["playerId"]) =>
    players.find((player) => player.id === id)?.name ?? id;

  const activeSeatIndex = Math.max(
    0,
    view.playerIds.indexOf(view.activePlayerId),
  ) as SeatIndex;
  const activeVisual = SEAT_VISUALS[activeSeatIndex];

  const rollInteraction = game.interactions.find("rolling.roll");
  const moveInteraction = game.interactions.find("moving.moveToken");

  const rolling = preview.intent?.kind === "roll";
  const moving = preview.intent?.kind === "move" ? preview.intent : null;
  const submitting = game.request !== null;
  const canAct = game.connection === "ready" && !busy && isMyTurn;
  const canRoll =
    canAct &&
    phase === "rolling" &&
    rollInteraction?.getStatus() === "open" &&
    rollInteraction.getIsAvailable();

  const canMove =
    canAct &&
    phase === "moving" &&
    moveInteraction?.getStatus() === "open" &&
    moveInteraction.getIsAvailable() &&
    view.legalMoves.length > 0;

  const handleMoveToken = (tokenId: GameView["tokens"][number]["id"]) => {
    if (!canMove || game.request) return;
    const move = view.legalMoves.find((choice) => choice.tokenId === tokenId);
    if (!move) return;
    setHoveredMoveId(null);
    moveInteraction.getSubmitHandler({ tokenId })();
    preview.observeSubmit(moveInteraction.id, {
      kind: "move",
      tokenId,
      tokenNumber: move.tokenNumber,
      fromSpace: move.fromSpace,
      path: move.path,
    });
  };

  const observeRoll = () => {
    if (canRoll) preview.observeSubmit(rollInteraction.id, { kind: "roll" });
  };

  const handleRoll = () => {
    if (!canRoll || game.request) return;
    rollInteraction.getSubmitHandler({})();
    observeRoll();
  };

  const historyGroups = buildMoveHistoryGroups(view, playerName);

  const isPassBeat = Boolean(beat?.id.startsWith("ludo-pass-"));
  const isTripleSixBeat = Boolean(beat?.id.startsWith("ludo-triple-six-"));
  const isRollBeat = Boolean(beat?.id.startsWith("ludo-roll-"));
  const isMoveBeat = Boolean(beat?.id.startsWith("ludo-move-"));
  const activeActorLabel =
    botsEnabled && view.activePlayerId !== me.id
      ? `${activeVisual.name} (Bot)`
      : activeVisual.name;

  const promptText =
    isPassBeat && view.lastMove?.kind === "noMove"
      ? view.lastMove.actorId === me.id
        ? `You rolled ${view.lastMove.roll}. No legal move.`
        : `${activeActorLabel} rolled ${view.lastMove.roll}. No legal move.`
      : isTripleSixBeat && view.lastMove?.kind === "tripleSix"
        ? view.lastMove.actorId === me.id
          ? "You rolled 3 sixes. Turn lost!"
          : `${activeActorLabel} rolled 3 sixes. Turn lost!`
        : isRollBeat && view.currentRoll !== null
          ? view.activePlayerId === me.id
            ? `You rolled ${view.currentRoll}.`
            : `${activeActorLabel} rolled ${view.currentRoll}.`
          : isMoveBeat
            ? view.activePlayerId === me.id
              ? "Moving token…"
              : `${activeActorLabel} moving token…`
            : phase === "gameOver"
              ? (view.outcome?.reason.message ?? "Game complete.")
              : canRoll
                ? view.consecutiveSixes > 0
                  ? `Bonus roll! Tap the die (${view.consecutiveSixes} six${view.consecutiveSixes > 1 ? "es" : ""} in a row).`
                  : "Your turn. Roll the die."
                : canMove
                  ? `Rolled ${view.currentRoll}. Pick a highlighted token.`
                  : phase === "moving"
                    ? `${activeActorLabel} rolled ${view.currentRoll} and is choosing a token…`
                    : botsEnabled && view.activePlayerId !== me.id
                      ? `${activeVisual.name} (Bot) is rolling…`
                      : `Waiting for ${activeVisual.name} to roll…`;

  const prompt =
    game.connection === "failed" ? (
      "Connection lost. Reopen the game to continue."
    ) : game.connection === "recovering" ? (
      "Reconnecting…"
    ) : preview.waiting ? (
      <span className="ludo-waiting">Waiting for confirmation…</span>
    ) : rolling ? (
      "Rolling…"
    ) : moving ? (
      `Moving token ${moving.tokenNumber}…`
    ) : submitting && !busy ? (
      "Waiting for confirmation…"
    ) : preview.reduced &&
      phase === "rolling" &&
      view.lastMove?.actorId === me.id &&
      view.lastMove.kind !== "move" ? (
      <span>
        {view.lastMove.kind === "noMove"
          ? `You rolled ${view.lastMove.roll}. No legal move.`
          : "You rolled 3 sixes. Turn lost!"}{" "}
        <span>{promptText}</span>
      </span>
    ) : (
      promptText
    );

  const stepCountdown =
    beat?.subject && typeof beat.remaining === "number"
      ? { tokenId: beat.subject, remaining: beat.remaining }
      : null;

  const modeToggleButton = onToggleBots ? (
    <button
      type="button"
      className="ludo-header-btn ludo-mode-btn"
      aria-pressed={botsEnabled}
      data-bots={botsEnabled ? "on" : "off"}
      onClick={onToggleBots}
    >
      <span className="ludo-mode-dot" aria-hidden="true" />
      <span>{botsEnabled ? "vs 3 Bots" : "Hot-seat"}</span>
    </button>
  ) : null;

  const rulesButton = (
    <TableSheet
      title="Ludo Rules"
      surface="table"
      trigger={
        <button type="button" className="ludo-header-btn">
          Rules
        </button>
      }
    >
      <RulesContent />
    </TableSheet>
  );

  const scoreboard = (
    <section className="ludo-scoreboard" aria-label="Players">
      {view.playerIds.map((id, index) => {
        const seat = index as SeatIndex;
        const visual = SEAT_VISUALS[seat];
        const isActive = id === view.activePlayerId && phase !== "gameOver";
        const isMe = id === me.id;
        const finished = view.finishedByPlayer[id] ?? 0;
        return (
          <div
            key={id}
            className="ludo-seat-card"
            data-seat={seat}
            data-active={isActive || undefined}
            data-me={isMe || undefined}
          >
            <span
              className="ludo-seat-emblem"
              style={{ backgroundColor: visual.color }}
            >
              <SeatEmblemIcon seat={seat} size={15} color={visual.ink} />
            </span>
            <div className="ludo-seat-meta">
              <span className="ludo-seat-name">
                {visual.name}
                {isMe ? " (You)" : ""}
              </span>
              <span className="ludo-seat-progress">
                <span className="sr-only">{finished} of 4 tokens home</span>
                <span aria-hidden="true" className="ludo-pips">
                  {[0, 1, 2, 3].map((pip) => (
                    <i
                      key={pip}
                      className="ludo-pip"
                      data-filled={pip < finished || undefined}
                      style={
                        pip < finished
                          ? { backgroundColor: visual.bright }
                          : undefined
                      }
                    />
                  ))}
                </span>
                <b aria-hidden="true">{finished}/4</b>
              </span>
            </div>
          </div>
        );
      })}
    </section>
  );

  const mobileTopBar = (
    <header className="ludo-mobile-bar">
      <div className="ludo-brand-compact">
        <span className="ludo-brand-mark" aria-hidden="true">
          ❖
        </span>
        <h1>Ludo</h1>
      </div>
      <div className="ludo-mobile-seats" aria-label="Seat scores">
        {view.playerIds.map((id, index) => {
          const seat = index as SeatIndex;
          const visual = SEAT_VISUALS[seat];
          const isActive = id === view.activePlayerId && phase !== "gameOver";
          const finished = view.finishedByPlayer[id] ?? 0;
          return (
            <span
              key={id}
              className="ludo-mobile-pill"
              data-active={isActive || undefined}
              style={{ borderColor: isActive ? visual.bright : undefined }}
            >
              <span
                className="ludo-mobile-pill-dot"
                style={{ backgroundColor: visual.color }}
              >
                <SeatEmblemIcon seat={seat} size={11} color={visual.ink} />
              </span>
              <span>{finished}/4</span>
            </span>
          );
        })}
      </div>
      <div className="ludo-mobile-actions">
        {modeToggleButton}
        {rulesButton}
      </div>
    </header>
  );

  const sideRail = (
    <div className="ludo-rail">
      <header className="ludo-rail-header">
        <div className="ludo-rail-title">
          <span className="ludo-brand-mark" aria-hidden="true">
            ❖
          </span>
          <div>
            <h1>Ludo</h1>
            <p className="ludo-turn-subtitle">
              Turn {view.turnNumber} ·{" "}
              {phase === "gameOver"
                ? "Match complete"
                : `${activeVisual.name}'s turn`}
            </p>
          </div>
        </div>
        <div className="ludo-rail-actions">
          {modeToggleButton}
          {rulesButton}
        </div>
      </header>
      {scoreboard}
      <MoveHistory
        title="Move log"
        groups={historyGroups}
        emptyMessage="Roll the die to begin the race."
        className="ludo-history"
      />
    </div>
  );

  const actionDock = (
    <ActionDock prompt={prompt} inspectLabel={null}>
      <div className="ludo-hearth-controls" aria-busy={submitting || undefined}>
        <div
          className="ludo-die-well"
          aria-busy={rolling || undefined}
          data-roll-seq={view.rollSeq}
          data-ready={canRoll || undefined}
        >
          <Die
            value={view.lastRollValue}
            label="Ludo die"
            sides={6}
            variant="tactile"
            size="md"
            rollKey={preview.rollKey}
            silent={!preview.reduced}
            interaction={rolling ? undefined : "rolling.roll"}
            onClickCapture={(event) => {
              if (game.request) event.stopPropagation();
            }}
            onRoll={rolling || canRoll ? observeRoll : undefined}
            {...(rolling && { "aria-label": "Ludo die: Rolling…" })}
            aria-busy={rolling || undefined}
            aria-disabled={rolling || undefined}
            renderFace={
              rolling
                ? () => (
                    <span className="ludo-tumble" aria-hidden="true">
                      ?
                    </span>
                  )
                : undefined
            }
            disabled={!canRoll && !rolling}
            active={canRoll || canMove}
          />
        </div>
        <div className="ludo-hearth-actions">
          {phase === "gameOver" ? (
            onNewGame ? (
              <button
                type="button"
                className="ludo-roll-btn"
                onClick={onNewGame}
              >
                New game
              </button>
            ) : (
              <span className="ludo-done-chip">Match complete</span>
            )
          ) : isPassBeat || isTripleSixBeat ? (
            <button type="button" className="ludo-roll-btn" disabled>
              Passing turn…
            </button>
          ) : isRollBeat ? (
            <button type="button" className="ludo-roll-btn" disabled>
              Rolled {view.currentRoll}…
            </button>
          ) : !botsEnabled &&
            onSeatChange &&
            !busy &&
            view.activePlayerId !== me.id ? (
            <button
              type="button"
              className="ludo-roll-btn"
              onClick={() => onSeatChange(view.activePlayerId)}
            >
              Play as {activeVisual.name}
            </button>
          ) : canMove || moving ? (
            <div
              className="ludo-token-choices"
              role="group"
              aria-label="Legal token moves"
            >
              {view.legalMoves.map((move) => {
                const badge = move.reachesHome
                  ? "Home"
                  : move.captureCount > 0
                    ? "Capture"
                    : move.entersBoard
                      ? "Start"
                      : `+${view.currentRoll}`;
                return (
                  <button
                    key={move.tokenId}
                    type="button"
                    className="ludo-move-btn"
                    aria-busy={moving?.tokenId === move.tokenId || undefined}
                    aria-disabled={!canMove || undefined}
                    data-token-choice={move.tokenId}
                    data-capture={move.captureCount > 0 || undefined}
                    data-finish={move.reachesHome || undefined}
                    onMouseEnter={() => setHoveredMoveId(move.tokenId)}
                    onMouseLeave={() => setHoveredMoveId(null)}
                    onFocus={() => setHoveredMoveId(move.tokenId)}
                    onBlur={() => setHoveredMoveId(null)}
                    onClick={() => handleMoveToken(move.tokenId)}
                  >
                    <span>T{move.tokenNumber}</span>
                    <small>{badge}</small>
                  </button>
                );
              })}
            </div>
          ) : (
            <button
              type="button"
              className="ludo-roll-btn"
              aria-busy={rolling || undefined}
              aria-disabled={rolling || undefined}
              disabled={!canRoll && !rolling}
              onClick={handleRoll}
            >
              {rolling
                ? "Rolling…"
                : canRoll
                  ? "Roll Die"
                  : phase === "moving"
                    ? `${activeVisual.name} moving…`
                    : botsEnabled && view.activePlayerId !== me.id
                      ? `${activeVisual.name} rolling…`
                      : `${activeVisual.name}'s turn`}
            </button>
          )}
        </div>
      </div>
    </ActionDock>
  );

  return (
    <div
      className="ludo-room"
      data-reference-game="ludo"
      data-phase={phase}
      data-preview={preview.intent?.kind}
    >
      {notice}
      <TableStage
        key={preview.perspectiveKey}
        layout="board"
        presentationKey={beat?.id}
        detailsLabel="Scores & Log"
        sheetSurface="table"
        top={mobileTopBar}
        sideRail={sideRail}
        footer={actionDock}
      >
        <div className="ludo-arena">
          <div className="ludo-portrait-scoreboard" aria-label="Players">
            {view.playerIds.map((id, index) => {
              const seat = index as SeatIndex;
              const visual = SEAT_VISUALS[seat];
              const isActive =
                id === view.activePlayerId && phase !== "gameOver";
              const isMe = id === me.id;
              const finished = view.finishedByPlayer[id] ?? 0;
              return (
                <div
                  key={id}
                  className="ludo-portrait-seat"
                  data-active={isActive || undefined}
                >
                  <span
                    className="ludo-portrait-emblem"
                    style={{ backgroundColor: visual.color }}
                  >
                    <SeatEmblemIcon seat={seat} size={13} color={visual.ink} />
                  </span>
                  <div className="ludo-portrait-seat-text">
                    <span>
                      {visual.name}
                      {isMe ? " · You" : ""}
                    </span>
                    <b>{finished}/4</b>
                  </div>
                </div>
              );
            })}
          </div>
          <LudoBoard
            view={view}
            canMove={canMove}
            pendingTokenId={moving?.tokenId}
            previewSpace={preview.space}
            highlightedTokenId={hoveredMoveId}
            onSelectToken={handleMoveToken}
            callouts={callouts}
            stepCountdown={stepCountdown}
          />
          {phase === "gameOver" && view.outcome && (
            <div className="ludo-results-overlay">
              <Results
                title={view.outcome.reason.message ?? "Ludo complete"}
                caption="Final standings"
                scoreLabel="Tokens home"
                standings={view.outcome.standings.map((row) => {
                  const seatIdx = Math.max(
                    0,
                    view.playerIds.indexOf(row.playerId),
                  ) as SeatIndex;
                  const visual = SEAT_VISUALS[seatIdx];
                  return {
                    id: row.playerId,
                    rank: row.rank,
                    name: `${visual.name} (${playerName(row.playerId)})`,
                    score: `${row.score}/4`,
                  };
                })}
              />
            </div>
          )}
        </div>
      </TableStage>
    </div>
  );
}

export default App;
