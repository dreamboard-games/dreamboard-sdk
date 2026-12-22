import type { ReducerBundleContract } from "../../shared/worker-contract";
import type { ReducerDiagnosticsSink } from "../diagnostics";
import type { InteractionDiagnosticsMode } from "./trusted/interaction-types";

import type { DefinedBots } from "./define-bots";
import type { DefinedDevScenarios } from "./define-dev-scenarios";

export type ReducerBundleOptions<Game = unknown> = {
  botStrategies?: DefinedBots<Game>;
  devScenarios?: DefinedDevScenarios<Game>;
  diagnostics?: ReducerDiagnosticsSink | InteractionDiagnosticsMode;
  descriptorDiagnostics?: InteractionDiagnosticsMode;
};
export type ReducerBundle = ReducerBundleContract;
