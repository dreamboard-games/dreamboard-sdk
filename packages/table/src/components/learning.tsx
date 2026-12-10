import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ComponentType,
  type CSSProperties,
  type ReactNode,
} from "react";
import { StageBanner } from "./presentation";
import {
  getTutorialStep,
  type TutorialDefinition,
  type TutorialProgress,
} from "@dreamboard-games/sdk";

export function RuleSheet({
  title,
  children,
}: {
  title: string;
  children: ReactNode;
}) {
  return (
    <article className="db-rule-sheet" aria-label={title} tabIndex={0}>
      <header>
        <h1>{title}</h1>
      </header>
      {children}
    </article>
  );
}

export function RuleSection({
  title,
  children,
}: {
  title: string;
  children: ReactNode;
}) {
  return (
    <section className="db-rule-section">
      <h2>{title}</h2>
      {children}
    </section>
  );
}

export function RuleCardGallery({ children }: { children: ReactNode }) {
  return <div className="db-rule-gallery">{children}</div>;
}

export function RuleExample({
  label,
  valid,
  children,
}: {
  label: string;
  valid: boolean;
  children: ReactNode;
}) {
  return (
    <figure className="db-rule-example" data-valid={valid}>
      {children}
      <figcaption>
        <span aria-hidden>{valid ? "✓" : "×"} </span>
        {label}
      </figcaption>
    </figure>
  );
}

export function RuleCallout({ children }: { children: ReactNode }) {
  return <aside className="db-rule-callout">{children}</aside>;
}

export interface TutorialVignetteProps {
  chapterId: string;
  stepIndex: number;
  promptIndex: number;
  promptCount: number;
  cue?: string;
}

export interface TutorialTypewriterOptions {
  /** Characters revealed per second (default 48). */
  charsPerSecond?: number;
  /** Disable typewriter reveal to show text immediately. */
  enabled?: boolean;
}

export const defaultTutorialLabels = {
  heading: "How to play",
  next: "Continue",
  back: "Back",
  skip: "Skip",
  replay: "Replay tutorial",
  exit: "Back to table",
  complete: "Ready to play!",
  completeSubtitle: "You’ve got the core loop down. Jump into a real table.",
  tapToContinue: "Tap to continue",
  tapToFinish: "Tap to reveal",
};

export type TutorialLabels = Partial<typeof defaultTutorialLabels>;

function prefersReducedMotion(): boolean {
  return (
    typeof window !== "undefined" &&
    typeof window.matchMedia === "function" &&
    window.matchMedia("(prefers-reduced-motion: reduce)").matches
  );
}

function useTypewriter(
  fullText: string,
  options: { enabled: boolean; charsPerSecond: number },
) {
  const { enabled, charsPerSecond } = options;
  const immediate = !enabled || prefersReducedMotion() || fullText.length === 0;
  const [state, setState] = useState<{ text: string; count: number }>({
    text: fullText,
    count: immediate ? fullText.length : 0,
  });

  const activeCount =
    state.text === fullText ? state.count : immediate ? fullText.length : 0;
  const isTyping = !immediate && activeCount < fullText.length;

  useEffect(() => {
    if (immediate) {
      setState({ text: fullText, count: fullText.length });
      return;
    }
    setState({ text: fullText, count: 0 });
    let frame = 0;
    let start: number | null = null;
    const step = (now: number) => {
      if (start === null) start = now;
      const elapsedSec = (now - start) / 1000;
      const nextCount = Math.min(
        fullText.length,
        Math.max(1, Math.floor(elapsedSec * charsPerSecond)),
      );
      setState((prev) =>
        prev.text === fullText && prev.count >= nextCount
          ? prev
          : { text: fullText, count: nextCount },
      );
      if (nextCount < fullText.length) {
        frame = requestAnimationFrame(step);
      }
    };
    frame = requestAnimationFrame(step);
    return () => cancelAnimationFrame(frame);
  }, [fullText, immediate, charsPerSecond]);

  const completeNow = useCallback(() => {
    setState({ text: fullText, count: fullText.length });
  }, [fullText]);

  return {
    shown: immediate ? fullText : fullText.slice(0, activeCount),
    isTyping,
    completeNow,
  };
}

function escapeCss(value: string): string {
  if (typeof CSS !== "undefined" && typeof CSS.escape === "function") {
    return CSS.escape(value);
  }
  return value.replaceAll(/["\\]/g, "\\$&");
}

function buildSpotlightCss(
  spotlight: string | undefined,
  targetIds: readonly string[] | undefined,
): string | null {
  const rules: string[] = [];
  if (spotlight) {
    const escaped = escapeCss(spotlight);
    rules.push(
      `[data-spotlight="${escaped}"]:not([data-zone]) { position: relative; z-index: 25; border-radius: 0.65rem; box-shadow: 0 0 0 2.5px var(--ring), 0 0 0 6px color-mix(in srgb, var(--ring) 26%, transparent), 0 10px 22px rgba(0, 0, 0, 0.28); animation: db-tutorial-choice-float 1.5s ease-in-out infinite; }`,
      `[data-zone][data-spotlight="${escaped}"] { border-radius: 0.75rem; box-shadow: 0 0 0 2px var(--ring), 0 0 0 6px color-mix(in srgb, var(--ring) 22%, transparent); animation: db-spotlight-pulse 1.8s ease-in-out infinite; }`,
    );
  }
  if (targetIds?.length) {
    const cardSelectors = targetIds.map(
      (id) => `[data-card="${escapeCss(id)}"]`,
    );
    const targetSelectors = targetIds.map(
      (id) => `[data-target="${escapeCss(id)}"]`,
    );
    const allTargets = [...cardSelectors, ...targetSelectors].join(", ");
    const notCards = targetIds
      .map((id) => `:not([data-card="${escapeCss(id)}"])`)
      .join("");
    const hasCard = cardSelectors.join(", ");
    rules.push(
      `${allTargets} { position: relative; z-index: 25; border-radius: 0.6rem; box-shadow: 0 0 0 2.5px var(--ring), 0 0 0 7px color-mix(in srgb, var(--ring) 30%, transparent), 0 14px 26px rgba(0, 0, 0, 0.36); animation: db-tutorial-card-float 1.45s ease-in-out infinite; }`,
      `.db-hand-card:has(${hasCard}), .ot-card:has(${hasCard}) { position: relative; z-index: 30; }`,
      `[data-zone]:has(${hasCard}) [data-card]${notCards} { opacity: 0.56; filter: saturate(0.72); transition: opacity 180ms ease, filter 180ms ease; }`,
    );
  }
  return rules.length ? rules.join("\n") : null;
}

function DefaultLightbulbIcon() {
  return (
    <svg
      className="db-tutorial-icon"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="M15 14c.2-1 .7-1.7 1.5-2.5 1-.9 1.5-2.2 1.5-3.5A6 6 0 0 0 6 8c0 1 .2 2.2 1.5 3.5.7.7 1.3 1.5 1.5 2.5" />
      <path d="M9 18h6" />
      <path d="M10 22h4" />
    </svg>
  );
}

function BackChevronIcon() {
  return (
    <svg
      className="db-tutorial-chevron"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2.4"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="m15 18-6-6 6-6" />
    </svg>
  );
}

export function TutorialOverlay({
  lesson,
  progress,
  onNext,
  onPrev,
  onExit,
  onReplay,
  vignettes,
  renderCardFocus,
  typewriter = true,
  titleIcon,
  labels: customLabels,
}: {
  lesson: TutorialDefinition;
  progress: TutorialProgress;
  onNext(): void;
  onPrev?(): void;
  onExit(): void;
  onReplay(): void;
  vignettes?: Readonly<Record<string, ComponentType<TutorialVignetteProps>>>;
  renderCardFocus?(focusCard: string): ReactNode;
  typewriter?: boolean | TutorialTypewriterOptions;
  /** Pass an emblem/icon node, or `null` to omit the header icon. Defaults to a lightbulb icon. */
  titleIcon?: ReactNode | null;
  labels?: TutorialLabels;
}) {
  const labels = useMemo(
    () => ({ ...defaultTutorialLabels, ...customLabels }),
    [customLabels],
  );
  const resolved = !progress.complete
    ? getTutorialStep(lesson, progress.chapterIndex, progress.stepIndex)
    : undefined;
  const chapter = resolved?.chapter;
  const step = resolved?.step;

  const stepKey = `${progress.chapterIndex}:${progress.stepIndex}:${progress.complete ? "done" : "run"}`;
  const [promptState, setPromptState] = useState({ key: stepKey, index: 0 });
  if (promptState.key !== stepKey) {
    setPromptState({ key: stepKey, index: 0 });
  }
  const promptIndex =
    promptState.key === stepKey && step?.kind === "explain"
      ? Math.min(promptState.index, step.prompts.length - 1)
      : 0;

  const setPromptIndex = useCallback(
    (nextIndex: number) => {
      setPromptState({ key: stepKey, index: Math.max(0, nextIndex) });
    },
    [stepKey],
  );

  const currentPrompt =
    step?.kind === "explain" ? step.prompts[promptIndex] : undefined;
  const rawMessage = progress.complete
    ? labels.complete
    : progress.hint
      ? progress.hint
      : step?.kind === "explain"
        ? (currentPrompt?.text ?? "")
        : step?.kind === "prompt"
          ? step.message
          : (step?.message ?? "");

  const typewriterConfig = useMemo(() => {
    if (progress.hint || progress.complete) {
      return { enabled: false, charsPerSecond: 48 };
    }
    if (typeof typewriter === "boolean") {
      return { enabled: typewriter, charsPerSecond: 48 };
    }
    return {
      enabled: typewriter.enabled ?? true,
      charsPerSecond: typewriter.charsPerSecond ?? 48,
    };
  }, [typewriter, progress.hint, progress.complete]);

  const { shown, isTyping, completeNow } = useTypewriter(
    rawMessage,
    typewriterConfig,
  );

  const canStepBack =
    promptIndex > 0 || (progress.canGoBack && Boolean(onPrev));

  const VignetteComponent =
    !progress.complete && step?.kind === "explain" && step.vignette
      ? vignettes?.[step.vignette]
      : undefined;
  const isVignetteMode = Boolean(
    !progress.complete && step?.kind === "explain" && step.vignette,
  );
  const focusNode =
    !progress.complete &&
    step?.kind === "explain" &&
    !isVignetteMode &&
    step.focusCard &&
    renderCardFocus
      ? renderCardFocus(step.focusCard)
      : null;
  const isFullscreenExplain = isVignetteMode || Boolean(focusNode);

  const handleAdvance = useCallback(() => {
    if (progress.complete) return;
    if (isTyping) {
      completeNow();
      return;
    }
    if (step?.kind === "explain") {
      if (promptIndex + 1 < step.prompts.length) {
        setPromptIndex(promptIndex + 1);
      } else {
        onNext();
      }
    }
  }, [
    progress.complete,
    isTyping,
    completeNow,
    step,
    promptIndex,
    setPromptIndex,
    onNext,
  ]);

  const handleBack = useCallback(() => {
    if (promptIndex > 0) {
      setPromptIndex(promptIndex - 1);
      return;
    }
    if (progress.canGoBack && onPrev) {
      onPrev();
    }
  }, [promptIndex, setPromptIndex, progress.canGoBack, onPrev]);

  const overlayRef = useRef<HTMLElement>(null);

  useEffect(() => {
    if (!isFullscreenExplain && !progress.complete) return;
    const onKeyDown = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === "BUTTON" ||
          target.tagName === "INPUT" ||
          target.tagName === "TEXTAREA")
      ) {
        return;
      }
      if (
        isFullscreenExplain &&
        (event.key === " " ||
          event.key === "Enter" ||
          event.key === "ArrowRight")
      ) {
        event.preventDefault();
        handleAdvance();
      } else if (event.key === "ArrowLeft" && canStepBack) {
        event.preventDefault();
        handleBack();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [
    isFullscreenExplain,
    progress.complete,
    handleAdvance,
    handleBack,
    canStepBack,
  ]);

  const spotlight =
    !progress.complete && !isFullscreenExplain && step && "spotlight" in step
      ? step.spotlight
      : undefined;
  const targetIds =
    !progress.complete && !isFullscreenExplain && step?.kind === "prompt"
      ? progress.targetIds
      : undefined;
  const spotlightCss = useMemo(
    () => buildSpotlightCss(spotlight, targetIds),
    [spotlight, targetIds],
  );

  const headerIcon =
    titleIcon === null ? null : (titleIcon ?? <DefaultLightbulbIcon />);

  if (progress.complete) {
    return (
      <section
        ref={overlayRef}
        className="db-tutorial-stage-overlay db-tutorial-complete-overlay"
        aria-label={lesson.title}
      >
        <div className="db-tutorial-complete-card">
          <div className="db-tutorial-complete-badge" aria-hidden="true">
            ✓
          </div>
          <h2>{labels.complete}</h2>
          {labels.completeSubtitle && <p>{labels.completeSubtitle}</p>}
          <div className="db-tutorial-complete-actions">
            <button
              type="button"
              className="db-tutorial-btn-primary"
              onClick={onExit}
            >
              {labels.exit}
            </button>
            <button
              type="button"
              className="db-tutorial-btn-secondary"
              onClick={onReplay}
            >
              {labels.replay}
            </button>
            {canStepBack && (
              <button
                type="button"
                className="db-tutorial-btn-ghost"
                onClick={handleBack}
              >
                {labels.back}
              </button>
            )}
          </div>
        </div>
      </section>
    );
  }

  const dialogueHeader = (
    <div className="db-tutorial-topbar">
      <div className="db-tutorial-title-group">
        {headerIcon}
        <strong className="db-tutorial-heading">{labels.heading}</strong>
        {chapter && (
          <span className="db-tutorial-chapter-pill">{chapter.title}</span>
        )}
      </div>
      {lesson.chapters.length > 1 && (
        <div
          className="db-tutorial-chapter-dots"
          aria-label={`Chapter ${progress.chapterIndex + 1} of ${lesson.chapters.length}`}
        >
          {lesson.chapters.map((item, idx) => (
            <span
              key={item.id}
              className="db-tutorial-dot"
              data-state={
                idx < progress.chapterIndex
                  ? "done"
                  : idx === progress.chapterIndex
                    ? "active"
                    : "upcoming"
              }
            />
          ))}
        </div>
      )}
    </div>
  );

  const typewriterBody = (
    <div
      className="db-tutorial-typewriter"
      role="status"
      aria-live="polite"
      aria-atomic="true"
      data-hint={Boolean(progress.hint) || undefined}
    >
      <span className="db-tutorial-visible">
        {shown}
        {isTyping && <span className="db-tutorial-caret" aria-hidden="true" />}
        {isTyping && (
          <span className="db-tutorial-remaining" aria-hidden="true">
            {rawMessage.slice(shown.length)}
          </span>
        )}
      </span>
    </div>
  );

  if (isFullscreenExplain && step?.kind === "explain") {
    return (
      <section
        ref={overlayRef}
        className="db-tutorial-stage-overlay"
        data-mode={isVignetteMode ? "vignette" : "focus"}
        aria-label={lesson.title}
        onClick={(event) => {
          if ((event.target as HTMLElement).closest("button")) return;
          handleAdvance();
        }}
      >
        <header className="db-tutorial-chrome">
          <button
            type="button"
            className="db-tutorial-icon-btn"
            onClick={handleBack}
            disabled={!canStepBack}
            aria-label={labels.back}
          >
            <BackChevronIcon />
          </button>
          <div className="db-tutorial-dialogue-box">
            {dialogueHeader}
            {currentPrompt?.banner && <StageBanner {...currentPrompt.banner} />}
            {typewriterBody}
          </div>
          <button
            type="button"
            className="db-tutorial-skip-btn"
            onClick={onExit}
          >
            {labels.skip}
          </button>
        </header>

        <div className="db-tutorial-stage-center">
          {VignetteComponent ? (
            <VignetteComponent
              chapterId={chapter?.id ?? ""}
              stepIndex={progress.stepIndex}
              promptIndex={promptIndex}
              promptCount={step.prompts.length}
              cue={currentPrompt?.cue}
            />
          ) : (
            focusNode && (
              <div className="db-tutorial-focus-card">{focusNode}</div>
            )
          )}
        </div>

        <footer className="db-tutorial-stage-footer">
          {step.prompts.length > 1 && (
            <div className="db-tutorial-prompt-dots" aria-hidden="true">
              {step.prompts.map((_, idx) => (
                <span
                  key={idx}
                  className="db-tutorial-prompt-dot"
                  data-active={idx === promptIndex || undefined}
                />
              ))}
            </div>
          )}
          <button
            type="button"
            className="db-tutorial-tap-cue"
            onClick={handleAdvance}
          >
            <span>{isTyping ? labels.tapToFinish : labels.tapToContinue}</span>
            <span className="db-tutorial-tap-arrow" aria-hidden="true">
              →
            </span>
          </button>
        </footer>
      </section>
    );
  }

  return (
    <section
      ref={overlayRef}
      className="db-tutorial-coach"
      aria-label={lesson.title}
      data-kind={step?.kind}
    >
      {spotlightCss && <style>{spotlightCss}</style>}
      <div className="db-tutorial-coach-inner">
        <button
          type="button"
          className="db-tutorial-icon-btn"
          onClick={handleBack}
          disabled={!canStepBack}
          aria-label={labels.back}
        >
          <BackChevronIcon />
        </button>

        <div
          className="db-tutorial-copy"
          onClick={() => {
            if (isTyping) completeNow();
            else if (step?.kind === "explain") handleAdvance();
          }}
        >
          {dialogueHeader}
          {currentPrompt?.banner && <StageBanner {...currentPrompt.banner} />}
          {typewriterBody}
        </div>

        <div className="db-tutorial-actions">
          {step?.kind === "explain" && (
            <button
              type="button"
              className="db-tutorial-btn-primary"
              onClick={handleAdvance}
            >
              {labels.next}
            </button>
          )}
          <button
            type="button"
            className="db-tutorial-skip-btn"
            onClick={onExit}
          >
            {labels.skip}
          </button>
        </div>
      </div>
    </section>
  );
}

/** Responsive centered stage frame for game-authored animated tutorial vignettes. */
export function TutorialVignetteStage({
  label,
  badge,
  children,
  className,
}: {
  label?: ReactNode;
  badge?: ReactNode;
  children: ReactNode;
  className?: string;
}) {
  return (
    <div
      className={
        className ? `db-vignette-stage ${className}` : "db-vignette-stage"
      }
    >
      {(label || badge) && (
        <div className="db-vignette-stage-header">
          {label && <span className="db-vignette-stage-label">{label}</span>}
          {badge && <span className="db-vignette-stage-badge">{badge}</span>}
        </div>
      )}
      <div className="db-vignette-stage-body">{children}</div>
    </div>
  );
}

/** Card tile primitive for animated tutorial vignettes using real game card art. */
export function TutorialVignetteCard({
  src,
  alt,
  caption,
  badge,
  state = "default",
  className,
  style,
}: {
  src?: string;
  alt: string;
  caption?: ReactNode;
  badge?: ReactNode;
  state?: "default" | "glow" | "dim" | "winner" | "sideways";
  className?: string;
  style?: CSSProperties;
}) {
  return (
    <figure
      className={
        className ? `db-vignette-card ${className}` : "db-vignette-card"
      }
      data-state={state}
      style={style}
    >
      <div className="db-vignette-card-frame">
        {src ? (
          <img src={src} alt={alt} draggable={false} />
        ) : (
          <span className="db-vignette-card-fallback">{alt}</span>
        )}
        {badge && <span className="db-vignette-card-badge">{badge}</span>}
      </div>
      {caption && <figcaption>{caption}</figcaption>}
    </figure>
  );
}

/** Animated pill callout for score pops, gold rewards, and rule comparisons in vignettes. */
export function TutorialScorePop({
  tone = "accent",
  children,
  className,
}: {
  tone?: "accent" | "win" | "warn" | "neutral";
  children: ReactNode;
  className?: string;
}) {
  return (
    <div
      className={
        className
          ? `db-vignette-score-pop ${className}`
          : "db-vignette-score-pop"
      }
      data-tone={tone}
    >
      {children}
    </div>
  );
}
