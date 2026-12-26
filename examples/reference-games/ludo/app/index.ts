import { createReducerBundle } from "@dreamboard-games/sdk/reducer";
import { botStrategies } from "./bot-strategies";
import game from "./game";

export default createReducerBundle(game, { botStrategies });
