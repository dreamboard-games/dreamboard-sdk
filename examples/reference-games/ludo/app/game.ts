import { ludo } from "./game-model";
import gameOver from "./phases/gameOver";
import moving from "./phases/moving";
import rolling from "./phases/rolling";
import setup from "./phases/setup";
import { view } from "./player-view";

export default ludo.assemble({
  initial: {
    public: ({ playerIds }) => ({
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
    }),
    private: () => ({}),
    hidden: () => ({}),
  },
  initialPhase: "setup",
  phases: { setup, rolling, moving, gameOver },
  view,
});
