import { GlobalRegistrator } from "@happy-dom/global-registrator";
import type {
  InteractionDescriptor,
  SourceSnapshot,
} from "@dreamboard-games/sdk";
import { createTestSource, localSource } from "@dreamboard-games/sdk/testing";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterAll, beforeAll, expect, onTestFinished, test, vi } from "vitest";

beforeAll(() => {
  GlobalRegistrator.register();
  Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
});
afterAll(() => GlobalRegistrator.unregister());

function action(id: string, label: string): InteractionDescriptor {
  return {
    kind: "action",
    phaseName: "turn",
    interactionKey: `turn.${id}`,
    interactionId: id,
    label,
    inputs: [],
    commit: { mode: "manual" },
    availability: { status: "available" },
  };
}

const play: InteractionDescriptor = {
  ...action("play", "Play"),
  inputs: [
    {
      key: "card",
      kind: "card",
      domain: {
        type: "cardTarget",
        targetKind: "card",
        zoneIds: ["hand"],
        projection: "resolved",
        eligibleTargets: ["ace", "king"],
      },
    },
  ],
};
const initial: SourceSnapshot = {
  me: "alice",
  players: [{ playerId: "alice", displayName: "Alice" }],
  version: 1,
  frame: {
    players: ["alice"],
    events: [],
    view: {},
    flow: {
      currentPhase: "turn",
      activePlayers: ["alice"],
      simultaneousPhase: null,
    },
    availableInteractions: [
      action("roll", "Roll"),
      action("pass", "Pass"),
      play,
    ],
    zones: {
      hand: {
        alice: {
          tiles: [],
          cardIds: ["ace", "king"],
          cardViewsById: {
            ace: { id: "ace", cardType: "pip", properties: {} },
            king: { id: "king", cardType: "pip", properties: {} },
          },
          cardBacksById: {},
          playableByCardId: { ace: [play], king: [play] },
        },
      },
    },
  },
};

async function mount(
  mode: "staged" | "hide-pass" | "rebind" | "default" = "default",
) {
  const { createTable, TableStage, ActionDock } = await import("../index");
  const {
    GameProvider,
    useGame,
    useActionPreview,
    Actions,
    Dice,
    Die,
    CardControl,
  } = createTable<unknown, string>();
  const source = createTestSource(initial);
  const host = document.createElement("div");
  document.body.append(host);
  const root = createRoot(host);
  const toggle = vi.fn();
  const error = vi.fn();
  function Controls() {
    const game = useGame();
    const preview = useActionPreview();
    const rolled = game.version === 2;
    const rebound = mode === "rebind" && game.request;
    if (mode === "staged") {
      return (
        <TableStage footer={<ActionDock prompt="Choose" inspectLabel={null} />}>
          <CardControl
            cardId="ace"
            drag={false}
            renderCard={(card) => card.id}
          />
          <Actions interaction="turn.pass" />
          <Actions interaction="turn.roll" />
          <Actions interaction="turn.play" />
        </TableStage>
      );
    }
    return (
      <>
        <Die
          interaction="turn.roll"
          label="Single"
          value={rolled ? 4 : null}
          rollKey={game.version ?? undefined}
        />
        {["left", "right"].map((id) => (
          <Dice
            key={id}
            id={id}
            interaction={rebound ? "turn.pass" : "turn.roll"}
            rollKey={game.version ?? undefined}
            dice={[
              { id: "a", label: "A", value: rolled ? 4 : 1 },
              { id: "b", label: "B", value: rolled ? 3 : 2 },
              { id: "held", label: "Held", value: 6, locked: true },
            ]}
          />
        ))}
        <Dice
          id="locked"
          interaction="turn.roll"
          dice={[{ id: "held", label: "Held", value: 4, locked: true }]}
        />
        <Dice
          id="toggle"
          interaction="turn.roll"
          dice={[{ id: "c", label: "C", value: 3, locked: true }]}
          onToggleDie={toggle}
        />
        <Actions interaction="turn.roll" className="roll" />
        <Actions
          interaction={game.request ? "turn.pass" : "turn.roll"}
          className="rebound"
        />
        {(mode !== "hide-pass" || !game.request) && (
          <Actions interaction="turn.pass" className="pass" />
        )}
        <Actions interaction="turn.pass" className="duplicate" />
        <Actions interaction="turn.play" className="play" />
        <button
          id="manual"
          onClick={game.interactions.get("turn.roll").getSubmitHandler({})}
        >
          Manual
        </button>
        {(mode === "rebind" ? ["ace"] : ["ace", "king"]).map((cardId) => (
          <CardControl
            key={cardId}
            cardId={rebound ? "king" : cardId}
            tapMode="instant"
            onChooseAction={
              cardId === "king"
                ? (route) =>
                    preview.getSubmitHandler(route, { card: cardId }, cardId)()
                : undefined
            }
            drag={false}
            renderCard={(card) => card.id}
          />
        ))}
        {preview.active && <span className="custom">{preview.active}</span>}
      </>
    );
  }
  onTestFinished(async () => {
    await act(async () => root.unmount());
    source.dispose();
    host.remove();
  });
  await act(async () =>
    root.render(
      <GameProvider source={source} onError={error}>
        <Controls />
      </GameProvider>,
    ),
  );
  const button = (selector: string) =>
    host.querySelector<HTMLButtonElement>(selector)!;
  const click = (selector: string) => act(async () => button(selector).click());
  return { source, host, button, click, toggle, error };
}

const pending = '[data-pending-roll="true"]';
const advance = (ms: number) =>
  act(async () => {
    await vi.advanceTimersByTimeAsync(ms);
  });

test("a fast move never shows the submit status and a slow one does", async () => {
  vi.useFakeTimers();
  onTestFinished(() => void vi.useRealTimers());
  const { host, source, click } = await mount();
  const status = () => host.querySelector("[role=status]")?.textContent;
  await click("#manual");
  await advance(299);
  expect(status()).toBeUndefined();
  await act(async () => source.submissions[0].resolve({ accepted: true }));
  await advance(2000);
  expect(status()).toBeUndefined();

  // The next move gets its own delay.
  await click("#manual");
  await advance(299);
  expect(status()).toBeUndefined();
  await advance(1);
  expect(status()).toBe("Submitting…");
  await advance(1200);
  expect(status()).toBe("Waiting for confirmation…");
  await act(async () => source.submissions[1].resolve({ accepted: true }));
  expect(status()).toBeUndefined();
});

test("a bound pool previews just its unlocked dice, then settles without replaying the toss", async () => {
  const { source, host, click } = await mount();
  await click("#left button");
  expect(source.submissions).toMatchObject([
    { interactionId: "roll", params: {} },
  ]);
  expect(host.querySelectorAll(pending)).toHaveLength(2);
  expect(
    host.querySelectorAll(
      `#left ${pending}[aria-busy=true]:not([data-locked])`,
    ),
  ).toHaveLength(2);
  await act(async () => {
    await new Promise(requestAnimationFrame);
  });
  const causedBy = source.store.get().request!.clientActionId;
  await act(async () => source.emit({ ...initial, version: 2, causedBy }));
  expect(host.querySelectorAll(pending)).toHaveLength(0);
  expect(host.querySelector("#left [data-rolling]")).toBeNull();
  expect(host.querySelector("#left button")?.getAttribute("aria-label")).toBe(
    "A: 4",
  );
  await act(async () => source.submissions[0].resolve({ accepted: true }));
  expect(host.querySelector("#left [data-rolling]")).toBeNull();
  expect(host.querySelectorAll(pending)).toHaveLength(0);
});

test("a fully locked pool cannot submit but a locked toggle can still be released", async () => {
  const { source, button, click, toggle } = await mount();
  expect(button("#locked button").disabled).toBe(true);
  await click("#locked button");
  await click("#toggle button");
  expect(toggle).toHaveBeenCalledWith("c");
  expect(source.submissions).toHaveLength(0);
});

test("rebinding the same button to another action releases feedback to the fallback", async () => {
  vi.useFakeTimers();
  onTestFinished(() => void vi.useRealTimers());
  const { source, host, button, click } = await mount();
  await click(".rebound button");
  expect(source.submissions).toMatchObject([{ interactionId: "roll" }]);
  expect(button(".rebound button").textContent).toBe("Pass");
  expect(button(".rebound button").getAttribute("aria-busy")).not.toBe("true");
  await advance(300);
  expect(host.querySelector("[role=status]")?.textContent).toBe("Submitting…");
  await act(async () => source.submissions[0].resolve({ accepted: true }));
  expect(host.textContent).not.toContain("Submitting…");
});

test("rebinding a pool does not tumble dice for the replacement action", async () => {
  vi.useFakeTimers();
  onTestFinished(() => void vi.useRealTimers());
  const { source, host, click, button } = await mount("rebind");
  await click("#left button");
  expect(source.submissions).toMatchObject([{ interactionId: "roll" }]);
  expect(button("#left button").getAttribute("data-interaction")).toBe(
    "turn.pass",
  );
  expect(host.querySelector(pending)).toBeNull();
  await advance(300);
  expect(host.querySelector("[role=status]")?.textContent).toBe("Submitting…");
  await act(async () => source.submissions[0].resolve({ accepted: true }));
  expect(host.textContent).not.toContain("Submitting…");
});

test("replacing a tapped card in the same slot leaves the new card idle", async () => {
  vi.useFakeTimers();
  onTestFinished(() => void vi.useRealTimers());
  const { source, host, click, button } = await mount("rebind");
  await click("[data-card=ace]");
  expect(source.submissions).toMatchObject([
    { interactionId: "play", params: { card: "ace" } },
  ]);
  expect(button("[data-card=king]").getAttribute("aria-busy")).not.toBe("true");
  expect(host.querySelector("[data-pending-tap]")).toBeNull();
  await advance(300);
  expect(host.querySelector("[role=status]")?.textContent).toBe("Submitting…");
  await act(async () => source.submissions[0].resolve({ accepted: true }));
  expect(host.textContent).not.toContain("Submitting…");
});

test("a custom card submit keeps its typed intent and has no automatic second owner", async () => {
  vi.useFakeTimers();
  onTestFinished(() => void vi.useRealTimers());
  const { source, host, click } = await mount();
  await click("[data-card=king]");
  expect(source.submissions).toMatchObject([
    { interactionId: "play", params: { card: "king" } },
  ]);
  expect(host.querySelector(".custom")?.textContent).toBe("king");
  await advance(300);
  expect(host.querySelector("[data-pending-tap], [role=status]")).toBeNull();
  await act(async () => source.submissions[0].resolve({ accepted: true }));
  expect(host.querySelector(".custom")).toBeNull();
});

test("a rejected bound die clears only its own preview and reports the error", async () => {
  const { source, host, button, click, error } = await mount();
  await click(".db-die");
  expect(host.querySelectorAll(pending)).toHaveLength(1);
  expect(button(".db-die").getAttribute("aria-busy")).toBe("true");
  await act(async () =>
    source.submissions[0].resolve({ accepted: false, errorCode: "rejected" }),
  );
  expect(error).toHaveBeenCalledTimes(1);
  expect(host.querySelectorAll(`${pending}, [data-rolling]`)).toHaveLength(0);
  expect(button(".db-die").disabled).toBe(false);
});

test("selection is local and a slow pass changes only the initiating action label", async () => {
  vi.useFakeTimers();
  onTestFinished(() => void vi.useRealTimers());
  const { source, host, button, click, toggle } = await mount();
  await click("#toggle button");
  expect(toggle).toHaveBeenCalledWith("c");
  expect(source.submissions).toHaveLength(0);
  expect(host.querySelector(pending)).toBeNull();
  await click(".pass button");
  expect(source.submissions).toMatchObject([{ interactionId: "pass" }]);
  expect(button(".pass button").getAttribute("aria-busy")).toBe("true");
  expect(button(".pass button").disabled).toBe(true);
  await advance(299);
  expect(button(".pass button").textContent).toBe("Pass");
  await advance(1);
  expect(button(".pass button").textContent).toBe("Submitting…");
  expect(button(".roll button").textContent).toBe("Roll");
  expect(button(".duplicate button").textContent).toBe("Pass");
  expect(button(".roll button").disabled).toBe(true);
  expect(host.querySelector(pending)).toBeNull();
  await act(async () => source.submissions[0].resolve({ accepted: true }));
  expect(button(".pass button").textContent).toBe("Pass");
});

test("a fast pass is blocked from repeating but never changes its label", async () => {
  vi.useFakeTimers();
  onTestFinished(() => void vi.useRealTimers());
  const { source, button, click } = await mount();
  await click(".pass button");
  await click(".pass button");
  expect(source.submissions).toHaveLength(1);
  await advance(299);
  await act(async () => source.submissions[0].resolve({ accepted: true }));
  await advance(2000);
  expect(button(".pass button").textContent).toBe("Pass");
  expect(button(".pass button").disabled).toBe(false);
});

test("a manual submit gets one fallback and cannot claim any bound die", async () => {
  vi.useFakeTimers();
  onTestFinished(() => void vi.useRealTimers());
  const { host, source, click } = await mount();
  await click("#manual");
  expect(source.submissions).toMatchObject([{ interactionId: "roll" }]);
  expect(host.querySelector(pending)).toBeNull();
  await advance(300);
  expect(host.querySelectorAll('[role="status"]')).toHaveLength(1);
  expect(host.querySelector('[role="status"]')?.textContent).toBe(
    "Submitting…",
  );
  await act(async () => source.submissions[0].resolve({ accepted: true }));
  expect(host.textContent).not.toContain("Submitting…");
});

test("an instant card tap marks one existing card and clears on rejection", async () => {
  const { host, source, click, button } = await mount();
  await click("[data-card=ace]");
  expect(source.submissions).toMatchObject([
    { interactionId: "play", params: { card: "ace" } },
  ]);
  expect(host.querySelectorAll("[data-card=ace]")).toHaveLength(1);
  expect(button("[data-card=ace]").getAttribute("aria-busy")).toBe("true");
  expect(button("[data-card=king]").getAttribute("aria-busy")).not.toBe("true");
  expect(host.querySelector(pending)).toBeNull();
  await act(async () =>
    source.submissions[0].resolve({ accepted: false, errorCode: "rejected" }),
  );
  expect(button("[data-card=ace]").getAttribute("aria-busy")).not.toBe("true");
});

test("a disappeared initiator hands off to the fallback, never its duplicate", async () => {
  vi.useFakeTimers();
  onTestFinished(() => void vi.useRealTimers());
  const { host, source, button, click } = await mount("hide-pass");
  await click(".pass button");
  expect(host.querySelector(".pass")).toBeNull();
  expect(button(".duplicate button").textContent).toBe("Pass");
  await advance(300);
  expect(host.querySelector('[role="status"]')?.textContent).toBe(
    "Submitting…",
  );
  await act(async () => source.submissions[0].resolve({ accepted: true }));
  expect(host.textContent).not.toContain("Submitting…");
});

test("staging a card is local and the dock stays busy after its submit button disappears", async () => {
  vi.useFakeTimers();
  onTestFinished(() => void vi.useRealTimers());
  const { host, click, source } = await mount("staged");
  await click("[data-card=ace]");
  expect(source.submissions).toHaveLength(0);
  expect(host.querySelector("[aria-busy=true]")).toBeNull();
  await click("footer button");
  expect(source.submissions).toMatchObject([
    { interactionId: "play", params: { card: "ace" } },
  ]);
  expect(host.querySelector("footer button")).toBeNull();
  await advance(299);
  expect(host.querySelector("footer [role=status]")?.textContent).toBe(
    "Choose",
  );
  await advance(1);
  expect(host.querySelector("footer [role=status]")?.textContent).toBe(
    "Submitting…",
  );
  expect(host.textContent?.match(/Submitting…/g)).toHaveLength(1);
  await act(async () => source.submissions[0].resolve({ accepted: true }));
  expect(host.querySelector("footer [role=status]")?.textContent).toBe(
    "Choose",
  );
});

test("the dock prompt does not change for a fast move", async () => {
  vi.useFakeTimers();
  onTestFinished(() => void vi.useRealTimers());
  const { host, click, source } = await mount("staged");
  await click("[data-card=ace]");
  await click("footer button");
  await advance(299);
  await act(async () => source.submissions[0].resolve({ accepted: true }));
  await advance(2000);
  expect(host.querySelector("footer [role=status]")?.textContent).toBe(
    "Choose",
  );
});

test.each(["manual", "autoWhenReady"] as const)(
  "BoardTargets in %s mode only marks a submitted space",
  async (mode) => {
    const { triHexGame } = await import("../../stories/tri-hex-game");
    const { createTable } = await import("../index");
    const { GameProvider, BoardTargets } = createTable<typeof triHexGame>();
    // Reuse the real projected geometry, holding the resulting command in the test source.
    const local = await localSource(triHexGame, { players: 1, seed: 17 });
    const snapshot = local.inspect();
    local.dispose();
    const [choose] = snapshot.frame.availableInteractions;
    const source = createTestSource({
      ...snapshot,
      frame: {
        ...snapshot.frame,
        availableInteractions: [{ ...choose, commit: { mode } }],
      },
    });
    const host = document.createElement("div");
    document.body.append(host);
    const root = createRoot(host);
    onTestFinished(async () => {
      await act(async () => root.unmount());
      source.dispose();
      host.remove();
    });
    await act(async () =>
      root.render(
        <GameProvider source={source}>
          <BoardTargets boardId="map" />
        </GameProvider>,
      ),
    );
    const spaces = host.querySelectorAll<SVGGElement>('[data-input="space"]');
    expect(spaces.length).toBeGreaterThan(1);
    const id = spaces[1].getAttribute("data-value");
    await act(async () => {
      spaces[1].dispatchEvent(new MouseEvent("click", { bubbles: true }));
    });
    if (mode === "manual") {
      expect(source.submissions).toHaveLength(0);
      expect(spaces[1].getAttribute("aria-pressed")).toBe("true");
      expect(host.querySelector("[aria-busy=true]")).toBeNull();
    } else {
      expect(source.submissions).toMatchObject([
        { interactionId: choose.interactionId, params: { space: id } },
      ]);
      expect(host.querySelectorAll("[data-pending-target]")).toHaveLength(1);
      expect(spaces[1].getAttribute("aria-busy")).toBe("true");
      await act(async () => source.submissions[0].resolve({ accepted: true }));
      expect(host.querySelector("[data-pending-target]")).toBeNull();
    }
  },
);
