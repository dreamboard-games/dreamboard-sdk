import { GlobalRegistrator } from "@happy-dom/global-registrator";
import { createTestSource } from "@dreamboard-games/sdk/testing";
import type { SubmitResult } from "@dreamboard-games/sdk";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterAll, afterEach, beforeAll, expect, test } from "vitest";
import { createTable, usePresentation, type ActionHandoff } from "./index";
import { useControlPreview } from "./components/action-preview";

beforeAll(() => {
  GlobalRegistrator.register();
  Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
});
afterAll(() => GlobalRegistrator.unregister());

function source() {
  return createTestSource({
    me: "alice",
    version: 1,
    players: [
      { playerId: "alice", displayName: "Alice" },
      { playerId: "bob", displayName: "Bob" },
    ],
    frame: {
      players: ["alice", "bob"],
      events: [],
      view: {},
      zones: {},
      flow: {
        currentPhase: "play",
        activePlayers: ["alice"],
        simultaneousPhase: null,
      },
      availableInteractions: [
        {
          kind: "action",
          phaseName: "play",
          interactionKey: "play.move",
          interactionId: "move",
          label: "Move",
          commit: { mode: "manual" },
          availability: { status: "available" },
          inputs: [
            {
              key: "token",
              kind: "form",
              domain: {
                type: "choice",
                choices: [{ label: "One", value: "one" }],
              },
            },
          ],
        },
      ],
    },
  });
}

const { GameProvider, useGame, useActionPreview } = createTable<
  unknown,
  string
>();
const roots: ReturnType<typeof createRoot>[] = [];
afterEach(() => {
  act(() => {
    for (const root of roots.splice(0)) root.unmount();
  });
});

function mount() {
  const root = createRoot(document.createElement("div"));
  roots.push(root);
  const initial = source();
  let board: ReturnType<typeof useActionPreview>;
  let controls: ReturnType<typeof useControlPreview>;
  let trigger: ReturnType<typeof useControlPreview>;
  let submit: (intent?: string, token?: string) => Promise<SubmitResult>;
  let press: () => void;
  const plans: { motion?: ActionHandoff; intent?: string }[] = [];
  function Trigger() {
    trigger = useControlPreview();
    const game = useGame();
    const preview = useActionPreview();
    const move = game.interactions.get("play.move");
    submit = (intent = "A", token = "one") =>
      preview.submit(move, { token }, intent);
    press = () =>
      trigger.track(move.id, "die", move.getSubmitHandler({ token: "one" }));
    return null;
  }
  function Board() {
    const game = useGame();
    board = useActionPreview();
    controls = useControlPreview();
    usePresentation(
      game.version,
      game.snapshot?.version,
      game.me?.id,
      (_a, _b, _events, motion) => {
        plans.push({ motion, intent: board.handoff?.intent });
        return [];
      },
    );
    return null;
  }
  function show(button = true, next = initial) {
    act(() =>
      root.render(
        <GameProvider source={next}>
          <Board />
          {button && <Trigger />}
        </GameProvider>,
      ),
    );
  }
  show();
  const emit = (
    version: number,
    causedBy?: string,
    ack?: string,
    me = "alice",
  ) =>
    initial.emit(
      { ...initial.store.get().snapshot!, me, version, causedBy },
      ack,
    );
  return {
    initial,
    show,
    emit,
    plans,
    get id() {
      return initial.store.get().request!.clientActionId;
    },
    get board() {
      return board;
    },
    get controls() {
      return controls;
    },
    get trigger() {
      return trigger;
    },
    get submit() {
      return submit;
    },
    get press() {
      return press;
    },
  };
}

test.each([true, false])(
  "a typed preview outlives its trigger and hands off once (bundled=%s)",
  async (bundled) => {
    const a = mount();
    const b = mount();
    let result!: Promise<SubmitResult>;
    act(() => {
      result = a.submit();
    });
    expect(a.board.active).toBe("A");
    expect(b.board.active).toBeNull();
    expect(a.controls.owned).toBe(true);
    expect(a.initial.submissions[0].params).toEqual({ token: "one" });
    a.show(false);
    expect(a.board.active).toBe("A");
    a.board.markDisplayed(2, 45);
    const id = a.id;
    await act(async () => a.emit(2, id, bundled ? id : undefined));
    expect(a.board.active).toBeNull();
    expect(a.plans).toEqual([
      {
        motion: {
          clientActionId: id,
          interactionId: "move",
          step: 2,
          remainingMs: 45,
        },
        intent: "A",
      },
    ]);
    if (!bundled) {
      expect(a.id).toBe(id);
      await act(async () => a.emit(2, id, id));
    }
    expect(await result).toEqual({ accepted: true });
    expect(a.plans).toHaveLength(1);
  },
);

test("invalid, busy and rejected submissions cannot steal or mark the next action", async () => {
  const a = mount();
  await act(async () => {
    expect((await a.submit("bad", "invalid")).accepted).toBe(false);
  });
  expect(a.board.active).toBeNull();
  act(() => {
    void a.submit();
  });
  const oldMark = a.board.markDisplayed;
  await act(async () => {
    expect((await a.submit("duplicate")).accepted).toBe(false);
  });
  expect(a.board.active).toBe("A");
  expect(a.initial.submissions).toHaveLength(1);
  await act(async () =>
    a.initial.submissions[0].resolve({
      accepted: false,
      errorCode: "REJECTED",
    }),
  );
  expect(a.board.active).toBeNull();
  act(() => {
    void a.submit("B");
  });
  oldMark(9);
  expect(a.board.active).toBe("B");
  await act(async () => a.emit(2, a.id, a.id));
  expect(a.plans[0].motion).toBeUndefined();
});

test("a matching response before paint, unrelated advances, and version gaps never skip motion", async () => {
  const a = mount();
  act(() => {
    void a.submit();
    a.emit(2, a.id, a.id);
  });
  expect(a.board.active).toBeNull();
  await act(async () => {});
  act(() => {
    void a.submit();
  });
  a.board.markDisplayed(1);
  const id = a.id;
  act(() => a.emit(3, "other"));
  expect(a.board.active).toBeNull();
  expect(a.controls.pending).toBe(true);
  await act(async () => a.emit(4, id, id));
  expect(a.plans.map((p) => p.motion)).toEqual([
    undefined,
    undefined,
    undefined,
  ]);
  act(() => {
    void a.submit();
  });
  a.board.markDisplayed(2);
  await act(async () => a.emit(6, a.id, a.id));
  expect(a.plans).toHaveLength(3);
});

test("control ownership follows the mounted trigger without creating a second intent", async () => {
  const a = mount();
  act(() => a.press());
  const active = a.controls.active!;
  expect(active.origin).toBe("die");
  expect(a.board.active).toBeNull();
  expect(a.controls.owned).toBe(true);
  a.show();
  expect(a.controls.active).toBe(active);
  active.markDisplayed();
  a.show(false);
  expect(a.controls.owned).toBe(false);
  expect(a.controls.pending).toBe(true);
  await act(async () => a.initial.submissions[0].resolve({ accepted: true }));
  expect(a.controls.active).toBeNull();
  expect(a.controls.pending).toBe(false);
  expect(a.plans).toHaveLength(0);
});

test.each(["seat", "source"])(
  "a different %s discards motion and ignores late completion",
  async (change) => {
    const a = mount();
    let old!: Promise<SubmitResult>;
    act(() => {
      old = a.submit().catch(() => ({ accepted: false, errorCode: "CLOSED" }));
    });
    a.board.markDisplayed();
    if (change === "seat") act(() => a.emit(2, a.id, undefined, "bob"));
    else a.show(true, source());
    expect(a.board.active).toBeNull();
    expect(a.plans).toHaveLength(0);
    await act(async () => {
      await old;
    });
    expect(a.board.active).toBeNull();
  },
);

test("cancellations and unrelated submits cannot claim a control", async () => {
  const a = mount();
  act(() => {
    void a.trigger.track("move", "die", () => a.initial.cancel("move"));
  });
  expect(a.controls.pending).toBe(false);
  expect(a.controls.active).toBeNull();
  await act(async () => a.initial.submissions[0].resolve({ accepted: true }));
  act(() => {
    void a.trigger.track("other", "die", () =>
      a.initial.submit("move", { token: "one" }),
    );
  });
  expect(a.controls.pending).toBe(true);
  expect(a.controls.owned).toBe(false);
  expect(a.controls.active).toBeNull();
  await act(async () => a.initial.submissions[1].resolve({ accepted: true }));
});

test("a frame published inside submit has no preview and preserves the exact promise", async () => {
  const a = mount();
  await act(async () => {
    const result = Promise.resolve({ accepted: true } as const);
    const submit = () => {
      void a.initial.submit("move", { token: "one" });
      a.emit(2, a.id, a.id);
      return result;
    };
    expect(
      a.board.submit(
        { id: "move", submit, getSubmitHandler: () => submit },
        { token: "one" },
        "A",
      ),
    ).toBe(result);
  });
  expect(a.board.active).toBeNull();
  expect(a.plans.map((p) => p.motion)).toEqual([undefined]);
});
