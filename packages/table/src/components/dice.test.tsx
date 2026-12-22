import { GlobalRegistrator } from "@happy-dom/global-registrator";
import { createTestSource } from "@dreamboard-games/sdk/testing";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterAll, afterEach, beforeAll, expect, test, vi } from "vitest";

beforeAll(() => {
  GlobalRegistrator.register();
  Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
});
afterAll(() => GlobalRegistrator.unregister());
afterEach(() => vi.useRealTimers());

test("Die renders custom polyhedral SVG silhouettes for d4, d6 pips, d8, d10, d12, and d20", async () => {
  const { Die } = await import("./dice");
  const host = document.createElement("div");
  document.body.append(host);
  const root = createRoot(host);
  try {
    await act(async () => {
      root.render(
        <>
          <Die value={3} sides={4} label="D4" />
          <Die value={5} sides={6} label="D6" />
          <Die value={7} sides={8} label="D8" />
          <Die value={9} sides={10} label="D10" />
          <Die value={11} sides={12} label="D12" />
          <Die value={20} sides={20} label="D20" />
          <Die value={null} sides={6} label="Idle" />
        </>,
      );
    });
    for (const shape of ["d4", "d6", "d8", "d10", "d12", "d20"]) {
      expect(host.querySelector(`[data-die-shape="${shape}"]`)).not.toBeNull();
    }
    const d6 = host.querySelector('[aria-label="D6: 5"]');
    expect(d6?.querySelectorAll(".db-die-pip").length).toBe(5);
    const idle = host.querySelector('[aria-label="Idle: ready (d6)"]');
    expect(idle?.getAttribute("data-ready")).toBe("true");
    expect(idle?.textContent).not.toContain("d6");
    expect(idle?.querySelectorAll(".db-die-pip").length).toBeGreaterThan(0);
  } finally {
    await act(async () => root.unmount());
    host.remove();
  }
});

test("Die animates on rollKey change and settles on the authoritative value", async () => {
  vi.useFakeTimers();
  const { Die } = await import("./dice");
  const host = document.createElement("div");
  document.body.append(host);
  const root = createRoot(host);
  try {
    await act(async () => {
      root.render(<Die value={null} sides={6} rollKey={0} label="Roll" />);
    });
    await act(async () => {
      root.render(<Die value={4} sides={6} rollKey={1} label="Roll" />);
    });
    const die = host.querySelector(".db-die");
    expect(die?.getAttribute("data-rolling")).toBe("true");

    await act(async () => {
      vi.advanceTimersByTime(800);
    });
    expect(die?.getAttribute("data-rolling")).toBeNull();
    expect(die?.querySelectorAll(".db-die-pip").length).toBe(4);
  } finally {
    await act(async () => root.unmount());
    host.remove();
  }
});

test.each([
  { name: "it is locked", rollKey: 1, value: 4, locked: true },
  { name: "its value changes", rollKey: 1, value: 5 },
  { name: "the roll key is cleared", rollKey: undefined, value: 4 },
  { name: "the next roll keeps it locked", rollKey: 2, value: 4, locked: true },
])("Die settles when $name during a tumble", async (update) => {
  vi.useFakeTimers();
  const { Die } = await import("./dice");
  const host = document.createElement("div");
  document.body.append(host);
  const root = createRoot(host);
  try {
    await act(async () => {
      root.render(<Die value={2} rollKey={0} label="Roll" />);
    });
    await act(async () => {
      root.render(<Die value={4} rollKey={1} label="Roll" />);
    });
    await act(async () => {
      vi.advanceTimersByTime(100);
    });
    const die = host.querySelector(".db-die");
    expect(die?.getAttribute("data-rolling")).toBe("true");

    await act(async () => {
      root.render(
        <Die
          value={update.value}
          rollKey={update.rollKey}
          locked={update.locked}
          label="Roll"
        />,
      );
    });
    expect(die?.getAttribute("data-rolling")).toBeNull();
    expect(die?.querySelectorAll(".db-die-pip")).toHaveLength(update.value);
    await act(async () => {
      vi.advanceTimersByTime(800);
    });
    expect(die?.querySelectorAll(".db-die-pip")).toHaveLength(update.value);
  } finally {
    await act(async () => root.unmount());
    host.remove();
  }
});

test("Dice supports legacy display props, per-die toggling, and bound interaction clicks", async () => {
  const { createTable } = await import("../index");
  const { GameProvider, Dice } = createTable<unknown>();
  const onToggle = vi.fn();
  const source = createTestSource({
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
        {
          kind: "action",
          phaseName: "turn",
          interactionKey: "turn.rollDie",
          interactionId: "turn.rollDie",
          label: "Roll",
          inputs: [],
          commit: { mode: "manual" },
          availability: { status: "available" },
        },
      ],
      zones: {},
    },
  });

  const host = document.createElement("div");
  document.body.append(host);
  const root = createRoot(host);
  try {
    await act(async () => {
      root.render(
        <GameProvider source={source}>
          <Dice
            dice={[
              { id: "a", value: 2, label: "Die A", locked: true },
              { id: "b", value: 6, label: "Die B" },
            ]}
            onToggleDie={onToggle}
          />
          <Dice
            dice={[{ id: "r", value: null, label: "Action Die", sides: 20 }]}
            interaction="turn.rollDie"
          />
        </GameProvider>,
      );
    });

    const toggleBtn = host.querySelector(
      'button[aria-label="Die A: 2"]',
    ) as HTMLButtonElement;
    expect(toggleBtn.getAttribute("data-locked")).toBe("true");
    await act(async () => toggleBtn.click());
    expect(onToggle).toHaveBeenCalledWith("a");

    const rollBtn = host.querySelector(
      'button[aria-label="Action Die: ready (d20)"]',
    ) as HTMLButtonElement;
    expect(rollBtn.disabled).toBe(false);
    await act(async () => rollBtn.click());
    expect(source.submissions).toHaveLength(1);
    expect(source.submissions[0]?.interactionId).toBe("turn.rollDie");
  } finally {
    await act(async () => root.unmount());
    host.remove();
  }
});

test("tactile d6 tumbles as a 6-face 3D cube on rollKey change, settles into a beveled face, and exposes spent/active states", async () => {
  vi.useFakeTimers();
  const { Dice } = await import("./dice");
  const host = document.createElement("div");
  document.body.append(host);
  const root = createRoot(host);
  try {
    await act(async () => {
      root.render(
        <Dice
          variant="tactile"
          rollKey={0}
          dice={[
            { id: "d1", value: null, label: "Die 1" },
            { id: "d2", value: null, label: "Die 2" },
          ]}
        />,
      );
    });
    expect(host.querySelectorAll(".db-die-bevel-shell")).toHaveLength(2);
    expect(host.querySelector(".db-die-cube")).toBeNull();
    const idleDice = host.querySelectorAll(".db-die");
    expect(idleDice[0]?.getAttribute("data-ready")).toBe("true");
    expect(idleDice[1]?.getAttribute("data-ready")).toBe("true");
    expect(idleDice[0]?.textContent).not.toContain("d6");
    expect(idleDice[1]?.textContent).not.toContain("d6");
    expect(idleDice[0]?.querySelectorAll(".db-die-pip")).toHaveLength(5);
    expect(idleDice[1]?.querySelectorAll(".db-die-pip")).toHaveLength(3);

    await act(async () => {
      root.render(
        <Dice
          variant="tactile"
          rollKey={1}
          dice={[
            { id: "d1", value: 1, label: "Die 1", active: true },
            { id: "d2", value: 5, label: "Die 2", spent: true },
          ]}
        />,
      );
    });

    const dice = host.querySelectorAll(".db-die");
    expect(dice[0]?.getAttribute("data-die-variant")).toBe("tactile");
    expect(dice[0]?.getAttribute("data-rolling")).toBe("true");
    expect(dice[0]?.getAttribute("data-active")).toBe("true");
    expect(dice[1]?.getAttribute("data-spent")).toBe("true");
    expect(host.querySelectorAll(".db-die-cube")).toHaveLength(2);
    expect(dice[0]?.querySelectorAll(".db-die-face")).toHaveLength(6);

    await act(async () => {
      vi.advanceTimersByTime(1200);
    });
    expect(dice[0]?.getAttribute("data-rolling")).toBeNull();
    expect(dice[1]?.getAttribute("data-rolling")).toBeNull();
    expect(host.querySelectorAll(".db-die-bevel-shell")).toHaveLength(2);
    expect(dice[0]?.querySelectorAll(".db-die-pip-one")).toHaveLength(1);
    expect(dice[1]?.querySelectorAll(".db-die-pip")).toHaveLength(5);
  } finally {
    await act(async () => root.unmount());
    host.remove();
  }
});

test("a tactile d6 settles on the supplied string instead of placeholder pips", async () => {
  vi.useFakeTimers();
  const { Die } = await import("./dice");
  const host = document.createElement("div");
  const root = createRoot(host);
  try {
    const show = (rollKey: number) =>
      act(async () => {
        root.render(
          <Die variant="tactile" value="6" label="Die" rollKey={rollKey} />,
        );
      });
    await show(0);
    await show(1);
    expect(host.querySelector(".db-die-cube")).not.toBeNull();
    await act(async () => vi.advanceTimersByTime(1150));
    expect(host.querySelector(".db-die")?.getAttribute("aria-label")).toBe(
      "Die: 6",
    );
    expect(host.querySelector(".db-die-bevel-face")?.textContent).toBe("6");
    expect(host.querySelector(".db-die-pip")).toBeNull();
  } finally {
    await act(async () => root.unmount());
  }
});

test.each(["classic", "tactile"] as const)(
  "%s d6 rolls continuously from a previous face and restarts on a new roll key",
  async (variant) => {
    vi.useFakeTimers();
    const { Die } = await import("./dice");
    const host = document.createElement("div");
    document.body.append(host);
    const root = createRoot(host);
    const show = (value: number, rollKey: number) =>
      act(async () => {
        root.render(
          <Die
            variant={variant}
            value={value}
            rollKey={rollKey}
            label="Roll"
          />,
        );
      });
    const readToss = () => {
      const style =
        host.querySelector<HTMLElement>(".db-die-cube-stage")!.style;
      return {
        height: -parseFloat(style.getPropertyValue("--db-die-height")) / 100,
        duration: parseFloat(style.getPropertyValue("--db-die-duration")),
      };
    };
    try {
      const tosses = [];
      await show(2, 0);
      for (const [key, value, previous] of [
        [1, 4, 2],
        [2, 3, 4],
        [3, 3, 3],
      ] as const) {
        const previousCube = host.querySelector(".db-die-cube");
        await show(value, key);
        const cube = host.querySelector<HTMLElement>(".db-die-cube")!;
        expect(cube).not.toBe(previousCube);
        tosses.push(readToss());
        const pips = Array.from(
          cube.querySelectorAll(".db-die-face"),
          (face) => face.querySelectorAll(".db-die-pip").length,
        );
        expect(pips[0]).toBe(value);
        expect([...pips].sort()).toEqual([1, 2, 3, 4, 5, 6]);
        for (const i of [0, 2, 4]) expect(pips[i] + pips[i + 1]).toBe(7);
        const launch = cube.querySelectorAll('.db-die-face[display="inline"]');
        expect(launch).toHaveLength(1);
        expect(launch[0].querySelectorAll(".db-die-pip")).toHaveLength(
          previous,
        );
        expect(cube.querySelector("clipPath path")?.getAttribute("d")).toBe(
          cube.querySelector(".db-die-body")?.getAttribute("d"),
        );
        await act(async () => {
          vi.advanceTimersByTime(200);
        });
        expect(host.querySelector(".db-die-cube")).toBe(cube);
      }
      // The last contact is followed by a grounded rock, then the static face.
      const lastDuration = tosses[2].duration;
      await act(async () => {
        vi.advanceTimersByTime(Math.round(lastDuration * 0.85) - 200);
      });
      expect(host.querySelector(".db-die-cube")).not.toBeNull();
      expect(host.querySelectorAll(".db-die-rest .db-die-pip")).toHaveLength(3);
      await act(async () => {
        vi.advanceTimersByTime(lastDuration - Math.round(lastDuration * 0.85));
      });
      expect(host.querySelector(".db-die-cube")).toBeNull();
      expect(host.querySelectorAll(".db-die-pip")).toHaveLength(3);

      // Flight time grows with the square root of height, even for rerolls.
      const [low, high] = tosses.slice(1).sort((a, b) => a.height - b.height);
      expect(high.height).toBeGreaterThan(low.height);
      expect(high.duration / low.duration).toBeCloseTo(
        Math.sqrt(high.height / low.height),
        2,
      );
      await show(6, 1);
      expect(readToss()).toEqual(tosses[0]);
    } finally {
      await act(async () => root.unmount());
      host.remove();
    }
  },
);

test.each(["classic", "tactile"] as const)(
  "%s polyhedra roll their own numbered faces and settle on the supplied result",
  async (variant) => {
    vi.useFakeTimers();
    const { Dice } = await import("./dice");
    const host = document.createElement("div");
    const root = createRoot(host);
    const shapes = [4, 8, 10, 12, 20];
    const show = (key: number) =>
      act(async () => {
        root.render(
          <Dice
            rollKey={key}
            variant={variant}
            dice={shapes.map((sides) => ({
              id: String(sides),
              label: "Die",
              sides,
              value: key ? sides : 2,
            }))}
          />,
        );
      });
    try {
      await show(0);
      await show(1);
      for (const sides of shapes) {
        const die = host.querySelector('[data-die-sides="' + sides + '"]')!;
        expect(die.getAttribute("aria-label")).toBe("Die: " + sides);
        const solid = die.querySelector(".db-die-cube-hop svg")!;
        expect(solid.getAttribute("data-die-shape")).toBe("d" + sides);
        const labels = Array.from(solid.querySelectorAll("text"), (item) =>
          Number(item.textContent),
        );
        expect(labels.sort((a, b) => a - b)).toEqual(
          Array.from({ length: sides }, (_, i) => i + 1),
        );
        expect(
          solid.querySelector('.db-die-face g[opacity="1"]')?.textContent,
        ).toBe("2");
      }
      await act(async () => vi.advanceTimersByTime(1300));
      expect(host.querySelector("[data-rolling]")).toBeNull();
      expect(
        Array.from(host.querySelectorAll("text"), (el) =>
          Number(el.textContent),
        ),
      ).toEqual(shapes);
    } finally {
      await act(async () => root.unmount());
    }
  },
);

test.each(["classic", "tactile"] as const)(
  "%s standard dice never render literal dN text when value is null",
  async (variant) => {
    const { Dice } = await import("./dice");
    const host = document.createElement("div");
    const root = createRoot(host);
    const shapes = [4, 6, 8, 10, 12, 20] as const;
    try {
      await act(async () => {
        root.render(
          <Dice
            variant={variant}
            dice={shapes.map((sides) => ({
              id: String(sides),
              label: `D${sides}`,
              sides,
              value: null,
            }))}
          />,
        );
      });
      for (const sides of shapes) {
        const die = host.querySelector(`[data-die-sides="${sides}"]`)!;
        expect(die.getAttribute("data-ready")).toBe("true");
        expect(die.getAttribute("aria-label")).toBe(
          `D${sides}: ready (d${sides})`,
        );
        expect(die.textContent).not.toContain(`d${sides}`);
        if (sides === 6) {
          expect(die.querySelectorAll(".db-die-pip").length).toBeGreaterThan(0);
        } else {
          const faceNumber = Number(die.querySelector("text")?.textContent);
          expect(faceNumber).toBeGreaterThanOrEqual(1);
          expect(faceNumber).toBeLessThanOrEqual(sides);
        }
      }
    } finally {
      await act(async () => root.unmount());
    }
  },
);
