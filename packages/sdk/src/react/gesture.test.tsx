import { GlobalRegistrator } from "@happy-dom/global-registrator";
import { afterAll, afterEach, beforeAll, expect, test, vi } from "vitest";
import { act, useState, type ReactNode } from "react";
import { createRoot, type Root } from "react-dom/client";
import { createGameHook } from "./create-game-hook.js";
import { dragFeature } from "../headless/features/drag.js";
import { GESTURE_THRESHOLDS } from "../headless/gesture.js";
import { useGestureSession, type GestureSession } from "./gesture.js";
import { createTestSource } from "../testing/sources/test-source.js";
import type { InteractionDescriptor } from "../headless/model.js";
import type { SourceSnapshot } from "../headless/sources/types.js";

beforeAll(() => {
  GlobalRegistrator.register();
  (globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = true;
});
afterAll(() => GlobalRegistrator.unregister());
const roots: Root[] = [];
afterEach(async () => {
  vi.useRealTimers();
  vi.restoreAllMocks();
  await act(async () => roots.splice(0).forEach((root) => root.unmount()));
  document.body.replaceChildren();
});

const discard: InteractionDescriptor = {
  interactionId: "discard",
  interactionKey: "play.discard",
  phaseName: "play",
  kind: "action",
  label: "Discard",
  availability: { status: "available" },
  commit: { mode: "autoWhenReady" },
  inputs: [
    {
      key: "card",
      kind: "card",
      domain: {
        type: "cardTarget",
        projection: "resolved",
        targetKind: "card",
        zoneIds: ["hand"],
        eligibleTargets: ["red", "blue"],
      },
    },
  ],
};
function snapshot(version = 1): SourceSnapshot {
  return {
    me: "alice",
    players: [{ playerId: "alice", displayName: "Alice" }],
    version,
    frame: {
      players: ["alice"],
      events: [],
      view: {},
      flow: {
        currentPhase: "play",
        activePlayers: ["alice"],
        simultaneousPhase: null,
      },
      availableInteractions: [discard],
      zones: {
        hand: {
          alice: {
            tiles: [],
            cardIds: ["red", "blue"],
            cardViewsById: {
              red: { id: "red", cardType: "ranked", properties: {} },
              blue: { id: "blue", cardType: "ranked", properties: {} },
            },
            cardBacksById: {},
            playableByCardId: { red: [discard], blue: [discard] },
          },
        },
      },
    },
  };
}

const {
  GameProvider,
  useGame,
  useCardGesture,
  useCardRow,
  useDropArea,
  useDragOverlay,
  useZonePresentation,
  useCardPresentation,
} = createGameHook()({
  features: (core, context) => ({
    drag: dragFeature(core, context, {
      // Test-owned selection order for the many-card fixture below.
      getSelection(cardId) {
        const many = core.cards
          .find(cardId)
          ?.getInteractions()
          .some((interaction) =>
            interaction.getInputs().some((input) => {
              const domain = input.getDomain();
              return (
                domain.type === "cardTarget" &&
                domain.selection?.mode === "many"
              );
            }),
          );
        return many ? ["blue", "red"] : undefined;
      },
    }),
  }),
  debug: false,
});
function Card({
  id,
  draggable,
}: {
  id: string;
  draggable: boolean | "visual";
}) {
  const card = useGame((game) => game.cards.find(id));
  const gesture = useCardGesture(id, {
    drag: draggable === "visual" ? "visual" : draggable ? {} : false,
  });
  return card ? (
    <button
      {...card.getProps()}
      {...gesture.props}
      data-active={gesture.isActive || undefined}
      data-testid={id}
    >
      {id}
    </button>
  ) : null;
}
/** Red rests left of x 20 and blue up to x 40, both above y 100. */
function Row({ children }: { children: ReactNode }) {
  const row = useCardRow(({ x, y }) =>
    y > 100 || x < 0 || x >= 40 ? null : x < 20 ? "red" : "blue",
  );
  return (
    <div {...row.props} data-testid="row">
      {children}
    </div>
  );
}
let areaRenders = 0;
function Discard() {
  areaRenders++;
  const area = useDropArea({ interaction: "play.discard" });
  return <div {...area.props} data-testid="discard" />;
}
function Overlay() {
  const overlay = useDragOverlay();
  return overlay ? (
    <div
      ref={overlay.ref}
      data-testid="overlay"
      data-card={overlay.cardId}
      data-settling={overlay.settling}
    />
  ) : null;
}
function Drafts() {
  return (
    <output data-testid="drafts">
      {JSON.stringify(useGame((g) => g.state.drafts))}
    </output>
  );
}

async function mount(draggable: boolean | "visual" = true, row = false) {
  const source = createTestSource(snapshot());
  const host = document.createElement("div");
  document.body.append(host);
  const root = createRoot(host);
  roots.push(root);
  await act(async () =>
    root.render(
      <GameProvider source={source}>
        {row ? (
          <Row>
            <Card id="red" draggable={draggable} />
            <Card id="blue" draggable={draggable} />
          </Row>
        ) : (
          <>
            <Card id="red" draggable={draggable} />
            <Card id="blue" draggable={draggable} />
          </>
        )}
        <Discard />
        <Overlay />
        <Drafts />
      </GameProvider>,
    ),
  );
  const get = (id: string) =>
    document.querySelector<HTMLElement>(`[data-testid="${id}"]`);
  return { source, get };
}

type PointerInit = {
  pointerType: "mouse" | "touch" | "pen";
  x: number;
  y: number;
};
const pointer = (type: string, { pointerType, x, y }: PointerInit) =>
  new PointerEvent(type, {
    bubbles: true,
    cancelable: true,
    pointerId: 1,
    pointerType,
    button: 0,
    clientX: x,
    clientY: y,
  });
async function down(element: Element, init: PointerInit) {
  await act(async () => {
    element.dispatchEvent(pointer("pointerdown", init));
  });
}
async function move(init: PointerInit) {
  await act(async () => {
    window.dispatchEvent(pointer("pointermove", init));
  });
}
async function up(init: PointerInit) {
  await act(async () => {
    window.dispatchEvent(pointer("pointerup", init));
  });
}
async function click(element: Element) {
  await act(async () => {
    // A pointer-made click; keyboard activation reports detail 0.
    element.dispatchEvent(
      new MouseEvent("click", { bubbles: true, cancelable: true, detail: 1 }),
    );
  });
}
/** Browser hit testing is not implemented by happy-dom. */
function hitTesting(hit: () => Element | null) {
  document.elementFromPoint = () => hit();
  document.elementsFromPoint = () => {
    const element = hit();
    return element ? [element] : [];
  };
}

test("a tap leaves selection to the card's own click", async () => {
  const { get } = await mount();
  const mouse = { pointerType: "mouse", x: 10, y: 10 } as const;
  await down(get("red")!, mouse);
  await up(mouse);
  await click(get("red")!);
  expect(get("drafts")!.textContent).toContain('"card":"red"');
});

test("a mouse drag keeps capture on the pressed control", async () => {
  const { get } = await mount();
  hitTesting(() => null);
  const card = get("red")!;
  await down(card, { pointerType: "mouse", x: 10, y: 50 });
  await move({ pointerType: "mouse", x: 10, y: 30 });
  expect(get("overlay")).not.toBeNull();
  expect(card.hasPointerCapture(1)).toBe(true);
  expect(document.body.hasPointerCapture(1)).toBe(false);
});

test.each(["mouse", "touch", "pen"] as const)(
  "a visual %s drag never admits targets or submits even over an eligible action",
  async (pointerType) => {
    const { get, source } = await mount("visual");
    const before = source.store.get().snapshot;
    hitTesting(() => get("discard"));
    const at = { pointerType, x: 10, y: 50 };
    await down(get("red")!, at);
    await move({ ...at, y: 20 });
    expect(get("overlay")?.dataset.card).toBe("red");
    expect(get("discard")!.getAttribute("data-drop-target")).not.toBe("true");
    expect(get("discard")!.hasAttribute("data-drop-over")).toBe(false);
    await up({ ...at, y: 20 });
    await click(get("red")!);
    expect(get("overlay")).toBeNull();
    expect(get("drafts")!.textContent).toBe("{}");
    expect(source.submissions).toEqual([]);
    expect(source.store.get().snapshot).toBe(before);
  },
);

test.each(["frame", "cancel", "Escape", "blur"] as const)(
  "a visual pickup without available actions returns on %s",
  async (ending) => {
    const { get, source } = await mount("visual");
    const initial = snapshot(2);
    const waiting: SourceSnapshot = {
      ...initial,
      frame: {
        ...initial.frame,
        flow: { ...initial.frame.flow, activePlayers: [] },
        availableInteractions: [],
        zones: {
          hand: {
            alice: { ...initial.frame.zones.hand.alice, playableByCardId: {} },
          },
        },
      },
    };
    await act(async () => source.emit(waiting));
    const at = { pointerType: "mouse", x: 10, y: 50 } as const;
    await down(get("red")!, at);
    await move({ ...at, y: 20 });
    expect(get("overlay")).not.toBeNull();
    await act(async () => {
      if (ending === "frame") source.emit(snapshot(3));
      else if (ending === "Escape")
        window.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape" }));
      else if (ending === "blur") window.dispatchEvent(new Event("blur"));
      else window.dispatchEvent(pointer("pointercancel", at));
    });
    expect(get("overlay")).toBeNull();
    await up(at);
    expect(source.submissions).toEqual([]);
  },
);

test.each(["up", "cancel", "Escape", "blur", "unmount"] as const)(
  "an accepted touch drag releases its persistent capture on %s",
  async (ending) => {
    const { get } = await mount();
    hitTesting(() => null);
    const at = { pointerType: "touch", x: 10, y: 50 } as const;
    await down(get("red")!, at);
    // Taps and native browsing keep their original event target.
    expect(document.body.hasPointerCapture(1)).toBe(false);
    await move({ ...at, y: 30 });
    expect(get("overlay")).not.toBeNull();
    expect(document.body.hasPointerCapture(1)).toBe(true);
    await act(async () => {
      if (ending === "unmount") roots.pop()!.unmount();
      else if (ending === "Escape")
        window.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape" }));
      else if (ending === "blur") window.dispatchEvent(new Event("blur"));
      else window.dispatchEvent(pointer(`pointer${ending}`, at));
    });
    expect(get("overlay")).toBeNull();
    expect(document.body.hasPointerCapture(1)).toBe(false);
  },
);

test("a finger sliding along a row raises the card resting under it and lifting there clicks that card", async () => {
  const { get } = await mount(true, true);
  expect(get("row")!.style.touchAction).toBe("none");
  const touch = (x: number) => ({ pointerType: "touch", x, y: 10 }) as const;
  await down(get("red")!, touch(10));
  // A tap, hold or vertical drag leaves the resting card alone; sliding raises.
  expect(get("red")!.dataset.active).toBeUndefined();
  await move(touch(19));
  expect(get("red")!.dataset.active).toBe("true");
  await move(touch(30));
  expect(get("red")!.dataset.active).toBeUndefined();
  expect(get("blue")!.dataset.active).toBe("true");
  await up(touch(30));
  // Compatibility mouse events on red must not dismiss a menu opened on blue.
  const mouseEvent = (type: string) =>
    new MouseEvent(type, { bubbles: true, cancelable: true, detail: 1 });
  for (const type of ["mousedown", "mouseup"]) {
    expect(get("red")!.dispatchEvent(mouseEvent(type))).toBe(false);
  }
  await click(get("red")!);
  expect(get("drafts")!.textContent).toContain('"card":"blue"');
  expect(get("drafts")!.textContent).not.toContain('"card":"red"');
  expect(get("blue")!.dataset.active).toBeUndefined();
  await down(get("red")!, { pointerType: "mouse", x: 10, y: 10 });
  expect(get("red")!.dispatchEvent(mouseEvent("mousedown"))).toBe(true);
  await up({ pointerType: "mouse", x: 10, y: 10 });
});

test("a finger tapping a card in a row chooses it even when the browser clicks another", async () => {
  const { get } = await mount(true, true);
  const touch = { pointerType: "touch", x: 10, y: 10 } as const;
  await down(get("red")!, touch);
  await up(touch);
  await click(get("blue")!);
  expect(get("drafts")!.textContent).toContain('"card":"red"');
  expect(get("drafts")!.textContent).not.toContain('"card":"blue"');
});

test("a finger that slides off the row chooses nothing", async () => {
  const { get } = await mount(true, true);
  const touch = (x: number) => ({ pointerType: "touch", x, y: 10 }) as const;
  await down(get("red")!, touch(10));
  await move(touch(80));
  expect(get("red")!.dataset.active).toBeUndefined();
  await up(touch(80));
  expect(get("drafts")!.textContent).toBe("{}");
});

test("a finger moving straight up from a card in a row drags that card", async () => {
  const { get } = await mount(true, true);
  hitTesting(() => null);
  await down(get("red")!, { pointerType: "touch", x: 10, y: 50 });
  await move({ pointerType: "touch", x: 10, y: 30 });
  expect(get("overlay")!.dataset.card).toBe("red");
  await act(async () =>
    window.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape" })),
  );
});

test("a pull drags with the routes of the mounted control under the finger", async () => {
  const source = createTestSource(snapshot());
  const host = document.createElement("div");
  document.body.append(host);
  const root = createRoot(host);
  roots.push(root);
  // A copy of blue that cannot drag renders after the row, then unmounts alone.
  let hideCopy = () => {};
  function Copy() {
    const [shown, setShown] = useState(true);
    hideCopy = () => setShown(false);
    return shown ? <Card id="blue" draggable={false} /> : null;
  }
  await act(async () =>
    root.render(
      <GameProvider source={source}>
        <Row>
          <Card id="red" draggable={false} />
          <Card id="blue" draggable />
        </Row>
        <Copy />
        <Overlay />
      </GameProvider>,
    ),
  );
  await act(async () => hideCopy());
  hitTesting(() => null);
  const overlay = () =>
    document.querySelector<HTMLElement>("[data-testid=overlay]");
  const red = document.querySelector('[data-card-gesture="red"]')!;
  await down(red, { pointerType: "touch", x: 10, y: 50 });
  await move({ pointerType: "touch", x: 30, y: 50 });
  await move({ pointerType: "touch", x: 31, y: 30 });
  expect(overlay()!.dataset.card).toBe("blue");
  await act(async () =>
    window.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape" })),
  );
});

test("a finger moving straight down from a card in a row drags that card", async () => {
  const { get } = await mount(true, true);
  hitTesting(() => null);
  await down(get("red")!, { pointerType: "touch", x: 10, y: 50 });
  await move({ pointerType: "touch", x: 10, y: 70 });
  expect(get("overlay")!.dataset.card).toBe("red");
  await act(async () =>
    window.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape" })),
  );
});

test("pulling up out of a row drags the card under the finger", async () => {
  const { get } = await mount(true, true);
  hitTesting(() => null);
  await down(get("red")!, { pointerType: "touch", x: 10, y: 50 });
  await move({ pointerType: "touch", x: 30, y: 50 });
  await move({ pointerType: "touch", x: 31, y: 30 });
  expect(get("overlay")!.dataset.card).toBe("blue");
  expect(get("blue")!.dataset.dragging).toBe("true");
  await act(async () =>
    window.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape" })),
  );
  expect(get("overlay")).toBeNull();
});

test("a new frame ends a finger's slide without leaving a card raised", async () => {
  const { get, source } = await mount(true, true);
  await down(get("red")!, { pointerType: "touch", x: 0, y: 10 });
  await move({ pointerType: "touch", x: 10, y: 10 });
  expect(get("red")!.dataset.active).toBe("true");
  await act(async () => source.emit(snapshot(2)));
  expect(get("red")!.dataset.active).toBeUndefined();
});

test("holding a card inspects it and the following click does not select it", async () => {
  vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
  const { get } = await mount();
  const touch = { pointerType: "touch", x: 10, y: 10 } as const;
  await down(get("red")!, touch);
  await act(async () => vi.advanceTimersByTime(GESTURE_THRESHOLDS.holdMs));
  expect(get("red")!.dataset.inspecting).toBe("hold");
  await up(touch);
  expect(get("red")!.dataset.inspecting).toBeUndefined();
  await click(get("red")!);
  expect(get("drafts")!.textContent).toBe("{}");
});

test("a hold keeps inspecting while a long press moves focus to its card", async () => {
  vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
  const { get } = await mount();
  await act(async () => get("blue")!.focus());
  const touch = { pointerType: "touch", x: 10, y: 10 } as const;
  await down(get("red")!, touch);
  await act(async () => vi.advanceTimersByTime(GESTURE_THRESHOLDS.holdMs));
  // Chrome's long press focuses the held control, blurring the previous one.
  await act(async () => get("red")!.focus());
  expect(get("red")!.dataset.inspecting).toBe("hold");
  await up(touch);
  expect(get("red")!.dataset.inspecting).toBeUndefined();
});

test("a press ends before page listeners see its lift", async () => {
  vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
  let gestures: GestureSession | null = null;
  function Probe() {
    gestures = useGestureSession();
    return null;
  }
  const host = document.createElement("div");
  document.body.append(host);
  const root = createRoot(host);
  roots.push(root);
  await act(async () =>
    root.render(
      <GameProvider source={createTestSource(snapshot())}>
        <Card id="red" draggable />
        <Probe />
      </GameProvider>,
    ),
  );
  const red = document.querySelector<HTMLElement>('[data-testid="red"]')!;
  const seen: unknown[] = [];
  // Registered before the press, as a hand's own touch tracking is.
  const lift = () => seen.push(gestures!.store.get().inspect);
  addEventListener("pointerup", lift);
  try {
    const touch = { pointerType: "touch", x: 10, y: 10 } as const;
    await down(red, touch);
    await act(async () => vi.advanceTimersByTime(GESTURE_THRESHOLDS.holdMs));
    await act(async () => {
      red.dispatchEvent(pointer("pointerup", touch));
    });
    expect(seen).toEqual([null]);
  } finally {
    removeEventListener("pointerup", lift);
  }
});

test("only the press's own click is swallowed; a new press or the keyboard still clicks", async () => {
  vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
  const { get } = await mount();
  let clicks = 0;
  const other = document.createElement("button");
  other.addEventListener("click", () => clicks++);
  document.body.append(other);
  const touch = { pointerType: "touch", x: 10, y: 10 } as const;
  const hold = async () => {
    await down(get("red")!, touch);
    await act(async () => vi.advanceTimersByTime(GESTURE_THRESHOLDS.holdMs));
    await up(touch);
  };
  const clickOther = (detail: number) =>
    act(async () => {
      other.dispatchEvent(
        new MouseEvent("click", { bubbles: true, cancelable: true, detail }),
      );
    });
  await hold();
  await clickOther(0);
  expect(clicks).toBe(1);
  await clickOther(1);
  expect(clicks).toBe(1);
  await clickOther(1);
  expect(clicks).toBe(2);
  await hold();
  await act(async () => {
    window.dispatchEvent(pointer("pointerdown", touch));
  });
  await clickOther(1);
  expect(clicks).toBe(3);
});

test("physical pointer focus survives motion-driven boundaries and Alt uses that same card", async () => {
  const { get, source } = await mount();
  let hit: Element | null = get("red");
  hitTesting(() => hit);
  const mouse = (x: number) => ({ pointerType: "mouse", x, y: 10 }) as const;
  const key = (type: string) =>
    act(async () =>
      window.dispatchEvent(
        new KeyboardEvent(type, { key: "Alt", altKey: type === "keydown" }),
      ),
    );
  await move(mouse(10));
  expect(get("red")!.dataset.active).toBe("true");
  expect(get("red")!.dataset.inspecting).toBeUndefined();
  // A neighbour moves under the parked mouse and sends boundary events.
  hit = get("blue");
  await act(async () => {
    get("red")!.dispatchEvent(
      new PointerEvent("pointerout", {
        bubbles: true,
        pointerType: "mouse",
        relatedTarget: get("blue"),
      }),
    );
    get("blue")!.dispatchEvent(pointer("pointerover", mouse(10)));
  });
  await move(mouse(10));
  await key("keydown");
  expect(get("red")!.dataset.inspecting).toBe("hover");
  expect(get("blue")!.dataset.active).toBeUndefined();
  await key("keyup");
  await move(mouse(11));
  expect(get("blue")!.dataset.active).toBe("true");
  await key("keydown");
  expect(get("blue")!.dataset.inspecting).toBe("hover");
  await act(async () => source.emit(snapshot(2)));
  expect(get("blue")!.dataset.inspecting).toBeUndefined();
  expect(get("blue")!.dataset.active).toBe("true");
  // Inspection ends on a frame, while admitted physical focus survives.
  await move(mouse(12));
  await key("keydown");
  expect(get("blue")!.dataset.inspecting).toBe("hover");
  hit = null;
  await move(mouse(13));
  expect(get("blue")!.dataset.inspecting).toBeUndefined();
  // happy-dom does not implement the browser's keyboard modality pseudo-class.
  const matches = get("red")!.matches.bind(get("red")!);
  vi.spyOn(get("red")!, "matches").mockImplementation(
    (selector) => selector === ":focus-visible" || matches(selector),
  );
  await act(async () => get("red")!.focus());
  await key("keydown");
  expect(get("red")!.dataset.inspecting).toBe("hover");
  expect(get("red")!.dataset.active).toBe("true");
  await act(async () => window.dispatchEvent(new Event("blur")));
  expect(get("red")!.dataset.active).toBeUndefined();
  expect(get("red")!.dataset.inspecting).toBeUndefined();
});

test("a removed card clears parked focus without a pointer movement", async () => {
  const { get, source } = await mount(false);
  hitTesting(() => get("red"));
  await move({ pointerType: "mouse", x: 10, y: 10 });
  expect(get("red")!.dataset.active).toBe("true");
  const current = snapshot(2);
  const hand = current.frame.zones.hand.alice;
  const removed: SourceSnapshot = {
    ...current,
    frame: {
      ...current.frame,
      zones: {
        hand: {
          alice: {
            ...hand,
            cardIds: ["blue"],
            cardViewsById: { blue: hand.cardViewsById.blue },
            playableByCardId: { blue: [discard] },
          },
        },
      },
    },
  };
  await act(async () => source.emit(removed));
  expect(get("red")).toBeNull();
  await act(async () =>
    window.dispatchEvent(new KeyboardEvent("keydown", { key: "Alt" })),
  );
  expect(get("blue")!.dataset.active).toBeUndefined();
  expect(get("blue")!.dataset.inspecting).toBeUndefined();
});

test("surviving DOM keyboard focus remains readable and can inspect after a frame", async () => {
  const { get, source } = await mount(false);
  const red = get("red")!;
  const matches = red.matches.bind(red);
  vi.spyOn(red, "matches").mockImplementation(
    (selector) => selector === ":focus-visible" || matches(selector),
  );
  await act(async () => red.focus());
  expect(document.activeElement).toBe(red);
  expect(red.dataset.active).toBe("true");
  await act(async () => source.emit(snapshot(2)));
  expect(get("red")).toBe(red);
  expect(document.activeElement).toBe(red);
  expect(red.dataset.active).toBe("true");
  await act(async () =>
    window.dispatchEvent(new KeyboardEvent("keydown", { key: "Alt" })),
  );
  expect(red.dataset.inspecting).toBe("hover");
});

test("moving the same card identity to another attachment clears parked focus", async () => {
  const { get, source } = await mount(false);
  hitTesting(() => get("red"));
  await move({ pointerType: "mouse", x: 10, y: 10 });
  expect(get("red")!.dataset.active).toBe("true");
  const current = snapshot(2);
  const hand = current.frame.zones.hand.alice;
  const moved: SourceSnapshot = {
    ...current,
    frame: {
      ...current.frame,
      zones: {
        hand: {
          alice: {
            ...hand,
            cardIds: ["blue"],
            cardViewsById: { blue: hand.cardViewsById.blue },
            playableByCardId: { blue: [discard] },
          },
        },
        table: {
          table: {
            ...hand,
            cardIds: ["red"],
            cardViewsById: { red: hand.cardViewsById.red },
            playableByCardId: { red: [discard] },
          },
        },
      },
    },
  };
  await act(async () => source.emit(moved));
  expect(get("red")).not.toBeNull();
  expect(get("red")!.dataset.active).toBeUndefined();
  await act(async () =>
    window.dispatchEvent(new KeyboardEvent("keydown", { key: "Alt" })),
  );
  expect(get("red")!.dataset.inspecting).toBeUndefined();
});

test("pointer down activates the actual pressed face after a parked-pointer animation", async () => {
  const { get } = await mount();
  hitTesting(() => get("red"));
  const mouse = { pointerType: "mouse", x: 10, y: 10 } as const;
  await move(mouse);
  await down(get("blue")!, mouse);
  expect(get("red")!.dataset.active).toBeUndefined();
  expect(get("blue")!.dataset.active).toBe("true");
  await up(mouse);
  await click(get("blue")!);
  expect(get("drafts")!.textContent).toContain('"card":"blue"');
});

test.each([false, true])(
  "a non-drag mouse browse uses its release surface for hover and Alt (drag enabled: %s)",
  async (draggable) => {
    const { get, source } = await mount(draggable);
    if (draggable) {
      const frame = snapshot(2);
      const hand = frame.frame.zones.hand.alice;
      await act(async () =>
        source.emit({
          ...frame,
          frame: {
            ...frame.frame,
            zones: {
              hand: {
                alice: {
                  ...hand,
                  playableByCardId: { red: [], blue: [discard] },
                },
              },
            },
          },
        }),
      );
    }
    let hit: Element | null = get("red");
    hitTesting(() => hit);
    const mouse = (x: number) => ({ pointerType: "mouse", x, y: 10 }) as const;
    await move(mouse(10));
    await down(get("red")!, mouse(10));
    hit = get("blue");
    await move(mouse(50));
    expect(get("overlay")).toBeNull();
    await up(mouse(50));
    expect(get("red")!.dataset.active).toBeUndefined();
    expect(get("blue")!.dataset.active).toBe("true");
    await act(async () =>
      window.dispatchEvent(new KeyboardEvent("keydown", { key: "Alt" })),
    );
    expect(get("blue")!.dataset.inspecting).toBe("hover");
    expect(get("red")!.dataset.inspecting).toBeUndefined();
    await click(get("red")!);
    expect(get("drafts")!.textContent).toBe("{}");
  },
);

test("a stationary mouse tap keeps its pressed card despite motion under the pointer", async () => {
  const { get } = await mount(false);
  let hit: Element | null = get("red");
  hitTesting(() => hit);
  const mouse = { pointerType: "mouse", x: 10, y: 10 } as const;
  await move(mouse);
  await down(get("red")!, mouse);
  hit = get("blue");
  await up(mouse);
  expect(get("red")!.dataset.active).toBe("true");
  expect(get("blue")!.dataset.active).toBeUndefined();
});

test("a card dragged onto an area runs its interaction and settles until the frame", async () => {
  const { get, source } = await mount();
  hitTesting(() => get("discard"));
  const at = (y: number) => ({ pointerType: "touch", x: 10, y }) as const;
  await down(get("red")!, at(200));
  await move(at(180));
  expect(get("red")!.dataset.dragging).toBe("true");
  expect(get("overlay")!.dataset.card).toBe("red");
  expect(get("overlay")!.style.position).toBe("fixed");
  expect(get("discard")!.dataset.dropTarget).toBe("true");
  expect(get("discard")!.dataset.dropOver).toBe("true");
  await move(at(40));
  // happy-dom lays the card out at the origin, so the grab offset is the press point.
  expect(get("overlay")!.style.top).toBe(`${40 - 200}px`);
  await up(at(40));
  expect(source.submissions).toEqual([
    expect.objectContaining({
      interactionId: "discard",
      params: { card: "red" },
    }),
  ]);
  // The overlay waits for the authoritative frame instead of snapping back.
  expect(get("overlay")!.dataset.settling).toBe("true");
  await act(async () => {
    source.submissions[0].resolve({ accepted: true });
    source.emit(snapshot(2));
  });
  expect(get("overlay")).toBeNull();
  expect(get("red")!.dataset.dragging).toBeUndefined();
});

test.each(["mouse", "pen", "touch"] as const)(
  "only touch uses coarse snapping: %s",
  async (pointerType) => {
    const { get, source } = await mount();
    hitTesting(() => null);
    vi.spyOn(get("discard")!, "getBoundingClientRect").mockReturnValue(
      new DOMRect(100, 100, 100, 100),
    );
    await down(get("red")!, { pointerType, x: 110, y: 250 });
    // 24 px is outside the precise band but inside the touch band.
    await move({ pointerType, x: 110, y: 76 });
    expect(get("discard")!.dataset.dropOver === "true").toBe(
      pointerType === "touch",
    );
    await up({ pointerType, x: 110, y: 76 });
    expect(source.submissions).toHaveLength(pointerType === "touch" ? 1 : 0);
  },
);

test("moving within one area does not render on every pointer move", async () => {
  const { get } = await mount();
  hitTesting(() => get("discard"));
  const at = (y: number) => ({ pointerType: "touch", x: 10, y }) as const;
  await down(get("red")!, at(200));
  await move(at(180));
  expect(get("discard")!.dataset.dropOver).toBe("true");
  const settled = areaRenders;
  for (let y = 170; y > 100; y -= 10) await move(at(y));
  expect(areaRenders).toBe(settled);
  expect(get("overlay")!.style.top).toBe(`${110 - 200}px`);
  await up(at(110));
});

test("a drop outside every area changes nothing", async () => {
  const { get, source } = await mount();
  hitTesting(() => null);
  const mouse = (x: number) => ({ pointerType: "mouse", x, y: 10 }) as const;
  await down(get("red")!, mouse(10));
  await move(mouse(60));
  expect(get("overlay")).not.toBeNull();
  await up(mouse(60));
  expect(get("overlay")).toBeNull();
  expect(source.submissions).toEqual([]);
  expect(get("drafts")!.textContent).toBe("{}");
});

test.each([0, 1500])(
  "a cancelled drag's click is not a tap after %i ms",
  async (delay) => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    const { get, source } = await mount();
    hitTesting(() => get("discard"));
    const at = (y: number) => ({ pointerType: "mouse", x: 10, y }) as const;
    await down(get("red")!, at(200));
    await move(at(150));
    await act(async () => source.emit(snapshot(2)));
    expect(get("overlay")).toBeNull();
    await act(async () => vi.advanceTimersByTime(delay));
    await up(at(40));
    await click(get("red")!);
    expect(source.submissions).toEqual([]);
    expect(get("drafts")!.textContent).toBe("{}");
  },
);

test.each([
  { x: 109, y: 200 },
  { x: 91, y: 203 },
])("browsing to $x,$y does not select on release", async ({ x, y }) => {
  const { get, source } = await mount();
  await down(get("red")!, { pointerType: "touch", x: 100, y: 200 });
  const moved = { pointerType: "touch", x, y } as const;
  await move(moved);
  expect(get("overlay")).toBeNull();
  await up(moved);
  // A short browse can still produce a native click without pointercancel.
  await click(get("red")!);
  expect(get("drafts")!.textContent).toBe("{}");
  expect(source.submissions).toEqual([]);
});

test("a sideways finger browses and never drags", async () => {
  const { get } = await mount();
  const at = (x: number) => ({ pointerType: "touch", x, y: 200 }) as const;
  await down(get("red")!, at(200));
  await move(at(150));
  expect(get("overlay")).toBeNull();
  expect(get("red")!.dataset.dragging).toBeUndefined();
  await act(async () => {
    window.dispatchEvent(pointer("pointercancel", at(150)));
  });
});

test("inspection-only controls never start a drag even when the card has routes", async () => {
  const { get } = await mount(false);
  expect(get("red")!.style.touchAction).toBe("manipulation");
  const mouse = { pointerType: "mouse", x: 10, y: 10 } as const;
  await down(get("red")!, mouse);
  await move({ ...mouse, x: 100 });
  expect(get("overlay")).toBeNull();
  expect(get("red")!.dataset.dragging).toBeUndefined();
  await up({ ...mouse, x: 100 });
  expect(get("drafts")!.textContent).toBe("{}");
});

test("inspection-only controls still inspect on hold and activate by keyboard", async () => {
  vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
  const { get } = await mount(false);
  const touch = { pointerType: "touch", x: 10, y: 10 } as const;
  await down(get("red")!, touch);
  await act(async () => vi.advanceTimersByTime(GESTURE_THRESHOLDS.holdMs));
  expect(get("red")!.dataset.inspecting).toBe("hold");
  await up(touch);
  await act(async () =>
    get("red")!.dispatchEvent(
      new MouseEvent("click", { bubbles: true, detail: 0 }),
    ),
  );
  expect(get("drafts")!.textContent).toContain('"card":"red"');
});

test("the topmost opaque surface blocks hover and mouse modality never revives keyboard focus", async () => {
  const { get } = await mount();
  const red = get("red")!;
  const matches = red.matches.bind(red);
  vi.spyOn(red, "matches").mockImplementation(
    (selector) => selector === ":focus-visible" || matches(selector),
  );
  await act(async () => red.focus());
  expect(red.dataset.active).toBe("true");
  const cover = document.createElement("div");
  document.body.append(cover);
  document.elementFromPoint = () => cover;
  document.elementsFromPoint = () => [cover, red];
  await move({ pointerType: "mouse", x: 50, y: 50 });
  expect(red.dataset.active).toBeUndefined();
  hitTesting(() => null);
  await move({ pointerType: "mouse", x: 51, y: 50 });
  expect(red.dataset.active).toBeUndefined();
  cover.remove();
});
test("leaving the iframe clears card hover and Alt inspection", async () => {
  const { get } = await mount();
  hitTesting(() => get("red"));
  await move({ pointerType: "mouse", x: 60, y: 60 });
  await act(async () =>
    window.dispatchEvent(
      new KeyboardEvent("keydown", { key: "Alt", altKey: true }),
    ),
  );
  expect(get("red")!.dataset.inspecting).toBe("hover");
  await act(async () =>
    get("red")!.dispatchEvent(
      new PointerEvent("pointerout", {
        bubbles: true,
        pointerType: "mouse",
        relatedTarget: null,
      }),
    ),
  );
  expect(get("red")!.dataset.active).toBeUndefined();
  expect(get("red")!.dataset.inspecting).toBeUndefined();
});

const reorder: InteractionDescriptor = {
  ...discard,
  interactionId: "reorder",
  interactionKey: "play.reorder",
  label: "Reorder",
  commit: { mode: "manual" },
  inputs: [
    discard.inputs[0],
    {
      key: "to",
      kind: "position",
      domain: {
        type: "zonePosition",
        zones: [{ zoneId: "hand", hostId: "alice", size: 2 }],
      },
    },
  ],
};
/** Insertion points every 20 px: before red, between the two, after blue. */
function Slots() {
  const area = useDropArea(({ x }) => ({
    interaction: "play.reorder",
    position: {
      zoneId: "hand",
      hostId: "alice",
      index: Math.max(0, Math.min(2, Math.round(x / 20))),
    },
  }));
  const target = useDragOverlay()?.target;
  return (
    <div
      {...area.props}
      data-testid="slots"
      data-index={target?.kind === "position" ? target.value.index : undefined}
    />
  );
}
test("an area read at each point offers the insertion point under the card and keeps it while settling", async () => {
  const base = snapshot();
  const reordering = (version: number): SourceSnapshot => ({
    ...base,
    version,
    frame: {
      ...base.frame,
      availableInteractions: [reorder],
      zones: {
        hand: {
          alice: {
            ...base.frame.zones.hand.alice,
            playableByCardId: { red: [reorder], blue: [reorder] },
          },
        },
      },
    },
  });
  const source = createTestSource(reordering(1));
  const host = document.createElement("div");
  document.body.append(host);
  const root = createRoot(host);
  roots.push(root);
  await act(async () =>
    root.render(
      <GameProvider source={source}>
        <Card id="red" draggable />
        <Card id="blue" draggable />
        <Slots />
        <Overlay />
      </GameProvider>,
    ),
  );
  const get = (id: string) =>
    document.querySelector<HTMLElement>(`[data-testid="${id}"]`);
  hitTesting(() => get("slots"));
  const at = (x: number, y: number) =>
    ({ pointerType: "touch", x, y }) as const;
  await down(get("red")!, at(10, 200));
  await move(at(10, 180));
  expect(get("slots")!.dataset.dropOver).toBe("true");
  expect(get("slots")!.dataset.index).toBe("1");
  await move(at(44, 180));
  expect(get("slots")!.dataset.index).toBe("2");
  await up(at(44, 180));
  // The point names the whole move, so it submits despite a manual commit.
  expect(source.submissions).toEqual([
    expect.objectContaining({
      interactionId: "reorder",
      params: {
        card: "red",
        to: { zoneId: "hand", hostId: "alice", index: 2 },
      },
    }),
  ]);
  expect(get("overlay")!.dataset.settling).toBe("true");
  expect(get("slots")!.dataset.index).toBe("2");
  await act(async () => {
    source.submissions[0].resolve({ accepted: true });
    source.emit(reordering(2));
  });
  expect(get("overlay")).toBeNull();
  expect(get("slots")!.dataset.index).toBeUndefined();
});

function PresentedZone({
  zoneId,
  visibility = "public",
}: {
  zoneId: string;
  visibility?: "public" | "hidden";
}) {
  const zone = useZonePresentation(
    zoneId,
    zoneId === "hand" ? "alice" : "table",
  );
  const area = useDropArea(
    { interaction: "play.discard" },
    {
      zone: { zoneId, hostId: zoneId === "hand" ? "alice" : "table" },
      visibility,
    },
  );
  return (
    <section
      {...area.props}
      data-testid={zoneId}
      data-count={zone.count}
      data-arriving={JSON.stringify(zone.arrivingIds)}
    >
      {zone.cards.map((card) => (
        <PresentedCard key={card.id} id={card.id} />
      ))}
    </section>
  );
}
function PresentedCard({ id }: { id: string }) {
  const { card, isPending, hidden } = useCardPresentation(id);
  const gesture = useCardGesture(id, { drag: {} });
  return card ? (
    <button
      {...gesture.props}
      disabled={gesture.isPending}
      data-testid={id}
      data-pending={isPending}
      data-hidden={hidden}
    >
      {id}
    </button>
  ) : null;
}
function landingSnapshot(version = 1, moved = false): SourceSnapshot {
  const original = snapshot(version);
  const hand = original.frame.zones.hand.alice;
  return {
    ...original,
    frame: {
      ...original.frame,
      zones: {
        hand: { alice: { ...hand, cardIds: moved ? ["blue"] : hand.cardIds } },
        table: {
          table: {
            tiles: [],
            cardIds: moved ? ["red"] : [],
            cardViewsById: moved ? { red: hand.cardViewsById.red } : {},
            cardBacksById: {},
            playableByCardId: {},
          },
        },
      },
    },
  };
}
async function mountLanding(
  visibility: "public" | "hidden" = "public",
  initial = landingSnapshot(),
  cardId = "red",
  destination = "table",
) {
  const source = createTestSource(initial);
  const host = document.createElement("div");
  document.body.append(host);
  const root = createRoot(host);
  roots.push(root);
  await act(async () =>
    root.render(
      <GameProvider source={source}>
        <PresentedZone
          zoneId="hand"
          visibility={destination === "hand" ? visibility : "public"}
        />
        <PresentedZone zoneId="table" visibility={visibility} />
        <Overlay />
      </GameProvider>,
    ),
  );
  const get = (id: string) =>
    document.querySelector<HTMLElement>(`[data-testid="${id}"]`);
  hitTesting(() => get(destination));
  const at = (y: number) => ({ pointerType: "touch", x: 10, y }) as const;
  await down(get(cardId)!, at(200));
  await move(at(180));
  await up(at(40));
  return { source, get };
}

test("a submitted drop presents its landing without changing authoritative zone contents", async () => {
  const { source, get } = await mountLanding();
  expect(get("table")!.querySelector('[data-testid="red"]')).not.toBeNull();
  expect(get("hand")!.querySelector('[data-testid="red"]')).toBeNull();
  expect(get("table")!.dataset.count).toBe("1");
  expect(get("hand")!.dataset.count).toBe("1");
  expect(get("red")!.dataset.pending).toBe("true");
  expect(get("red")!.hasAttribute("disabled")).toBe(true);
  expect(source.store.get().snapshot!.frame.zones.hand.alice.cardIds).toEqual([
    "red",
    "blue",
  ]);
  expect(source.store.get().snapshot!.frame.zones.table.table.cardIds).toEqual(
    [],
  );
  expect(get("table")!.dataset.arriving).toBe("[]");
  const id = source.store.get().request!.clientActionId;
  await act(async () => source.emit(landingSnapshot(2, true), id));
  expect(get("red")!.dataset.pending).toBe("false");
  expect(get("table")!.dataset.count).toBe("1");
  expect(get("table")!.dataset.arriving).toBe("[]");
});

test("an unrelated frame retains the submitted overlay and provisional landing", async () => {
  const { source, get } = await mountLanding();
  const clientActionId = source.store.get().request!.clientActionId;
  await act(async () =>
    source.emit({
      ...landingSnapshot(2),
      frame: { ...landingSnapshot(2).frame, causedBy: "another-action" },
    }),
  );
  expect(get("red")!.dataset.pending).toBe("true");
  expect(get("table")!.querySelector('[data-testid="red"]')).not.toBeNull();
  expect(get("overlay")!.dataset.settling).toBe("true");
  await act(async () =>
    source.emit(
      {
        ...landingSnapshot(3, true),
        frame: { ...landingSnapshot(3, true).frame, causedBy: clientActionId },
      },
      clientActionId,
    ),
  );
  expect(get("red")!.dataset.pending).toBe("false");
  expect(get("overlay")).toBeNull();
  await act(async () => source.submissions[0].resolve({ accepted: true }));
});

test("rejecting a landing restores the source without replaying an arrival", async () => {
  const { source, get } = await mountLanding();
  await act(async () =>
    source.submissions[0].resolve({ accepted: false, errorCode: "REJECTED" }),
  );
  expect(get("hand")!.querySelector('[data-testid="red"]')).not.toBeNull();
  expect(get("table")!.querySelector('[data-testid="red"]')).toBeNull();
  expect(get("hand")!.dataset.count).toBe("2");
  expect(get("hand")!.dataset.arriving).toBe("[]");
  expect(get("red")!.hasAttribute("disabled")).toBe(false);
});

test("a concealed destination presents a back during confirmation", async () => {
  const { get } = await mountLanding("hidden");
  expect(get("red")!.dataset.hidden).toBe("true");
  expect(get("red")!.dataset.pending).toBe("true");
});

test("a source/seat replacement discards the previous pending face", async () => {
  const { source, get } = await mountLanding();
  await act(async () => source.emit({ ...landingSnapshot(2), me: "bob" }));
  expect(get("table")!.querySelector('[data-testid="red"]')).toBeNull();
  expect(get("red")!.dataset.pending).toBe("false");
  expect(get("overlay")).toBeNull();
});

test("a causal frame retires presentation without acknowledging the request", async () => {
  const { source, get } = await mountLanding();
  await act(async () =>
    source.emit({
      ...landingSnapshot(2, true),
      frame: {
        ...landingSnapshot(2, true).frame,
        causedBy: source.store.get().request!.clientActionId,
      },
    }),
  );
  expect(get("red")!.dataset.pending).toBe("false");
  expect(source.store.get().request).not.toBeNull();
  expect(get("hand")!.dataset.count).toBe("1");
  expect(get("table")!.dataset.count).toBe("1");
  expect(get("overlay")).toBeNull();
  await act(async () => source.submissions[0].resolve({ accepted: true }));
  expect(get("red")!.dataset.pending).toBe("false");
  expect(get("overlay")).toBeNull();
  expect(get("table")!.querySelectorAll("button")).toHaveLength(1);
});

test("a concealed destination replaces its provisional card when visible source membership proves the move", async () => {
  const { source, get } = await mountLanding("hidden");
  const id = source.store.get().request!.clientActionId;
  const moved = landingSnapshot(2, true);
  const concealed = {
    ...moved,
    frame: {
      ...moved.frame,
      causedBy: "another-action",
      zones: {
        ...moved.frame.zones,
        table: {
          table: {
            ...moved.frame.zones.table.table,
            cardIds: ["hidden-position-0"],
            cardViewsById: {},
            cardBacksById: { "hidden-position-0": "back.webp" },
          },
        },
      },
    },
  };
  await act(async () => source.emit(concealed));
  expect(source.store.get().request?.clientActionId).toBe(id);
  expect(get("table")!.dataset.count).toBe("1");
  expect(get("hand")!.dataset.count).toBe("1");
  expect(get("table")!.querySelectorAll("button")).toHaveLength(1);
  expect(get("red")).toBeNull();
  expect(get("hidden-position-0")!.dataset.hidden).toBe("true");
  expect(get("hidden-position-0")!.dataset.pending).toBe("false");
  expect(get("overlay")).toBeNull();
  expect(get("table")!.dataset.arriving).toBe("[]");
  await act(async () => source.emit({ ...concealed, version: 3 }));
  expect(get("table")!.dataset.count).toBe("1");
  expect(get("overlay")).toBeNull();
  await act(async () => source.submissions[0].resolve({ accepted: true }));
});

test.each(["table", "hand"])(
  "causation retires concealed source placeholders for a move to %s without reusing positional identity",
  async (destination) => {
    const id = `card-ref:sha256:${"1".repeat(64)}`;
    const initial = concealedLandingSnapshot();
    const { source, get } = await mountLanding(
      destination === "hand" ? "hidden" : "public",
      initial,
      id,
      destination,
    );
    const actionId = source.store.get().request!.clientActionId;
    // An unrelated frame with the same opaque positions cannot prove this move.
    await act(async () =>
      source.emit({ ...initial, version: 2, causedBy: "another-action" }),
    );
    expect(get("overlay")!.dataset.settling).toBe("true");
    expect(get(id)!.dataset.pending).toBe("true");
    const moved = destination === "hand" ? initial : landingSnapshot(3, true);
    const committed = {
      ...moved,
      version: 3,
      causedBy: actionId,
      frame: {
        ...moved.frame,
        zones: {
          ...moved.frame.zones,
          hand: {
            alice: {
              ...initial.frame.zones.hand.alice,
              cardIds: destination === "hand" ? ["blue", id] : [id],
              // The same concealed position now refers to a different physical card.
              cardViewsById:
                destination === "hand"
                  ? initial.frame.zones.hand.alice.cardViewsById
                  : {},
            },
          },
        },
      },
    };
    await act(async () => source.emit(committed));
    expect(source.store.get().request?.clientActionId).toBe(actionId);
    expect(get("overlay")).toBeNull();
    expect(get(id)!.dataset.pending).toBe("false");
    expect(get("hand")!.dataset.count).toBe(destination === "hand" ? "2" : "1");
    expect(get("hand")!.querySelector(`[data-testid="${id}"]`)).not.toBeNull();
    expect(get(destination)!.querySelectorAll("button")).toHaveLength(
      destination === "hand" ? 2 : 1,
    );
    if (destination === "table")
      expect(get("red")!.dataset.hidden).toBe("false");
    await act(async () =>
      source.emit({ ...committed, version: 4, causedBy: "later-action" }),
    );
    expect(get(id)!.dataset.pending).toBe("false");
    expect(get("overlay")).toBeNull();
    await act(async () => source.submissions[0].resolve({ accepted: true }));
  },
);

test("a pending card cannot start another press", async () => {
  const { source, get } = await mountLanding();
  const at = (y: number) => ({ pointerType: "touch", x: 10, y }) as const;
  await down(get("red")!, at(200));
  await move(at(180));
  await up(at(40));
  expect(source.submissions).toHaveLength(1);
  expect(get("red")!.dataset.pending).toBe("true");
});

test("Alt inspection skips pending cards and resumes after rejection", async () => {
  const { source, get } = await mountLanding("hidden");
  hitTesting(() => get("red"));
  await move({ pointerType: "mouse", x: 10, y: 40 });
  await act(async () => {
    window.dispatchEvent(new KeyboardEvent("keydown", { key: "Alt" }));
  });
  expect(get("red")!.dataset.inspecting).toBeUndefined();
  // Other cards remain inspectable while this card is pending.
  hitTesting(() => get("blue"));
  await move({ pointerType: "mouse", x: 30, y: 200 });
  await act(async () => {
    window.dispatchEvent(new KeyboardEvent("keydown", { key: "Alt" }));
  });
  expect(get("blue")!.dataset.inspecting).toBe("hover");
  await act(async () =>
    source.submissions[0].resolve({ accepted: false, errorCode: "REJECTED" }),
  );
  hitTesting(() => get("red"));
  await move({ pointerType: "mouse", x: 10, y: 200 });
  await act(async () => {
    window.dispatchEvent(new KeyboardEvent("keydown", { key: "Alt" }));
  });
  expect(get("red")!.dataset.inspecting).toBe("hover");
});

test("a selected group lands atomically in selection order", async () => {
  const initial = landingSnapshot();
  const many: InteractionDescriptor = {
    ...discard,
    commit: { mode: "manual" },
    inputs: [
      {
        ...discard.inputs[0],
        domain: {
          ...discard.inputs[0].domain,
          type: "cardTarget",
          projection: "resolved",
          targetKind: "card",
          zoneIds: ["hand"],
          eligibleTargets: ["red", "blue"],
          selection: { mode: "many", min: 2, max: 2 },
        },
      },
    ],
  };
  const { source, get } = await mountLanding("public", {
    ...initial,
    frame: {
      ...initial.frame,
      availableInteractions: [many],
      zones: {
        ...initial.frame.zones,
        hand: {
          alice: {
            ...initial.frame.zones.hand.alice,
            playableByCardId: { red: [many], blue: [many] },
          },
        },
      },
    },
  });
  expect(source.submissions).toHaveLength(1);
  expect(source.submissions[0].params).toEqual({ card: ["blue", "red"] });
  expect(
    [...get("table")!.querySelectorAll("button")].map(
      (card) => card.dataset.testid,
    ),
  ).toEqual(["blue", "red"]);
  expect(get("hand")!.dataset.count).toBe("0");
  expect(get("table")!.dataset.count).toBe("2");
  await act(async () =>
    source.submissions[0].resolve({ accepted: false, errorCode: "REJECTED" }),
  );
  expect(
    [...get("hand")!.querySelectorAll("button")].map(
      (card) => card.dataset.testid,
    ),
  ).toEqual(["red", "blue"]);
});

function concealedLandingSnapshot(): SourceSnapshot {
  const id = `card-ref:sha256:${"1".repeat(64)}`;
  const initial = landingSnapshot();
  const concealed: InteractionDescriptor = {
    ...discard,
    inputs: [
      {
        ...discard.inputs[0],
        domain: {
          type: "cardTarget",
          projection: "resolved",
          targetKind: "card",
          zoneIds: ["hand"],
          eligibleTargets: [id, "blue"],
        },
      },
    ],
  };
  return {
    ...initial,
    frame: {
      ...initial.frame,
      availableInteractions: [concealed],
      zones: {
        ...initial.frame.zones,
        hand: {
          alice: {
            ...initial.frame.zones.hand.alice,
            cardIds: [id, "blue"],
            cardViewsById: {
              blue: initial.frame.zones.hand.alice.cardViewsById.blue,
            },
            cardBacksById: { [id]: "https://example.com/back.png" },
            playableByCardId: { [id]: [concealed], blue: [concealed] },
          },
        },
      },
    },
  };
}

test("revealing a pending concealed card does not restart its arrival", async () => {
  const id = `card-ref:sha256:${"1".repeat(64)}`;
  const hidden = concealedLandingSnapshot();
  const { source, get } = await mountLanding("public", hidden, id);
  expect(get(id)!.dataset.hidden).toBe("true");
  await act(async () => {
    source.submissions[0].resolve({ accepted: true });
    source.emit(landingSnapshot(2, true));
  });
  expect(get("red")!.dataset.hidden).toBe("false");
  expect(get("table")!.dataset.arriving).toBe("[]");
});

/** Lays an element out at a box, with its own untransformed layout width. */
function layout(element: Element, box: DOMRect, width = box.width) {
  vi.spyOn(element, "getBoundingClientRect").mockReturnValue(box);
  Object.defineProperty(element, "offsetWidth", {
    configurable: true,
    value: width,
  });
}
/** Where the overlay's top-left corner is drawn. */
const drawnAt = (overlay: HTMLElement) =>
  `${overlay.style.left} ${overlay.style.top}`;
function reduceMotion() {
  vi.spyOn(window, "matchMedia").mockReturnValue({
    matches: true,
  } as MediaQueryList);
}
function FitOverlay() {
  const overlay = useDragOverlay();
  return overlay ? (
    <div
      ref={overlay.ref}
      data-testid="overlay"
      data-fit={JSON.stringify(overlay.fit)}
    />
  ) : null;
}
function DiscardPile() {
  const area = useDropArea({ interaction: "play.discard" });
  return (
    <figure {...area.props} aria-label="Discard pile" data-testid="pile">
      <div data-drop-landing="slot" data-testid="slot" />
    </figure>
  );
}
async function mountSnapping(children: ReactNode) {
  const source = createTestSource(snapshot());
  const host = document.createElement("div");
  document.body.append(host);
  const root = createRoot(host);
  roots.push(root);
  await act(async () =>
    root.render(
      <GameProvider source={source}>
        <Card id="red" draggable />
        {children}
        <FitOverlay />
      </GameProvider>,
    ),
  );
  const get = (id: string) =>
    document.querySelector<HTMLElement>(`[data-testid="${id}"]`);
  const fit = () => JSON.parse(get("overlay")!.dataset.fit!) as unknown;
  // A 60 × 90 card resting at 0,300, picked up by its centre unless told otherwise.
  layout(get("red")!, new DOMRect(0, 300, 60, 90));
  const mouse = (x: number, y: number) =>
    ({ pointerType: "mouse", x, y }) as const;
  async function lift(at = mouse(30, 345)) {
    await down(get("red")!, at);
    await move({ ...at, y: at.y - 20 });
    expect(get("overlay")).not.toBeNull();
  }
  return { source, get, fit, mouse, lift };
}

test.each(["area", "inner"] as const)(
  "a pile slot clipped by its %s scroller cannot catch a card",
  async (scroller) => {
    reduceMotion();
    function ScrolledPile() {
      const area = useDropArea({ interaction: "play.discard" });
      return (
        <section
          {...area.props}
          data-testid="pile"
          style={{ overflowY: scroller === "area" ? "auto" : "visible" }}
        >
          <div
            data-testid="scroller"
            style={{ overflowY: scroller === "inner" ? "auto" : "visible" }}
          >
            <div data-drop-landing="slot" data-testid="slot" />
          </div>
        </section>
      );
    }
    const { source, get, mouse, lift } = await mountSnapping(<ScrolledPile />);
    layout(get("pile")!, new DOMRect(200, 200, 100, 100));
    layout(get("scroller")!, new DOMRect(200, 200, 100, 100));
    // The slot has scrolled completely above its visible scrollport.
    layout(get("slot")!, new DOMRect(200, 0, 40, 60));
    hitTesting(() => null);
    await lift();
    await move(mouse(220, 30));
    expect(get("pile")!.dataset.dropOver).toBeUndefined();
    await up(mouse(220, 30));
    expect(source.submissions).toEqual([]);
    // The same slot becomes reachable when it scrolls back into view.
    layout(get("slot")!, new DOMRect(200, 210, 40, 60));
    await lift();
    await move(mouse(220, 240));
    expect(get("pile")!.dataset.dropOver).toBe("true");
    await up(mouse(220, 240));
    expect(source.submissions).toHaveLength(1);
  },
);

test("a slot mounted on entering an area snaps on the next frame without another pointer move", async () => {
  reduceMotion();
  vi.useFakeTimers({
    toFake: ["requestAnimationFrame", "cancelAnimationFrame", "performance"],
  });
  function DynamicPile() {
    const area = useDropArea({ interaction: "play.discard" });
    return (
      <section {...area.props} data-testid="pile">
        {area.isOver && <div data-drop-landing="slot" data-testid="slot" />}
      </section>
    );
  }
  const { get, fit, mouse, lift } = await mountSnapping(<DynamicPile />);
  layout(get("pile")!, new DOMRect(200, 0, 100, 100));
  hitTesting(() => null);
  await lift();
  hitTesting(() => get("pile"));
  await move(mouse(220, 30));
  expect(get("slot")).not.toBeNull();
  layout(get("slot")!, new DOMRect(200, 0, 40, 60));
  await act(async () => vi.advanceTimersByTime(20));
  expect(fit()).toEqual({ scale: 40 / 60, snapped: true, concealed: false });
  expect(drawnAt(get("overlay")!)).toBe("190px -15px");
  await up(mouse(220, 30));
});

test("replacing a slot during a drag refreshes its size and clipping ancestors", async () => {
  reduceMotion();
  function ReplacedPile() {
    const area = useDropArea({ interaction: "play.discard" });
    const [replaced, setReplaced] = useState(false);
    return (
      <>
        <button data-testid="replace" onClick={() => setReplaced(true)} />
        <section {...area.props} data-testid="pile">
          {replaced ? (
            <div
              key="scroller"
              style={{ overflowY: "auto" }}
              data-testid="scroller"
            >
              <div data-drop-landing="slot" data-testid="slot" />
            </div>
          ) : (
            <div key="original" data-drop-landing="slot" data-testid="slot" />
          )}
        </section>
      </>
    );
  }
  const { get, fit, mouse, lift } = await mountSnapping(<ReplacedPile />);
  layout(get("pile")!, new DOMRect(200, 200, 100, 100));
  const original = get("slot")!;
  layout(original, new DOMRect(200, 0, 40, 60));
  hitTesting(() => null);
  await lift();
  await move(mouse(220, 30));
  expect(fit()).toMatchObject({ scale: 40 / 60, snapped: true });
  await act(async () => get("replace")!.click());
  expect(original.isConnected).toBe(false);
  layout(get("scroller")!, new DOMRect(200, 200, 100, 100));
  layout(get("slot")!, new DOMRect(200, 0, 50, 75));
  await move(mouse(225, 30));
  expect(get("pile")!.dataset.dropOver).toBeUndefined();
  expect(fit()).toMatchObject({ snapped: false });
  layout(get("slot")!, new DOMRect(200, 210, 50, 75));
  await move(mouse(225, 247.5));
  expect(fit()).toMatchObject({ scale: 50 / 60, snapped: true });
  await up(mouse(225, 247.5));
});

test("a pile catches a card near its slot, draws it there at the slot's size and drops into it", async () => {
  reduceMotion();
  const { source, get, fit, mouse, lift } = await mountSnapping(
    <DiscardPile />,
  );
  layout(get("slot")!, new DOMRect(200, 0, 40, 60));
  hitTesting(() => null);
  await lift();
  // The card's centre comes within reach of the slot's centre at 220,30.
  await move(mouse(215, 40));
  expect(get("pile")!.dataset.dropOver).toBe("true");
  expect(fit()).toEqual({ scale: 40 / 60, snapped: true, concealed: false });
  // Drawn in the slot, still giving a little toward the pointer.
  expect(drawnAt(get("overlay")!)).toBe(
    `${220 - 5 * 0.15 - 30}px ${30 + 10 * 0.15 - 45}px`,
  );
  await move(mouse(215, 120));
  expect(get("pile")!.dataset.dropOver).toBeUndefined();
  // Between areas the card keeps the size it last had.
  expect(fit()).toEqual({ scale: 40 / 60, snapped: false, concealed: false });
  await move(mouse(215, 40));
  await up(mouse(215, 40));
  expect(source.submissions).toEqual([
    expect.objectContaining({
      interactionId: "discard",
      params: { card: "red" },
    }),
  ]);
});

test("a snapping card glides into place instead of jumping", async () => {
  vi.useFakeTimers({
    toFake: ["requestAnimationFrame", "cancelAnimationFrame", "performance"],
  });
  const { get, mouse, lift } = await mountSnapping(<DiscardPile />);
  layout(get("slot")!, new DOMRect(200, 0, 40, 60));
  hitTesting(() => null);
  await lift();
  await move(mouse(215, 40));
  // Still where the pointer drew it a moment ago.
  expect(drawnAt(get("overlay")!)).toBe(`${215 - 30}px ${40 - 45}px`);
  await act(async () => vi.advanceTimersByTime(500));
  expect(drawnAt(get("overlay")!)).toBe(
    `${220 - 5 * 0.15 - 30}px ${30 + 10 * 0.15 - 45}px`,
  );
  await act(async () =>
    window.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape" })),
  );
});

test("a zone takes a card that covers enough of it and holds it inside its edge until pulled clear", async () => {
  reduceMotion();
  function Mat() {
    // Bound parameters used to keep an area from snapping at all.
    const area = useDropArea({ interaction: "play.discard", params: {} });
    return <section {...area.props} aria-label="Mat" data-testid="mat" />;
  }
  const { get, mouse, lift } = await mountSnapping(<Mat />);
  layout(get("mat")!, new DOMRect(0, 0, 300, 120));
  hitTesting(() => null);
  // Held by its bottom edge, the card hangs 44 px above the pointer.
  await lift(mouse(30, 389));
  await move(mouse(100, 185));
  expect(get("mat")!.dataset.dropOver).toBeUndefined();
  // Half the card covers the mat: it enters, held just inside the edge.
  await move(mouse(100, 165));
  expect(get("mat")!.dataset.dropOver).toBe("true");
  expect(drawnAt(get("overlay")!)).toBe(`70px ${120 + 0.25 - 45}px`);
  // A fifth of the card is too little to enter but enough to stay.
  await move(mouse(100, 190));
  expect(get("mat")!.dataset.dropOver).toBe("true");
  await move(mouse(100, 215));
  expect(get("mat")!.dataset.dropOver).toBeUndefined();
  expect(drawnAt(get("overlay")!)).toBe(`70px ${215 - 89}px`);
  await act(async () =>
    window.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape" })),
  );
});

test("a card over a concealing zone is previewed face down and its area is announced", async () => {
  function Deck() {
    const area = useDropArea(
      { interaction: "play.discard" },
      { zone: { zoneId: "deck", hostId: "table" }, visibility: "hidden" },
    );
    return <section {...area.props} aria-label="Deck" data-testid="deck" />;
  }
  const { get, fit, mouse, lift } = await mountSnapping(<Deck />);
  hitTesting(() => null);
  await lift();
  expect(fit()).toMatchObject({ concealed: false });
  hitTesting(() => get("deck"));
  await move(mouse(30, 200));
  expect(fit()).toMatchObject({ concealed: true });
  expect(document.querySelector('[role="status"]')!.textContent).toBe("Deck");
  hitTesting(() => null);
  await move(mouse(30, 600));
  expect(fit()).toMatchObject({ concealed: false });
  expect(document.querySelector('[role="status"]')!.textContent).toBe("");
  await act(async () =>
    window.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape" })),
  );
});

test("dragging near a scroller's edge scrolls it once the pointer has been well inside", async () => {
  vi.useFakeTimers({
    toFake: ["requestAnimationFrame", "cancelAnimationFrame", "performance"],
  });
  const { mouse, lift } = await mountSnapping(null);
  const scroller = document.createElement("div");
  scroller.style.overflowY = "auto";
  const inside = document.createElement("div");
  scroller.append(inside);
  document.body.append(scroller);
  layout(scroller, new DOMRect(0, 0, 300, 200));
  Object.defineProperty(scroller, "scrollHeight", { value: 1000 });
  Object.defineProperty(scroller, "clientHeight", { value: 200 });
  const scrollBy = vi.fn();
  scroller.scrollBy = scrollBy as typeof scroller.scrollBy;
  hitTesting(() => inside);
  // Entering at the edge, as from a hand below, scrolls nothing.
  await lift(mouse(100, 230));
  await move(mouse(100, 190));
  await act(async () => vi.advanceTimersByTime(100));
  expect(scrollBy).not.toHaveBeenCalled();
  await move(mouse(100, 100));
  await act(async () => vi.advanceTimersByTime(20));
  await move(mouse(100, 190));
  await act(async () => vi.advanceTimersByTime(100));
  expect(scrollBy).toHaveBeenCalled();
  expect(scrollBy.mock.calls[0][1]).toBeGreaterThan(0);
  await act(async () =>
    window.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape" })),
  );
});
