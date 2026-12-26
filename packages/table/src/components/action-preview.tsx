import type {
  GameSource,
  NativeEvent,
  SubmitResult,
} from "@dreamboard-games/sdk";
import {
  createContext,
  useCallback,
  useContext,
  useId,
  useLayoutEffect,
  useState,
  type ReactNode,
} from "react";
import { useGame, useOptionalGame } from "../runtime";

type Identity = { clientActionId: string; interactionId: string };
type Step = { step: number; remainingMs: number };
/** Motion actually started for the action that produced this consecutive frame. */
export type ActionHandoff = Identity & Step;
type MarkDisplayed = (step?: number, remainingMs?: number) => void;

type Interaction<Params> = {
  id: string;
  submit(params: Params): Promise<SubmitResult>;
  getSubmitHandler(params: Params): (event?: NativeEvent) => void;
};

export interface ActionPreview<Intent> {
  readonly active: Intent | null;
  readonly handoff: (ActionHandoff & { intent: Intent }) | null;
  /** Call on the animation frame that displays a step. A highlight alone needs no handoff. */
  markDisplayed: MarkDisplayed;
  /** Submit the original typed command and return its unchanged promise. */
  submit<P>(
    interaction: Interaction<P>,
    params: NoInfer<P>,
    intent: Intent,
  ): Promise<SubmitResult>;
  /** Use the SDK's existing submit handler and error reporting. */
  getSubmitHandler<P>(
    interaction: Interaction<P>,
    params: NoInfer<P>,
    intent: Intent,
  ): (event?: NativeEvent) => void;
}

type Control = Identity & { origin: string; markDisplayed: MarkDisplayed };
type ControlPreview = {
  pending: boolean;
  owned: boolean;
  active: Control | null;
  handoff: (ActionHandoff & { origin: string }) | null;
  track<R>(interactionId: string, origin: string, run: () => R): R;
};
type Controls = Omit<ControlPreview, "track"> & {
  motion?: ActionHandoff;
  track<R>(
    interactionId: string,
    origin: string,
    run: () => R,
    owner: string,
  ): R;
  release(owner: string): void;
};
const ControlContext = createContext<Controls>({
  pending: false,
  owned: false,
  active: null,
  handoff: null,
  track: (_, __, run) => run(),
  release() {},
});

export function useControlPreview(): ControlPreview {
  const { track, release, ...state } = useContext(ControlContext);
  const owner = useId();
  useLayoutEffect(() => () => release(owner), [owner, release]);
  return {
    ...state,
    track: (id, origin, run) => track(id, origin, run, owner),
  };
}

export function usePresentationHandoff() {
  return useContext(ControlContext).motion;
}

type Binding<Intent> =
  | { kind: "custom"; intent: Intent }
  | { kind: "control"; origin: string; owner: string | null };

type Slot<Intent> = Identity & {
  source: GameSource;
  version: number;
  seat: string;
  binding: Binding<Intent>;
  control: Control | null;
  markDisplayed: MarkDisplayed;
  displayed(): Step | undefined;
};

const idle = () => {};

/** Bind custom intent once per table. Multiple consumers share one provider-owned slot. */
export function createActionPreview<Intent>() {
  const Context = createContext<ActionPreview<Intent> | null>(null);

  function Provider({ children }: { children: ReactNode }) {
    // Mounted inside CardMotionProvider. Pointer and drag changes do not affect this slot.
    const game = useOptionalGame()!;
    const request = useGame((state) => state.request);
    const snapshot = useGame((state) => state.snapshot);
    const source = game.getOptions().source;
    const [slot, setSlot] = useState<Slot<Intent> | null>(null);

    function track<R>(
      interactionId: string,
      binding: Binding<Intent>,
      run: () => R,
    ): R {
      const before = game.request;
      const result = run();
      const after = game.request;
      if (
        snapshot &&
        source === game.getOptions().source &&
        snapshot === game.snapshot &&
        after &&
        after !== before &&
        after.clientActionId !== before?.clientActionId &&
        after.operation === "submit" &&
        after.interactionId === interactionId &&
        snapshot.causedBy !== after.clientActionId
      ) {
        const { clientActionId } = after;
        // Each marker closes over its own request. A stale animation callback
        // cannot mark a replacement request or trigger a render per frame.
        let displayed: Step | undefined;
        const markDisplayed = (step = 0, remainingMs = 0) => {
          displayed = { step, remainingMs };
        };
        setSlot({
          source,
          seat: snapshot.me,
          version: snapshot.version,
          clientActionId,
          interactionId,
          binding,
          markDisplayed,
          displayed: () => displayed,
          control:
            binding.kind === "control"
              ? {
                  clientActionId,
                  interactionId,
                  origin: binding.origin,
                  markDisplayed,
                }
              : null,
        });
      }
      return result;
    }

    const release = useCallback((owner: string) => {
      setSlot((current) =>
        current?.binding.kind === "control" && current.binding.owner === owner
          ? { ...current, binding: { ...current.binding, owner: null } }
          : current,
      );
    }, []);

    const pending =
      request?.operation === "submit" &&
      request.clientActionId !== snapshot?.causedBy;
    const sameSeat =
      slot && slot.source === source && slot.seat === snapshot?.me;
    const active =
      sameSeat &&
      pending &&
      slot.version === snapshot.version &&
      slot.clientActionId === request.clientActionId
        ? slot
        : null;
    const displayed = slot?.displayed();
    const motion =
      sameSeat &&
      displayed &&
      snapshot.version === slot.version + 1 &&
      snapshot.causedBy === slot.clientActionId
        ? {
            clientActionId: slot.clientActionId,
            interactionId: slot.interactionId,
            ...displayed,
          }
        : undefined;

    // Descendants plan beats during this render, including when the command
    // was acknowledged together with its frame. Retire evidence after commit.
    useLayoutEffect(() => {
      if (slot && !active)
        setSlot((current) => (current === slot ? null : current));
    }, [slot, active]);

    return (
      <ControlContext
        value={{
          pending,
          owned:
            active?.binding.kind === "custom" || active?.binding.owner != null,
          active: active?.control ?? null,
          handoff:
            motion && slot?.control
              ? { ...motion, origin: slot.control.origin }
              : null,
          motion,
          release,
          track: (id, origin, run, owner) =>
            track(id, { kind: "control", origin, owner }, run),
        }}
      >
        <Context
          value={{
            active:
              active?.binding.kind === "custom" ? active.binding.intent : null,
            handoff:
              motion && slot?.binding.kind === "custom"
                ? { ...motion, intent: slot.binding.intent }
                : null,
            markDisplayed:
              active?.binding.kind === "custom" ? active.markDisplayed : idle,
            submit: (interaction, params, intent) =>
              track(interaction.id, { kind: "custom", intent }, () =>
                interaction.submit(params),
              ),
            getSubmitHandler: (interaction, params, intent) => (event) =>
              track(interaction.id, { kind: "custom", intent }, () =>
                interaction.getSubmitHandler(params)(event),
              ),
          }}
        >
          {children}
        </Context>
      </ControlContext>
    );
  }

  function useActionPreview() {
    const preview = useContext(Context);
    if (!preview)
      throw new Error("useActionPreview requires its GameProvider.");
    return preview;
  }

  return { Provider, useActionPreview };
}
