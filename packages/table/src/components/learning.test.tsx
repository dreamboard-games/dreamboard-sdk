import { GlobalRegistrator } from "@happy-dom/global-registrator";
import { defineTutorial } from "@dreamboard-games/sdk";
import { act, useState } from "react";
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
});
