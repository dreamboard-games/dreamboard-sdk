import { GlobalRegistrator } from "@happy-dom/global-registrator";
import { createTestSource } from "@dreamboard-games/sdk/testing";
import type { PresentationBeat } from "@dreamboard-games/sdk";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterAll, beforeAll, expect, test, vi } from "vitest";

beforeAll(() => {
  GlobalRegistrator.register();
  Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
});
afterAll(() => GlobalRegistrator.unregister());

test("a quiet follow-up frame lets the running moment finish on the live board", async () => {
  vi.useFakeTimers();
  const { createTable, usePresentation } = await import("./index");
  const { GameProvider } = createTable<unknown>();
  const source = createTestSource({
    me: "alice",
    players: [{ playerId: "alice", displayName: "Alice" }],
    version: 1,
    frame: {
      players: ["alice"],
      events: [],
      view: {},
      flow: {
        currentPhase: "play",
        activePlayers: ["alice"],
        simultaneousPhase: null,
      },
      availableInteractions: [],
      zones: {},
    },
  });
  // Only the step into trick 2 is a moment; trick 3 arrives while it plays.
  const plan = (previous: number, next: number): PresentationBeat<number>[] =>
    next === 2
      ? [{ id: "win", view: next, durationMs: 900, banner: { title: "Won" } }]
      : [];
  const seen: { view: number | null; beat: string | null }[] = [];
  function Probe({ version }: { version: number }) {
    const { view, beat } = usePresentation(version, version, "alice", plan);
    seen.push({ view, beat: beat?.id ?? null });
    return null;
  }
  const host = document.createElement("div");
  document.body.append(host);
  const root = createRoot(host);
  const show = (version: number) =>
    act(async () =>
      root.render(
        <GameProvider source={source}>
          <Probe version={version} />
        </GameProvider>,
      ),
    );
  try {
    await show(1);
    await show(2);
    expect(seen.at(-1)).toEqual({ view: 2, beat: "win" });
    await act(async () => vi.advanceTimersByTime(300));
    await show(3);
    expect(seen.at(-1)).toEqual({ view: 3, beat: "win" });
    await act(async () => vi.advanceTimersByTime(600));
    expect(seen.at(-1)).toEqual({ view: 3, beat: null });
  } finally {
    act(() => root.unmount());
    host.remove();
    vi.useRealTimers();
  }
});

test("StageBanner ribbon locks click-to-dismiss until minDurationMs elapses", async () => {
  vi.useFakeTimers();
  const { createTable, usePresentation, StageBanner } = await import("./index");
  const { GameProvider } = createTable<unknown>();
  const source = createTestSource({
    me: "alice",
    players: [{ playerId: "alice", displayName: "Alice" }],
    version: 1,
    frame: {
      players: ["alice"],
      events: [],
      view: {},
      flow: {
        currentPhase: "play",
        activePlayers: ["alice"],
        simultaneousPhase: null,
      },
      availableInteractions: [],
      zones: {},
    },
  });
  const plan = (_prev: number, next: number): PresentationBeat<number>[] =>
    next === 2
      ? [
          {
            id: "win",
            view: next,
            minDurationMs: 800,
            durationMs: 2500,
            blocking: true,
            banner: {
              eyebrow: "TRICK WON",
              title: "You took the trick",
              subtitle: "Trick 1",
              tone: "win",
            },
          },
        ]
      : [];
  function Probe({ version }: { version: number }) {
    const { beat, canSkip, dismiss } = usePresentation(
      version,
      version,
      "alice",
      plan,
    );
    return beat?.banner ? (
      <StageBanner
        {...beat.banner}
        variant="ribbon"
        canSkip={canSkip}
        dismissLabel="Tap to continue"
        onSkip={dismiss}
      />
    ) : null;
  }
  const host = document.createElement("div");
  document.body.append(host);
  const root = createRoot(host);
  const show = (version: number) =>
    act(async () =>
      root.render(
        <GameProvider source={source}>
          <Probe version={version} />
        </GameProvider>,
      ),
    );
  try {
    await show(1);
    await show(2);
    const button = host.querySelector<HTMLButtonElement>(
      '.db-stage-banner[data-variant="ribbon"]',
    );
    expect(button).not.toBeNull();
    expect(button?.dataset.canSkip).toBeUndefined();
    await act(async () => {
      button?.click();
    });
    expect(host.querySelector(".db-stage-banner")).not.toBeNull();

    await act(async () => vi.advanceTimersByTime(800));
    expect(button?.dataset.canSkip).toBe("true");
    await act(async () => {
      button?.click();
    });
    expect(host.querySelector(".db-stage-banner")).toBeNull();
  } finally {
    act(() => root.unmount());
    host.remove();
    vi.useRealTimers();
  }
});
