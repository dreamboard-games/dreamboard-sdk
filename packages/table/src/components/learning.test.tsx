import { GlobalRegistrator } from "@happy-dom/global-registrator";
import { defineTutorial } from "@dreamboard-games/sdk";
import { act, StrictMode, useState } from "react";
import { createRoot } from "react-dom/client";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import type { TutorialVignetteProps } from "./learning";

beforeAll(() => {
  GlobalRegistrator.register();
  Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
});
afterAll(() => GlobalRegistrator.unregister());

const lesson = defineTutorial({
  title: "Learn Overtrick",
  chapters: [
    {
      id: "hook",
      title: "Play to win",
      setup: { players: 2, learnerSeat: 1, seed: 1 },
      steps: [
        {
          kind: "explain",
          vignette: "trick-loop",
          prompts: [
            { text: "First prompt text.", cue: "lead" },
            { text: "Second prompt text.", cue: "trump" },
          ],
        },
        {
          kind: "prompt",
          message: "Play the highlighted Blade card.",
          spotlight: "dock",
          action: {
            seat: 1,
            interactionId: "play",
            params: { cardId: "card-blade" },
          },
          wrongHint: "Play Blade to win this trick.",
        },
      ],
    },
    {
      id: "basics",
      title: "The basics of trick-taking",
      setup: { players: 2, learnerSeat: 1, seed: 2 },
      steps: [
        {
          kind: "explain",
          vignette: "trick-loop",
          prompts: [
            { text: "Follow the led suit.", cue: "follow" },
            { text: "Cut with trump.", cue: "trump" },
          ],
        },
        {
          kind: "explain",
          prompts: [{ text: "Notice all four cards on the table." }],
        },
      ],
    },
  ],
});

async function mount(node: React.ReactNode) {
  const host = document.createElement("div");
  document.body.append(host);
  const root = createRoot(host);
  await act(async () => {
    root.render(node);
  });
  return {
    host,
    async rerender(node: React.ReactNode) {
      await act(async () => root.render(node));
    },
    async unmount() {
      await act(async () => root.unmount());
      host.remove();
    },
  };
}

function findButton(host: HTMLElement, text: string | RegExp) {
  return [...host.querySelectorAll("button")].find((button) => {
    const label = (
      button.getAttribute("aria-label") ??
      button.textContent ??
      ""
    ).trim();
    return typeof text === "string" ? label === text : text.test(label);
  });
}

describe("TutorialOverlay", () => {
  it("completes typewriter on first tap and advances prompts on second tap", async () => {
    const { TutorialOverlay, TutorialVignetteStage } =
      await import("./learning");
    const SampleVignette = ({ cue, promptIndex }: TutorialVignetteProps) => (
      <TutorialVignetteStage label="Demo">
        <div data-testid="vignette-cue">{`${promptIndex}:${cue ?? ""}`}</div>
      </TutorialVignetteStage>
    );
    const onNext = vi.fn();
    const onPrev = vi.fn();
    const mounted = await mount(
      <TutorialOverlay
        lesson={lesson}
        progress={{
          chapterIndex: 0,
          stepIndex: 0,
          complete: false,
          canGoBack: false,
        }}
        vignettes={{ "trick-loop": SampleVignette }}
        typewriter={{ charsPerSecond: 10 }}
        onNext={onNext}
        onPrev={onPrev}
        onExit={vi.fn()}
        onReplay={vi.fn()}
      />,
    );
    try {
      const cue = () =>
        mounted.host.querySelector('[data-testid="vignette-cue"]')?.textContent;
      expect(cue()).toBe("0:lead");

      // First tap reveals full typewriter text without advancing prompt.
      await act(async () => {
        findButton(mounted.host, /Tap to reveal/i)?.click();
      });
      expect(cue()).toBe("0:lead");
      expect(onNext).not.toHaveBeenCalled();

      // Second tap advances to prompt 1.
      await act(async () => {
        findButton(mounted.host, /Tap to continue/i)?.click();
      });
      expect(cue()).toBe("1:trump");
      expect(onNext).not.toHaveBeenCalled();

      // Back returns to prompt 0 locally without calling host onPrev.
      await act(async () => {
        findButton(mounted.host, "Back")?.click();
      });
      expect(cue()).toBe("0:lead");
      expect(onPrev).not.toHaveBeenCalled();
    } finally {
      await mounted.unmount();
    }
  });

  it("advances immediately when typewriter is disabled and calls onPrev at prompt 0", async () => {
    const { TutorialOverlay, TutorialVignetteStage } =
      await import("./learning");
    const SampleVignette = ({ cue, promptIndex }: TutorialVignetteProps) => (
      <TutorialVignetteStage label="Demo">
        <div data-testid="vignette-cue">{`${promptIndex}:${cue ?? ""}`}</div>
      </TutorialVignetteStage>
    );
    const onNext = vi.fn();
    const onPrev = vi.fn();
    const mounted = await mount(
      <TutorialOverlay
        lesson={lesson}
        progress={{
          chapterIndex: 0,
          stepIndex: 0,
          complete: false,
          canGoBack: true,
        }}
        vignettes={{ "trick-loop": SampleVignette }}
        typewriter={false}
        onNext={onNext}
        onPrev={onPrev}
        onExit={vi.fn()}
        onReplay={vi.fn()}
      />,
    );
    try {
      await act(async () => {
        findButton(mounted.host, "Back")?.click();
      });
      expect(onPrev).toHaveBeenCalledTimes(1);

      await act(async () => {
        findButton(mounted.host, /Tap to continue/i)?.click();
      });
      expect(
        mounted.host.querySelector('[data-testid="vignette-cue"]')?.textContent,
      ).toBe("1:trump");

      await act(async () => {
        findButton(mounted.host, /Tap to continue/i)?.click();
      });
      expect(onNext).toHaveBeenCalledTimes(1);
    } finally {
      await mounted.unmount();
    }
  });

  it("injects auto-lift spotlight rules for resolved targetIds and explicit spotlight", async () => {
    const { TutorialOverlay } = await import("./learning");
    const mounted = await mount(
      <TutorialOverlay
        lesson={lesson}
        progress={{
          chapterIndex: 0,
          stepIndex: 1,
          complete: false,
          canGoBack: true,
          targetIds: ["card-blade"],
        }}
        typewriter={false}
        onNext={vi.fn()}
        onPrev={vi.fn()}
        onExit={vi.fn()}
        onReplay={vi.fn()}
      />,
    );
    try {
      const style = mounted.host.querySelector("style")?.textContent ?? "";
      expect(style).toContain('[data-card="card-blade"]');
      expect(style).toContain("db-tutorial-card-float");
      expect(style).toContain('[data-spotlight="dock"]');
    } finally {
      await mounted.unmount();
    }
  });

  it("replays the first explanation from its first prompt after an interactive step", async () => {
    const { TutorialOverlay } = await import("./learning");
    const SampleVignette = ({ cue }: TutorialVignetteProps) => (
      <div data-testid="vignette-cue">{cue}</div>
    );

    function ReplayLesson() {
      const [stepIndex, setStepIndex] = useState(0);
      const complete = stepIndex === 2;
      return (
        <>
          {stepIndex === 1 && (
            <button type="button" onClick={() => setStepIndex(2)}>
              Play Blade
            </button>
          )}
          <TutorialOverlay
            lesson={lesson}
            progress={{
              chapterIndex: complete ? 1 : 0,
              stepIndex: complete ? 0 : stepIndex,
              complete,
              canGoBack: stepIndex > 0,
            }}
            vignettes={{ "trick-loop": SampleVignette }}
            typewriter={false}
            onNext={() => setStepIndex(1)}
            onExit={vi.fn()}
            onReplay={() => setStepIndex(0)}
          />
        </>
      );
    }

    const { host, unmount } = await mount(<ReplayLesson />);
    const click = async (label: string | RegExp) => {
      await act(async () => {
        findButton(host, label)?.click();
      });
    };
    const cue = () =>
      host.querySelector('[data-testid="vignette-cue"]')?.textContent;

    try {
      await click(/Tap to continue/i);
      expect(cue()).toBe("trump");
      await click(/Tap to continue/i);
      expect(host.textContent).toContain("Play the highlighted Blade card.");
      await click("Play Blade");
      expect(host.textContent).toContain("Ready to play!");

      await click("Replay tutorial");
      expect(host.textContent).toContain("First prompt text.");
      expect(cue()).toBe("lead");
    } finally {
      await unmount();
    }
  });

  it("renders the completion dialog with exit, replay, and back controls", async () => {
    const { TutorialOverlay } = await import("./learning");
    const onExit = vi.fn();
    const onReplay = vi.fn();
    const onPrev = vi.fn();
    const mounted = await mount(
      <TutorialOverlay
        lesson={lesson}
        progress={{
          chapterIndex: 1,
          stepIndex: 0,
          complete: true,
          canGoBack: true,
        }}
        onNext={vi.fn()}
        onPrev={onPrev}
        onExit={onExit}
        onReplay={onReplay}
      />,
    );
    try {
      expect(
        mounted.host.querySelector('section[aria-label="Learn Overtrick"]'),
      ).not.toBeNull();
      await act(async () => {
        findButton(mounted.host, "Back to table")?.click();
        findButton(mounted.host, "Replay tutorial")?.click();
        findButton(mounted.host, "Back")?.click();
      });
      expect(onExit).toHaveBeenCalledTimes(1);
      expect(onReplay).toHaveBeenCalledTimes(1);
      expect(onPrev).toHaveBeenCalledTimes(1);
    } finally {
      await mounted.unmount();
    }
  });

  it("shows a chapter intro banner with minDurationMs dismiss guard and maxDurationMs auto-close", async () => {
    vi.useFakeTimers();
    const originalRaf = globalThis.requestAnimationFrame;
    const originalCancelRaf = globalThis.cancelAnimationFrame;
    globalThis.requestAnimationFrame = (cb) => {
      cb(0);
      return 1;
    };
    globalThis.cancelAnimationFrame = () => {};

    try {
      const { TutorialOverlay, TutorialVignetteStage } =
        await import("./learning");
      const SampleVignette = ({ cue }: TutorialVignetteProps) => (
        <TutorialVignetteStage label="Basics">
          <div data-testid="vignette-cue">{cue}</div>
        </TutorialVignetteStage>
      );
      const onNext = vi.fn();
      const overlay = () => (
        <TutorialOverlay
          lesson={lesson}
          progress={{
            chapterIndex: 1,
            stepIndex: 0,
            complete: false,
            canGoBack: true,
          }}
          vignettes={{ "trick-loop": SampleVignette }}
          chapterBanner={{ minDurationMs: 800, maxDurationMs: 2500 }}
          typewriter={false}
          onNext={onNext}
          onExit={vi.fn()}
          onReplay={vi.fn()}
        />
      );
      const mounted = await mount(overlay());

      try {
        const banner = () =>
          mounted.host.querySelector<HTMLElement>(
            ".db-tutorial-chapter-banner",
          );
        expect(banner()).not.toBeNull();
        expect(banner()?.textContent).toContain("Part 1");
        expect(banner()?.textContent).toContain("The basics of trick-taking");
        expect(banner()?.hasAttribute("data-ready")).toBe(false);

        // Early click before minDurationMs must not dismiss banner or advance vignette.
        await act(async () => {
          vi.advanceTimersByTime(400);
          banner()?.click();
        });
        expect(banner()).not.toBeNull();
        expect(
          mounted.host.querySelector('[data-testid="vignette-cue"]')
            ?.textContent,
        ).toBe("follow");

        // An inline config recreated by the parent preserves the original deadline.
        await mounted.rerender(overlay());

        // Early Space keydown must also be ignored before minDurationMs.
        await act(async () => {
          window.dispatchEvent(new KeyboardEvent("keydown", { key: " " }));
        });
        expect(banner()).not.toBeNull();
        expect(
          mounted.host.querySelector('[data-testid="vignette-cue"]')
            ?.textContent,
        ).toBe("follow");

        // After minDurationMs, data-ready is set and click dismisses without advancing the vignette.
        await act(async () => {
          vi.advanceTimersByTime(450);
        });
        expect(banner()?.getAttribute("data-ready")).toBe("true");
        await act(async () => {
          banner()?.click();
        });
        expect(banner()).toBeNull();
        expect(
          mounted.host.querySelector('[data-testid="vignette-cue"]')
            ?.textContent,
        ).toBe("follow");
        expect(onNext).not.toHaveBeenCalled();
      } finally {
        await mounted.unmount();
      }

      // StrictMode replays effects during mount. The banner must still auto-close.
      const autoMounted = await mount(
        <StrictMode>
          <TutorialOverlay
            lesson={lesson}
            progress={{
              chapterIndex: 1,
              stepIndex: 0,
              complete: false,
              canGoBack: true,
            }}
            vignettes={{ "trick-loop": SampleVignette }}
            chapterBanner={{ minDurationMs: 500, maxDurationMs: 1800 }}
            typewriter={false}
            onNext={vi.fn()}
            onExit={vi.fn()}
            onReplay={vi.fn()}
          />
        </StrictMode>,
      );
      try {
        expect(
          autoMounted.host.querySelector(".db-tutorial-chapter-banner"),
        ).not.toBeNull();
        await act(async () => {
          vi.advanceTimersByTime(1850);
        });
        expect(
          autoMounted.host.querySelector(".db-tutorial-chapter-banner"),
        ).toBeNull();
      } finally {
        await autoMounted.unmount();
      }
    } finally {
      globalThis.requestAnimationFrame = originalRaf;
      globalThis.cancelAnimationFrame = originalCancelRaf;
      vi.useRealTimers();
    }
  });

  it("enlarges inspectable TutorialVignetteCard on click and Alt+hover without advancing the tutorial", async () => {
    const { TutorialOverlay, TutorialVignetteStage, TutorialVignetteCard } =
      await import("./learning");
    const CardVignette = ({ cue }: TutorialVignetteProps) => (
      <TutorialVignetteStage label="Inspect demo">
        <div data-testid="vignette-cue">{cue}</div>
        <TutorialVignetteCard src="/cards/blade.png" alt="Blade" />
        <TutorialVignetteCard
          src="/cards/blank.png"
          alt="Locked card"
          inspectable={false}
        />
      </TutorialVignetteStage>
    );
    const onNext = vi.fn();
    const mounted = await mount(
      <TutorialOverlay
        lesson={lesson}
        progress={{
          chapterIndex: 0,
          stepIndex: 0,
          complete: false,
          canGoBack: false,
        }}
        vignettes={{ "trick-loop": CardVignette }}
        typewriter={false}
        onNext={onNext}
        onExit={vi.fn()}
        onReplay={vi.fn()}
      />,
    );

    try {
      const inspectableFrames = mounted.host.querySelectorAll<HTMLElement>(
        ".db-vignette-card-frame[data-inspectable]",
      );
      expect(inspectableFrames.length).toBe(1);

      // Clicking the card opens a pinned lightbox and does NOT advance the prompt.
      await act(async () => {
        inspectableFrames[0]?.click();
      });
      const lightbox = () =>
        mounted.host.querySelector<HTMLElement>(".db-vignette-lightbox");
      expect(lightbox()?.getAttribute("data-pinned")).toBe("true");
      expect(lightbox()?.querySelector("img")?.getAttribute("src")).toBe(
        "/cards/blade.png",
      );
      expect(
        mounted.host.querySelector('[data-testid="vignette-cue"]')?.textContent,
      ).toBe("lead");
      expect(onNext).not.toHaveBeenCalled();

      // Escape closes the pinned lightbox.
      await act(async () => {
        window.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape" }));
      });
      expect(lightbox()).toBeNull();

      // Alt+hover opens ephemeral preview and mouseleave closes it.
      await act(async () => {
        inspectableFrames[0]?.dispatchEvent(
          new MouseEvent("mouseover", { bubbles: true, altKey: true }),
        );
      });
      expect(lightbox()).not.toBeNull();
      expect(lightbox()?.hasAttribute("data-pinned")).toBe(false);

      await act(async () => {
        inspectableFrames[0]?.dispatchEvent(
          new MouseEvent("mouseout", { bubbles: true }),
        );
      });
      expect(lightbox()).toBeNull();
    } finally {
      await mounted.unmount();
    }
  });

  it("supports liveExplainTapToContinue, showSkip={false}, empty heading, and optional showPromptDots", async () => {
    const { TutorialOverlay, TutorialVignetteStage } =
      await import("./learning");
    const onNext = vi.fn();
    const mounted = await mount(
      <TutorialOverlay
        lesson={lesson}
        progress={{
          chapterIndex: 1,
          stepIndex: 1,
          complete: false,
          canGoBack: true,
        }}
        showSkip={false}
        liveExplainTapToContinue
        titleIcon={null}
        labels={{ heading: "" }}
        typewriter={false}
        onNext={onNext}
        onExit={vi.fn()}
        onReplay={vi.fn()}
      />,
    );

    try {
      expect(findButton(mounted.host, "Skip")).toBeUndefined();
      expect(findButton(mounted.host, "Continue")).toBeUndefined();
      expect(mounted.host.querySelector(".db-tutorial-heading")).toBeNull();
      expect(
        mounted.host
          .querySelector(".db-tutorial-coach")
          ?.getAttribute("data-live-explain"),
      ).toBe("true");

      const scrim = mounted.host.querySelector<HTMLElement>(
        ".db-tutorial-explain-scrim",
      );
      expect(scrim).not.toBeNull();
      await act(async () => {
        scrim?.click();
      });
      expect(onNext).toHaveBeenCalledTimes(1);

      scrim?.focus();
      expect(document.activeElement).toBe(scrim);
      for (const key of ["Enter", " ", "ArrowRight"]) {
        onNext.mockClear();
        await act(async () => {
          scrim?.dispatchEvent(
            new KeyboardEvent("keydown", {
              key,
              bubbles: true,
              cancelable: true,
            }),
          );
        });
        expect(onNext, `while pressing "${key}"`).toHaveBeenCalledTimes(1);
      }
    } finally {
      await mounted.unmount();
    }

    // Prompt dots are hidden by default and appear when showPromptDots is enabled.
    const SampleVignette = () => (
      <TutorialVignetteStage label="Dots">
        <span>body</span>
      </TutorialVignetteStage>
    );
    const defaultDots = await mount(
      <TutorialOverlay
        lesson={lesson}
        progress={{
          chapterIndex: 0,
          stepIndex: 0,
          complete: false,
          canGoBack: false,
        }}
        vignettes={{ "trick-loop": SampleVignette }}
        typewriter={false}
        onNext={vi.fn()}
        onExit={vi.fn()}
        onReplay={vi.fn()}
      />,
    );
    try {
      expect(
        defaultDots.host.querySelector(".db-tutorial-prompt-dots"),
      ).toBeNull();
    } finally {
      await defaultDots.unmount();
    }

    const withDots = await mount(
      <TutorialOverlay
        lesson={lesson}
        progress={{
          chapterIndex: 0,
          stepIndex: 0,
          complete: false,
          canGoBack: false,
        }}
        vignettes={{ "trick-loop": SampleVignette }}
        showPromptDots
        typewriter={false}
        onNext={vi.fn()}
        onExit={vi.fn()}
        onReplay={vi.fn()}
      />,
    );
    try {
      expect(
        withDots.host.querySelectorAll(".db-tutorial-prompt-dot").length,
      ).toBe(2);
    } finally {
      await withDots.unmount();
    }
  });

  it("renders token-styled vignette primitives (flow, mat/slot, fan, row, meter, order, inline icon, and card motion)", async () => {
    const {
      TutorialInlineIcon,
      TutorialOverlay,
      TutorialScorePop,
      TutorialVignetteCard,
      TutorialVignetteFan,
      TutorialVignetteFlow,
      TutorialVignetteMat,
      TutorialVignetteMeter,
      TutorialVignetteOrder,
      TutorialVignetteRow,
      TutorialVignetteSlot,
      TutorialVignetteStage,
    } = await import("./learning");

    const RichVignette = () => (
      <TutorialVignetteStage label="Round overview" badge="6 rounds">
        <TutorialVignetteFlow
          steps={[
            { label: "Bid", detail: "Predict tricks" },
            { label: "Play", detail: "8 tricks" },
          ]}
          loopLabel="↺ 6 rounds"
        />
        <TutorialVignetteMat>
          <TutorialVignetteSlot>
            <TutorialVignetteCard
              src="/cards/14h.png"
              alt="14 of Hearts"
              motion="beaten"
            />
          </TutorialVignetteSlot>
          <TutorialVignetteSlot target hint="Follow ♥">
            <TutorialVignetteCard
              src="/cards/10h.png"
              alt="10 of Hearts"
              motion="play-in"
              callout="+3"
            />
          </TutorialVignetteSlot>
        </TutorialVignetteMat>
        <TutorialVignetteFan
          cards={[
            { src: "/cards/5c.png", alt: "5 of Clubs", role: "locked" },
            { src: "/cards/10h.png", alt: "10 of Hearts", role: "play" },
            { src: "/cards/12h.png", alt: "12 of Hearts", role: "legal" },
          ]}
        />
        <TutorialVignetteRow stagger gap="lg">
          <TutorialVignetteCard
            src="/cards/blade.png"
            alt="Blade"
            motion="draft"
            size="large"
          />
        </TutorialVignetteRow>
        <TutorialVignetteMeter count={2} overCount={1} label="3 / 2 tricks" />
        <TutorialVignetteOrder items={["1st · 0 VP", "2nd · 8 VP"]} />
        <TutorialScorePop tone="win" animate="beat">
          <TutorialInlineIcon src="/icons/vp.svg" /> +10 VP
        </TutorialScorePop>
      </TutorialVignetteStage>
    );

    const mounted = await mount(
      <TutorialOverlay
        lesson={lesson}
        progress={{
          chapterIndex: 0,
          stepIndex: 0,
          complete: false,
          canGoBack: false,
        }}
        vignettes={{ "trick-loop": RichVignette }}
        typewriter={false}
        onNext={vi.fn()}
        onExit={vi.fn()}
        onReplay={vi.fn()}
      />,
    );

    try {
      // Flow diagram renders numbered items, connector, and loop pill.
      expect(
        mounted.host.querySelectorAll(".db-vignette-flow-item").length,
      ).toBe(2);
      const loopLabel = mounted.host.querySelector(
        ".db-vignette-flow-loop-tag",
      );
      expect(loopLabel?.textContent).toBe("↺ 6 rounds");
      expect(loopLabel?.closest('[aria-hidden="true"]')).toBeNull();

      // Mat & target slot + card motion & callout attributes.
      expect(
        mounted.host.querySelector('.db-vignette-slot[data-target="true"]')
          ?.textContent,
      ).toContain("Follow ♥");
      expect(
        mounted.host.querySelector('.db-vignette-card[data-motion="play-in"]'),
      ).not.toBeNull();
      expect(
        mounted.host.querySelector(".db-vignette-card-callout")?.textContent,
      ).toBe("+3");
      expect(
        mounted.host.querySelector('.db-vignette-card[data-size="large"]'),
      ).not.toBeNull();

      // Fan preserves left-to-right stacking order and supports click-to-inspect.
      const fanCards = [
        ...mounted.host.querySelectorAll<HTMLElement>(".db-vignette-fan-card"),
      ];
      expect(fanCards.length).toBe(3);
      expect(fanCards.map((el) => el.style.zIndex)).toEqual(["1", "2", "3"]);
      expect(fanCards.map((el) => el.getAttribute("data-role"))).toEqual([
        "locked",
        "play",
        "legal",
      ]);

      await act(async () => {
        fanCards[1]
          ?.querySelector<HTMLElement>(".db-vignette-card-frame")
          ?.click();
      });
      expect(
        mounted.host
          .querySelector(".db-vignette-lightbox")
          ?.getAttribute("data-pinned"),
      ).toBe("true");

      // Stagger row, pip meter (2 target + 1 overflow), order pills, inline icon, and beat score pop.
      expect(
        mounted.host.querySelector('.db-vignette-row[data-stagger="true"]'),
      ).not.toBeNull();
      expect(mounted.host.querySelectorAll(".db-vignette-pip").length).toBe(3);
      expect(
        mounted.host.querySelectorAll('.db-vignette-pip[data-overflow="true"]')
          .length,
      ).toBe(1);
      expect(
        mounted.host.querySelectorAll(".db-vignette-order-pill").length,
      ).toBe(2);
      expect(
        mounted.host.querySelector(
          '.db-vignette-order-pill[data-active="true"]',
        )?.textContent,
      ).toBe("1st · 0 VP");
      expect(
        mounted.host.querySelector(".db-tutorial-inline-icon"),
      ).not.toBeNull();
      expect(
        mounted.host
          .querySelector(".db-vignette-score-pop")
          ?.getAttribute("data-animate"),
      ).toBe("beat");
    } finally {
      await mounted.unmount();
    }
  });
});
