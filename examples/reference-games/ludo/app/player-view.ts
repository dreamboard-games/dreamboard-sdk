import { ludo } from "./game-model";
import {
  activePlayerIdOf,
  computeLegalMoves,
  finishedCountByPlayer,
  getAllTokenSnapshots,
} from "./rules";

export const view = ludo.view(({ state, playerId }) => {
  const activePlayerId = activePlayerIdOf(state);
  const tokens = getAllTokenSnapshots(state);
  const legalMoves =
    state.publicState.currentRoll !== null
      ? computeLegalMoves(
          state,
          activePlayerId,
          state.publicState.currentRoll,
        ).map((move) => ({
          tokenId: move.tokenId,
          tokenNumber: move.tokenNumber,
          fromSpace: move.fromSpace,
          toSpace: move.toSpace,
          path: [...move.path],
          fromProgress: move.fromProgress,
          toProgress: move.toProgress,
          entersBoard: move.entersBoard,
          reachesHome: move.reachesHome,
          landsOnSafe: move.landsOnSafe,
          captureCount: move.captures.length,
        }))
      : [];

  return {
    playerId,
    playerIds: state.publicState.playerIds,
    activePlayerId,
    activePlayerIndex: state.publicState.activePlayerIndex,
    turnNumber: state.publicState.turnNumber,
    rollSeq: state.publicState.rollSeq,
    moveSeq: state.publicState.moveSeq,
    currentRoll: state.publicState.currentRoll,
    lastRollValue: state.publicState.lastRollValue,
    consecutiveSixes: state.publicState.consecutiveSixes,
    tokens,
    legalMoves,
    finishedByPlayer: finishedCountByPlayer(state),
    lastMove: state.publicState.lastMove,
    history: state.publicState.history,
    outcome: state.publicState.outcome,
  };
});
