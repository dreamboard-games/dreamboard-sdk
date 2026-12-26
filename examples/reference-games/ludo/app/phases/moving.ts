import { SEAT_NAMES, asSeatIndex } from "../board-topology";
import { ludo, type CapturedToken } from "../game-model";
import {
  activePlayerIdOf,
  computeLegalMoves,
  computeStandings,
  describeMoveLabel,
  findOpenYardSlots,
  isPlayerFinished,
} from "../rules";

const moving = ludo.phase("moving");

const MAX_HISTORY = 60;

const moveToken = moving.interaction({
  inputs: {
    tokenId: moving.inputs.form.choice({
      choices: ({ state, playerId }) => {
        const roll = state.publicState.currentRoll;
        if (roll === null) return [];
        return computeLegalMoves(state, playerId, roll).map((move) => ({
          value: move.tokenId,
          label: describeMoveLabel(move),
          description: move.entersBoard
            ? "Enters onto your start square."
            : move.reachesHome
              ? "Reaches the finish zone."
              : move.captures.length > 0
                ? `Captures ${move.captures.length} opponent token${move.captures.length > 1 ? "s" : ""}.`
                : `Moves ${roll} space${roll === 1 ? "" : "s"}.`,
        }));
      },
      defaultValue: ({ choices }) => choices[0]?.value,
    }),
  },
  reduce({ state, tx, input }) {
    const roll = state.publicState.currentRoll;
    if (roll === null) return tx.reject("NO_ACTIVE_ROLL");

    const actorId = input.playerId;
    const legalMoves = computeLegalMoves(state, actorId, roll);
    const chosen = legalMoves.find(
      (move) => move.tokenId === input.params.tokenId,
    );
    if (!chosen) return tx.reject("ILLEGAL_TOKEN_MOVE");

    tx.moveComponentToSpace({
      componentId: chosen.tokenId,
      boardId: "ludo",
      spaceId: chosen.toSpace,
    });

    // Resolve captures on non-safe outer-track spaces
    let primaryCaptured: CapturedToken | null = null;
    if (chosen.captures.length > 0) {
      const grouped = new Map<number, (typeof chosen.captures)[number][]>();
      for (const victim of chosen.captures) {
        const list = grouped.get(victim.seat) ?? [];
        list.push(victim);
        grouped.set(victim.seat, list);
      }
      for (const [victimSeat, victims] of grouped) {
        const openSlots = findOpenYardSlots(
          tx.state,
          asSeatIndex(victimSeat),
          victims.length,
        );
        for (let i = 0; i < victims.length; i += 1) {
          const victim = victims[i];
          const yardSlot = openSlots[i];
          tx.moveComponentToSpace({
            componentId: victim.id,
            boardId: "ludo",
            spaceId: yardSlot,
          });
          if (!primaryCaptured) {
            primaryCaptured = {
              tokenId: victim.id,
              ownerId: victim.ownerId,
              fromSpace: victim.spaceId,
              toSpace: yardSlot,
            };
          }
        }
      }
    }

    const seat = asSeatIndex(state.publicState.activePlayerIndex);
    const seatName = SEAT_NAMES[seat];
    const nextMoveSeq = state.publicState.moveSeq + 1;
    const won = isPlayerFinished(tx.state, actorId);
    const bonusTurn =
      !won && (roll === 6 || primaryCaptured !== null || chosen.reachesHome);

    const historyKind = chosen.reachesHome
      ? ("finish" as const)
      : primaryCaptured !== null
        ? ("capture" as const)
        : chosen.entersBoard
          ? ("enter" as const)
          : ("advance" as const);

    const victimSeatName = primaryCaptured
      ? SEAT_NAMES[
          asSeatIndex(
            state.publicState.playerIds.indexOf(primaryCaptured.ownerId),
          )
        ]
      : null;

    const summary = chosen.reachesHome
      ? `${seatName} brought Token ${chosen.tokenNumber} home!`
      : primaryCaptured !== null
        ? `${seatName} captured ${victimSeatName} with Token ${chosen.tokenNumber}!`
        : chosen.entersBoard
          ? `${seatName} brought Token ${chosen.tokenNumber} onto the board.`
          : `${seatName} moved Token ${chosen.tokenNumber} ${roll} space${roll === 1 ? "" : "s"}.`;

    const lastMove = {
      seq: nextMoveSeq,
      kind: "move" as const,
      actorId,
      tokenId: chosen.tokenId,
      roll,
      fromSpace: chosen.fromSpace,
      toSpace: chosen.toSpace,
      path: [...chosen.path],
      captured: primaryCaptured,
      capturedCount: chosen.captures.length,
      reachedHome: chosen.reachesHome,
      bonusTurn,
    };

    const history = [
      ...state.publicState.history,
      {
        seq: nextMoveSeq,
        turn: state.publicState.turnNumber,
        actorId,
        roll,
        kind: historyKind,
        tokenLabel: `Token ${chosen.tokenNumber}`,
        fromSpace: chosen.fromSpace,
        toSpace: chosen.toSpace,
        capturedOwnerId: primaryCaptured?.ownerId ?? null,
        bonusTurn,
        summary,
      },
    ].slice(-MAX_HISTORY);

    if (won) {
      const outcome = computeStandings(tx.state, actorId);
      tx.patchPublicState({
        moveSeq: nextMoveSeq,
        currentRoll: null,
        consecutiveSixes: 0,
        lastMove,
        history,
        outcome,
      });
      tx.setActivePlayers([]);
      return tx.endGame(outcome, { transition: "gameOver" });
    }

    const nextActiveIndex = bonusTurn
      ? state.publicState.activePlayerIndex
      : (state.publicState.activePlayerIndex + 1) % 4;
    const nextPlayerId = state.publicState.playerIds[nextActiveIndex];
    const nextConsecutiveSixes =
      bonusTurn && roll === 6 ? state.publicState.consecutiveSixes : 0;

    tx.patchPublicState({
      moveSeq: nextMoveSeq,
      currentRoll: null,
      consecutiveSixes: nextConsecutiveSixes,
      activePlayerIndex: nextActiveIndex,
      turnNumber: bonusTurn
        ? state.publicState.turnNumber
        : state.publicState.turnNumber + 1,
      lastMove,
      history,
    });
    tx.setActivePlayers([nextPlayerId]);
    return tx.transition("rolling");
  },
});

export default moving.define({
  kind: "player",
  initialState: () => ({}),
  actor: ({ state }) => activePlayerIdOf(state),
  enter({ state, tx }) {
    tx.setActivePlayers([activePlayerIdOf(state)]);
  },
  interactions: { moveToken },
});
