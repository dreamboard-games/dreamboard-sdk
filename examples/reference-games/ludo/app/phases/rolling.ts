import { SEAT_NAMES, asSeatIndex } from "../board-topology";
import { ludo } from "../game-model";
import { activePlayerIdOf, computeLegalMoves } from "../rules";

const rolling = ludo.phase("rolling");

const MAX_HISTORY = 60;

const roll = rolling.interaction({
  inputs: {},
  reduce({ state, tx, input }) {
    const value = tx.roll("ludo-die");
    const actorId = input.playerId;
    const seat = asSeatIndex(state.publicState.activePlayerIndex);
    const seatName = SEAT_NAMES[seat];
    const nextRollSeq = state.publicState.rollSeq + 1;
    const nextSixes = value === 6 ? state.publicState.consecutiveSixes + 1 : 0;

    // Third consecutive six forfeits the turn immediately with no move.
    if (nextSixes >= 3) {
      const nextMoveSeq = state.publicState.moveSeq + 1;
      const nextIndex = (state.publicState.activePlayerIndex + 1) % 4;
      const nextPlayerId = state.publicState.playerIds[nextIndex];
      const history = [
        ...state.publicState.history,
        {
          seq: nextMoveSeq,
          turn: state.publicState.turnNumber,
          actorId,
          roll: value,
          kind: "tripleSix" as const,
          tokenLabel: null,
          fromSpace: null,
          toSpace: null,
          capturedOwnerId: null,
          bonusTurn: false,
          summary: `${seatName} rolled a third 6 and forfeited the turn.`,
        },
      ].slice(-MAX_HISTORY);

      tx.patchPublicState({
        rollSeq: nextRollSeq,
        moveSeq: nextMoveSeq,
        currentRoll: null,
        lastRollValue: value,
        consecutiveSixes: 0,
        activePlayerIndex: nextIndex,
        turnNumber: state.publicState.turnNumber + 1,
        lastMove: {
          seq: nextMoveSeq,
          kind: "tripleSix",
          actorId,
          tokenId: null,
          roll: value,
          fromSpace: null,
          toSpace: null,
          path: [],
          captured: null,
          capturedCount: 0,
          reachedHome: false,
          bonusTurn: false,
        },
        history,
      });
      tx.setActivePlayers([nextPlayerId]);
      return tx.transition("rolling");
    }

    const legalMoves = computeLegalMoves(state, actorId, value);
    if (legalMoves.length === 0) {
      const nextMoveSeq = state.publicState.moveSeq + 1;
      const nextIndex = (state.publicState.activePlayerIndex + 1) % 4;
      const nextPlayerId = state.publicState.playerIds[nextIndex];
      const history = [
        ...state.publicState.history,
        {
          seq: nextMoveSeq,
          turn: state.publicState.turnNumber,
          actorId,
          roll: value,
          kind: "noMove" as const,
          tokenLabel: null,
          fromSpace: null,
          toSpace: null,
          capturedOwnerId: null,
          bonusTurn: false,
          summary: `${seatName} rolled ${value} with no legal move.`,
        },
      ].slice(-MAX_HISTORY);

      tx.patchPublicState({
        rollSeq: nextRollSeq,
        moveSeq: nextMoveSeq,
        currentRoll: null,
        lastRollValue: value,
        consecutiveSixes: 0,
        activePlayerIndex: nextIndex,
        turnNumber: state.publicState.turnNumber + 1,
        lastMove: {
          seq: nextMoveSeq,
          kind: "noMove",
          actorId,
          tokenId: null,
          roll: value,
          fromSpace: null,
          toSpace: null,
          path: [],
          captured: null,
          capturedCount: 0,
          reachedHome: false,
          bonusTurn: false,
        },
        history,
      });
      tx.setActivePlayers([nextPlayerId]);
      return tx.transition("rolling");
    }

    tx.patchPublicState({
      rollSeq: nextRollSeq,
      currentRoll: value,
      lastRollValue: value,
      consecutiveSixes: nextSixes,
    });
    tx.setActivePlayers([actorId]);
    return tx.transition("moving");
  },
});

export default rolling.define({
  kind: "player",
  initialState: () => ({}),
  actor: ({ state }) => activePlayerIdOf(state),
  enter({ state, tx }) {
    tx.setActivePlayers([activePlayerIdOf(state)]);
  },
  interactions: { roll },
});
