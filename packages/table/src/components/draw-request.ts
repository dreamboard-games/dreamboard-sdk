import type { SourceSnapshot, SourceState } from "@dreamboard-games/sdk";

/** A staged visual hint, bound to the next synchronous submission request. */
export interface DrawRequest {
  snapshot: SourceSnapshot | null;
  clientActionId?: string;
}

export function trackDrawRequest<T extends DrawRequest>(
  origin: T | null,
  state: Pick<SourceState, "snapshot" | "request" | "failure">,
): T | null {
  if (!origin || state.failure || state.snapshot?.me !== origin.snapshot?.me)
    return null;
  if (!origin.clientActionId) {
    return state.request && state.snapshot === origin.snapshot
      ? { ...origin, clientActionId: state.request.clientActionId }
      : origin;
  }
  // The SDK retains the request until a snapshot acknowledges it.
  // If that snapshot skipped our exact cause, the animation cannot consume it.
  return !state.request && state.snapshot?.causedBy !== origin.clientActionId
    ? null
    : origin;
}
