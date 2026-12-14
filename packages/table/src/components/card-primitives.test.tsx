import { GlobalRegistrator } from "@happy-dom/global-registrator";
import { act, useState } from "react";
import { createRoot } from "react-dom/client";
import { afterAll, beforeAll, expect, test, vi } from "vitest";

beforeAll(() => {
  GlobalRegistrator.register();
  Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
});
afterAll(() => GlobalRegistrator.unregister());

interface DemoCard {
  id: string;
  name: string;
}

const sampleCards: readonly DemoCard[] = [
  { id: "c1", name: "Fox" },
  { id: "c2", name: "Frog" },
  { id: "c3", name: "Ghost" },
];

test("CardReaderSheet browses with arrows and keyboard and triggers its action", async () => {
  const { CardReaderSheet } = await import("./card-reader");
  const onRun = vi.fn<(card: DemoCard) => void>();
  const host = document.createElement("div");
  document.body.append(host);
  const root = createRoot(host);

  function Harness() {
    const [currentId, setCurrentId] = useState<string | undefined>("c1");
    return (
      <CardReaderSheet
        cards={sampleCards}
        currentId={currentId}
        getCardId={(card) => card.id}
        getCardLabel={(card) => card.name}
        renderCard={(card) => <div data-face={card.id}>{card.name}</div>}
        onBrowse={(card) => setCurrentId(card.id)}
        onClose={() => setCurrentId(undefined)}
        action={{ label: "Draft critter", run: onRun }}
      />
    );
  }

  try {
    await act(async () => root.render(<Harness />));
    expect(document.querySelector('[data-face="c1"]')?.textContent).toBe("Fox");
    expect(
      document.querySelector(".db-card-reader-count")?.textContent,
    ).toContain("1 / 3");

    const next = document.querySelector<HTMLButtonElement>(
      'button[aria-label="Next card"]',
    );
    await act(async () => next?.click());
    expect(document.querySelector('[data-face="c2"]')?.textContent).toBe(
      "Frog",
    );

    // Keyboard wrap backward twice: c2 -> c1 -> c3.
    await act(async () => {
      window.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowLeft" }));
    });
    await act(async () => {
      window.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowLeft" }));
    });
    expect(document.querySelector('[data-face="c3"]')?.textContent).toBe(
      "Ghost",
    );

    const actionBtn = document.querySelector<HTMLButtonElement>(
      ".db-card-reader-action",
    );
    await act(async () => actionBtn?.click());
    expect(onRun).toHaveBeenCalledWith(sampleCards[2]);
    expect(document.querySelector(".db-card-reader")).toBeNull();
  } finally {
    act(() => root.unmount());
    host.remove();
  }
});

test("useCardSwipe distinguishes clean taps from directional swipes and renders ghost", async () => {
  const { CardSwipeGhost, useCardSwipe } = await import("./card-swipe");
  const onCommit = vi.fn();
  const onTap = vi.fn();
  const host = document.createElement("div");
  document.body.append(host);
  const root = createRoot(host);

  function SwipeHarness() {
    const swipe = useCardSwipe({
      direction: "up",
      onCommit,
      onTap,
    });
    return (
      <>
        <button type="button" data-test-card="" {...swipe.props}>
          Card
        </button>
        <CardSwipeGhost ghost={swipe.ghost} label="Play card">
          <span>Preview</span>
        </CardSwipeGhost>
      </>
    );
  }

  try {
    await act(async () => root.render(<SwipeHarness />));
    const button = host.querySelector<HTMLButtonElement>("[data-test-card]")!;
    expect(button.getAttribute("data-swipe")).toBe("up");

    // Clean click fires onTap, not onCommit.
    await act(async () => {
      button.dispatchEvent(
        new PointerEvent("pointerdown", {
          bubbles: true,
          isPrimary: true,
          button: 0,
          pointerId: 1,
          clientX: 100,
          clientY: 200,
        }),
      );
      button.dispatchEvent(
        new PointerEvent("pointerup", {
          bubbles: true,
          isPrimary: true,
          button: 0,
          pointerId: 1,
          clientX: 102,
          clientY: 198,
        }),
      );
      button.dispatchEvent(
        new MouseEvent("click", { bubbles: true, detail: 1 }),
      );
    });
    expect(onTap).toHaveBeenCalledTimes(1);
    expect(onCommit).toHaveBeenCalledTimes(0);

    // Dragging upward past 36px shows ready ghost and commits on release; trailing click is suppressed.
    await act(async () => {
      button.dispatchEvent(
        new PointerEvent("pointerdown", {
          bubbles: true,
          isPrimary: true,
          button: 0,
          pointerId: 2,
          clientX: 100,
          clientY: 200,
        }),
      );
      button.dispatchEvent(
        new PointerEvent("pointermove", {
          bubbles: true,
          isPrimary: true,
          button: 0,
          pointerId: 2,
          clientX: 104,
          clientY: 150,
        }),
      );
    });
    const ghost = document.querySelector(".db-card-swipe-ghost");
    expect(ghost).not.toBeNull();
    expect(ghost?.hasAttribute("data-ready")).toBe(true);
    expect(ghost?.textContent).toContain("Play card");

    await act(async () => {
      button.dispatchEvent(
        new PointerEvent("pointerup", {
          bubbles: true,
          isPrimary: true,
          button: 0,
          pointerId: 2,
          clientX: 104,
          clientY: 150,
        }),
      );
      button.dispatchEvent(
        new MouseEvent("click", { bubbles: true, detail: 1 }),
      );
    });
    expect(onCommit).toHaveBeenCalledTimes(1);
    expect(onTap).toHaveBeenCalledTimes(1);
    expect(document.querySelector(".db-card-swipe-ghost")).toBeNull();

    // Dragging downward (wrong direction) neither commits nor fires tap.
    await act(async () => {
      button.dispatchEvent(
        new PointerEvent("pointerdown", {
          bubbles: true,
          isPrimary: true,
          button: 0,
          pointerId: 3,
          clientX: 100,
          clientY: 200,
        }),
      );
      button.dispatchEvent(
        new PointerEvent("pointermove", {
          bubbles: true,
          isPrimary: true,
          button: 0,
          pointerId: 3,
          clientX: 100,
          clientY: 260,
        }),
      );
      button.dispatchEvent(
        new PointerEvent("pointerup", {
          bubbles: true,
          isPrimary: true,
          button: 0,
          pointerId: 3,
          clientX: 100,
          clientY: 260,
        }),
      );
      button.dispatchEvent(
        new MouseEvent("click", { bubbles: true, detail: 1 }),
      );
    });
    expect(onCommit).toHaveBeenCalledTimes(1);
    expect(onTap).toHaveBeenCalledTimes(1);

    // Browser pointercancel clears an in-flight swipe ghost cleanly without committing.
    await act(async () => {
      button.dispatchEvent(
        new PointerEvent("pointerdown", {
          bubbles: true,
          isPrimary: true,
          button: 0,
          pointerId: 4,
          clientX: 100,
          clientY: 200,
        }),
      );
      button.dispatchEvent(
        new PointerEvent("pointermove", {
          bubbles: true,
          isPrimary: true,
          button: 0,
          pointerId: 4,
          clientX: 100,
          clientY: 140,
        }),
      );
    });
    expect(document.querySelector(".db-card-swipe-ghost")).not.toBeNull();
    await act(async () => {
      button.dispatchEvent(
        new PointerEvent("pointercancel", {
          bubbles: true,
          pointerId: 4,
        }),
      );
    });
    expect(document.querySelector(".db-card-swipe-ghost")).toBeNull();
    expect(onCommit).toHaveBeenCalledTimes(1);
  } finally {
    act(() => root.unmount());
    host.remove();
  }
});
