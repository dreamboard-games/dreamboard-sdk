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

function stageSource() {
  return createTestSource({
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
}

test("only a docked header requests host corners and authored policies take precedence", async () => {
  const { createTable, TableStage } = await import("./index");
  const { GameProvider } = createTable<unknown>();
  const source = stageSource();
  const root = createRoot(document.createElement("div"));
  const html = document.documentElement;
  const show = (layout: "docked" | "full-bleed", header: boolean) =>
    act(async () =>
      root.render(
        <GameProvider source={source}>
          <TableStage layout={layout} top={header && <button>Rules</button>}>
            Table
          </TableStage>
        </GameProvider>,
      ),
    );
  const corners = () => html.hasAttribute("data-db-stage-corners");
  try {
    await show("docked", false);
    expect(corners()).toBe(false);
    await show("docked", true);
    expect(corners()).toBe(true);
    await show("full-bleed", true);
    expect(corners()).toBe(false);
    for (const policy of ["corners", "row"]) {
      html.style.setProperty("--db-host-controls", policy);
      await show("docked", true);
      expect(corners()).toBe(false);
      await show("docked", false);
      expect(html.style.getPropertyValue("--db-host-controls")).toBe(policy);
    }
    html.style.removeProperty("--db-host-controls");
    await show("docked", true);
    expect(corners()).toBe(true);
  } finally {
    act(() => root.unmount());
    html.style.removeProperty("--db-host-controls");
  }
  expect(corners()).toBe(false);
});

test("TutorialOverlay and RuleSheet share refcounted host corners and single-chapter step dots", async () => {
  const { createTable, RuleSheet, TableStage, TutorialOverlay } =
    await import("./index");
  const { defineTutorial } = await import("@dreamboard-games/sdk");
  const { GameProvider } = createTable<unknown>();
  const source = stageSource();
  const lesson = defineTutorial({
    title: "Quickstart",
    chapters: [
      {
        id: "first-turn",
        title: "First turn",
        setup: { players: 2, learnerSeat: 1, seed: 1, actions: [] },
        steps: [
          {
            kind: "explain",
            prompts: [{ text: "Step one" }],
          },
          {
            kind: "explain",
            prompts: [{ text: "Step two" }],
          },
          {
            kind: "explain",
            prompts: [{ text: "Step three" }],
          },
        ],
      },
    ],
  });
  const host = document.createElement("div");
  document.body.append(host);
  const root = createRoot(host);
  const html = document.documentElement;
  const corners = () => html.hasAttribute("data-db-stage-corners");
  try {
    // RuleSheet requests corners on its own.
    await act(async () =>
      root.render(<RuleSheet title="Rules">Body</RuleSheet>),
    );
    expect(corners()).toBe(true);

    // TutorialOverlay + docked TableStage share a refcount so dropping the header keeps corners alive.
    await act(async () =>
      root.render(
        <GameProvider source={source}>
          <TableStage layout="docked" top={<span>Header</span>}>
            <TutorialOverlay
              lesson={lesson}
              progress={{
                chapterIndex: 0,
                stepIndex: 1,
                complete: false,
                canGoBack: true,
              }}
              onNext={() => {}}
              onPrev={() => {}}
              onExit={() => {}}
              onReplay={() => {}}
            />
          </TableStage>
        </GameProvider>,
      ),
    );
    expect(corners()).toBe(true);
    const dots = host.querySelector(".db-tutorial-chapter-dots");
    expect(dots?.getAttribute("aria-label")).toBe("Step 2 of 3");
    const states = Array.from(host.querySelectorAll(".db-tutorial-dot")).map(
      (dot) => dot.getAttribute("data-state"),
    );
    expect(states).toEqual(["done", "active", "upcoming"]);

    // Switching TableStage to full-bleed releases TableStage's claim, while TutorialOverlay keeps corners.
    await act(async () =>
      root.render(
        <GameProvider source={source}>
          <TableStage layout="full-bleed">
            <TutorialOverlay
              lesson={lesson}
              progress={{
                chapterIndex: 0,
                stepIndex: 1,
                complete: false,
                canGoBack: true,
              }}
              onNext={() => {}}
              onPrev={() => {}}
              onExit={() => {}}
              onReplay={() => {}}
            />
          </TableStage>
        </GameProvider>,
      ),
    );
    expect(corners()).toBe(true);
  } finally {
    act(() => root.unmount());
    host.remove();
  }
  expect(corners()).toBe(false);
});

test("a quiet follow-up frame lets the running moment finish on the live board", async () => {
  vi.useFakeTimers();
  const { createTable, usePresentation } = await import("./index");
  const { GameProvider } = createTable<unknown>();
  const source = stageSource();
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

test("a blocking ribbon locks full-bleed controls until dismissed", async () => {
  vi.useFakeTimers();
  const { createTable, usePresentation, StageBanner, TableStage } =
    await import("./index");
  const { GameProvider } = createTable<unknown>();
  const source = stageSource();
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
    return (
      <TableStage
        layout="full-bleed"
        top={<button type="button">Top</button>}
        hand={<button type="button">Hand</button>}
        footer={<button type="button">Footer</button>}
        presentationKey={beat?.id}
        overlay={
          beat?.banner && (
            <StageBanner
              {...beat.banner}
              variant="ribbon"
              canSkip={canSkip}
              dismissLabel="Tap to continue"
              onSkip={dismiss}
            />
          )
        }
      >
        <button type="button">Arena</button>
      </TableStage>
    );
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
    expect(host.querySelectorAll(".db-stage-hud[inert]")).toHaveLength(0);
    await show(2);
    expect(host.querySelectorAll(".db-stage-hud[inert]")).toHaveLength(2);
    const button = host.querySelector<HTMLButtonElement>(
      '.db-stage-banner[data-variant="ribbon"]',
    );
    expect(button).not.toBeNull();
    expect(button?.closest("[inert]")).toBeNull();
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
    expect(host.querySelectorAll(".db-stage-hud[inert]")).toHaveLength(0);
  } finally {
    act(() => root.unmount());
    host.remove();
    vi.useRealTimers();
  }
});

test.each(["finishes", "unmounts", "changes sources"] as const)(
  "usePresentation holds the previous phase and releases the source when it %s",
  async (ending) => {
    vi.useFakeTimers();
    const { createTable, usePresentation } = await import("./index");
    const { GameProvider } = createTable<unknown>();
    const frame = (version: number, currentPhase: string) => ({
      me: "alice",
      players: [{ playerId: "alice", displayName: "Alice" }],
      version,
      frame: {
        players: ["alice"],
        events: [],
        view: {},
        flow: {
          currentPhase,
          activePlayers: ["alice"],
          simultaneousPhase: null,
        },
        availableInteractions: [],
        zones: {},
      },
    });
    const test = createTestSource(frame(1, "draft"));
    const reportPresentation = vi.fn();
    const source = {
      ...test,
      reportPresentation,
    };
    // The last pick lands on the draft screen; only then does the race screen open.
    const plan = (
      previous: number,
      next: number,
    ): PresentationBeat<number>[] =>
      next === 2
        ? [
            { id: "pick", view: next, durationMs: 500 },
            { id: "intro", view: next, durationMs: 300, phase: "race" },
          ]
        : [];
    const seen: { phase: string | null; busy: boolean; beat: string | null }[] =
      [];
    function Probe({ version }: { version: number }) {
      const { phase, busy, beat } = usePresentation(
        version,
        version,
        "alice",
        plan,
      );
      seen.push({ phase, busy, beat: beat?.id ?? null });
      return null;
    }
    const host = document.createElement("div");
    document.body.append(host);
    const root = createRoot(host);
    const show = (
      version: number,
      currentSource: typeof test = source,
      mounted = true,
    ) =>
      act(async () =>
        root.render(
          <GameProvider source={currentSource}>
            {mounted && <Probe version={version} />}
          </GameProvider>,
        ),
      );
    try {
      await show(1);
      expect(seen.at(-1)).toEqual({ phase: "draft", busy: false, beat: null });
      expect(reportPresentation).toHaveBeenLastCalledWith({
        version: 1,
        busy: false,
      });
      await act(async () => test.emit(frame(2, "race")));
      await show(2);
      expect(seen.at(-1)).toEqual({ phase: "draft", busy: true, beat: "pick" });
      expect(reportPresentation).toHaveBeenLastCalledWith({
        version: 2,
        busy: true,
      });
      if (ending === "unmounts" || ending === "changes sources") {
        if (ending === "unmounts") await show(2, source, false);
        else await show(2, createTestSource(frame(2, "race")));
        expect(reportPresentation).toHaveBeenLastCalledWith(null);
        return;
      }
      await act(async () => vi.advanceTimersByTime(500));
      expect(seen.at(-1)).toEqual({ phase: "race", busy: true, beat: "intro" });
      await act(async () => vi.advanceTimersByTime(300));
      expect(seen.at(-1)).toEqual({ phase: "race", busy: false, beat: null });
      expect(reportPresentation).toHaveBeenLastCalledWith({
        version: 2,
        busy: false,
      });
    } finally {
      act(() => root.unmount());
      host.remove();
      vi.useRealTimers();
    }
  },
);

test("usePresentation holds activePlayers and isMyTurn during turn-handoff beats", async () => {
  vi.useFakeTimers();
  const { createTable, usePresentation } = await import("./index");
  const { GameProvider } = createTable<unknown>();
  const frame = (
    version: number,
    currentPhase: string,
    activePlayers: readonly string[],
  ) => ({
    me: "alice",
    players: [
      { playerId: "alice", displayName: "Alice" },
      { playerId: "bob", displayName: "Bob" },
    ],
    version,
    frame: {
      players: ["alice", "bob"],
      events: [],
      view: { version },
      flow: {
        currentPhase,
        activePlayers: [...activePlayers],
        simultaneousPhase: null,
      },
      availableInteractions: [],
      zones: {},
    },
  });
  const source = createTestSource(frame(1, "move", ["bob"]));
  const plan = (
    _previous: { version: number },
    next: { version: number },
  ): PresentationBeat<{ version: number }>[] =>
    next.version === 2 ? [{ id: "bob-step", view: next, durationMs: 400 }] : [];
  const seen: {
    phase: string | null;
    activePlayers: readonly string[];
    isMyTurn: boolean;
    beat: string | null;
  }[] = [];
  function Probe({ version }: { version: number }) {
    const view = { version };
    const { phase, activePlayers, isMyTurn, beat } = usePresentation(
      view,
      version,
      "alice",
      plan,
    );
    seen.push({ phase, activePlayers, isMyTurn, beat: beat?.id ?? null });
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
    expect(seen.at(-1)).toEqual({
      phase: "move",
      activePlayers: ["bob"],
      isMyTurn: false,
      beat: null,
    });

    // Bob commits the final step and the live turn hands off to Alice in phase "roll".
    // While Bob's animation beat plays, phase, activePlayers, and isMyTurn all stay held on Bob.
    await act(async () => source.emit(frame(2, "roll", ["alice"])));
    await show(2);
    expect(seen.at(-1)).toEqual({
      phase: "move",
      activePlayers: ["bob"],
      isMyTurn: false,
      beat: "bob-step",
    });

    // Once Bob's beat finishes, phase, activePlayers, and isMyTurn update together.
    await act(async () => vi.advanceTimersByTime(400));
    expect(seen.at(-1)).toEqual({
      phase: "roll",
      activePlayers: ["alice"],
      isMyTurn: true,
      beat: null,
    });
  } finally {
    act(() => root.unmount());
    host.remove();
    vi.useRealTimers();
  }
});

test("TableStage layout='board' renders bounded board shell, pinned hearth, and table-surface sheets", async () => {
  const { createTable, RuleSheet, TableSheet, TableStage } =
    await import("./index");
  const { GameProvider } = createTable<unknown>();
  const source = stageSource();
  const host = document.createElement("div");
  document.body.append(host);
  const root = createRoot(host);
  try {
    await act(async () => {
      root.render(
        <GameProvider source={source}>
          <TableStage
            layout="board"
            sheetSurface="table"
            top={<span>Compact Clans</span>}
            sideRail={<div>Full Standings</div>}
            footer={<button type="button">Roll 2 Dice</button>}
            overlay={
              <TableSheet open title="Rules" surface="table">
                <RuleSheet title="Guide" surface="table">
                  Body
                </RuleSheet>
              </TableSheet>
            }
          >
            <div>Board Canvas</div>
          </TableStage>
        </GameProvider>,
      );
    });

    expect(
      host.querySelector('.db-table-stage[data-layout="board"]'),
    ).not.toBeNull();
    expect(host.querySelector(".db-board-sidebar-body")?.textContent).toContain(
      "Full Standings",
    );
    expect(host.querySelector(".db-board-hearth")?.textContent).toContain(
      "Roll 2 Dice",
    );
    expect(
      document.body.querySelector('.db-stage-sheet[data-surface="table"]'),
    ).not.toBeNull();
    expect(
      document.body.querySelector('.db-rule-sheet[data-surface="table"]'),
    ).not.toBeNull();
  } finally {
    await act(async () => root.unmount());
    host.remove();
  }
});
