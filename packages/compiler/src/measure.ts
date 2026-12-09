import type { CompilerWorkspaceContext } from "./workspace.js";
type PerformancePhase = {
  name: string;
  durationMs: number;
  cpuUserMs: number;
  cpuSystemMs: number;
  rssDeltaMb?: number;
  heapUsedDeltaMb: number;
  eventLoopUtilization: number;
  metadata?: Record<string, unknown>;
};

export type PerformanceMetricSample = PerformancePhase & {
  operation: string;
  context: Record<string, unknown>;
};

export type PerformanceMetricSink = (sample: PerformanceMetricSample) => void;

export interface PhaseTracker {
  measure<T>(
    name: string,
    operation: () => Promise<T>,
    metadata?: Record<string, unknown>,
  ): Promise<T>;
  measureSync<T>(
    name: string,
    operation: () => T,
    metadata?: Record<string, unknown>,
  ): T;
  logSummary(
    outcome: "success" | "error",
    metadata?: Record<string, unknown>,
  ): void;
}
export type TrackerFactory = (
  operation: string,
  context: Record<string, unknown>,
  workspace?: CompilerWorkspaceContext,
) => PhaseTracker;
const directPhases: PhaseTracker = {
  measure: (_name, run) => run(),
  measureSync: (_name, run) => run(),
  logSummary: () => {},
};
export const withoutMeasurements: TrackerFactory = () => directPhases;
