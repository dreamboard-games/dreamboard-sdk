import { asSeatIndex, yardSpaceId } from "../board-topology";
import { ludo } from "../game-model";
import { getPlayerPieceIds } from "../rules";

const setup = ludo.phase("setup");

export default setup.define({
  kind: "auto",
  initialState: () => ({}),
  enter({ state, tx, q }) {
    const playerIds = q.player.order();
    if (playerIds.length !== 4) {
      throw new Error(
        `Ludo requires exactly four players; received ${playerIds.length}.`,
      );
    }

    tx.patchPublicState({
      playerIds,
      activePlayerIndex: 0,
      turnNumber: 1,
      rollSeq: 0,
      moveSeq: 0,
      currentRoll: null,
      lastRollValue: null,
      consecutiveSixes: 0,
      lastMove: null,
      history: [],
      outcome: null,
    });

    for (let seat = 0; seat < playerIds.length; seat += 1) {
      const seatIndex = asSeatIndex(seat);
      const ownerId = playerIds[seat];
      const pieceIds = getPlayerPieceIds(state, ownerId);
      for (let slot = 0; slot < pieceIds.length; slot += 1) {
        tx.moveComponentToSpace({
          componentId: pieceIds[slot],
          boardId: "ludo",
          spaceId: yardSpaceId(seatIndex, slot),
        });
      }
    }

    tx.setActivePlayers([playerIds[0]]);
    return tx.transition("rolling");
  },
});
