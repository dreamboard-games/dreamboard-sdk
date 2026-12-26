import { ludo } from "../game-model";

const gameOver = ludo.phase("gameOver");

export default gameOver.define({
  kind: "auto",
  initialState: () => ({}),
});
