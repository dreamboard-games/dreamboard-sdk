import { ChevronLeft, Lightbulb } from "lucide-react";
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ComponentType,
  type CSSProperties,
  type ReactNode,
} from "react";
import { StageBanner } from "./presentation";
import { useHostCorners } from "./host-insets";
import { useInTableSheet } from "./table-stage";
import {
  getTutorialStep,
  type TutorialDefinition,
  type TutorialProgress,
} from "@dreamboard-games/sdk";

export function RuleSheet({
  title,
  surface = "paper",
  children,
}: {
  title: string;
  /** `"paper"` uses `--background`/`--foreground`; `"table"` harmonizes with the game's table palette (`--table`/`--table-foreground`). */
  surface?: "paper" | "table";
  children: ReactNode;
}) {
  const inTableSheet = useInTableSheet();
  useHostCorners(!inTableSheet);
  return (
    <article
      className="db-rule-sheet"
      data-surface={surface}
      aria-label={title}
      tabIndex={0}
    >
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

export interface TutorialChapterBannerOptions {
  /** Show a dimmed cinematic banner when entering a new vignette chapter (default true). */
  enabled?: boolean;
  /** Minimum visible time in ms before tap or keyboard dismissal becomes active (default 1100). */
  minDurationMs?: number;
  /** Maximum visible time in ms before the banner closes automatically (default 3200). */
  maxDurationMs?: number;
  /** First chapter index that displays the banner (default 1, keeping chapter 0 hook immediate). */
  startChapterIndex?: number;
  /** Formats the kicker above the chapter title (default `Part ${partNumber}`). */
  partLabel?: (partNumber: number, chapterIndex: number) => string;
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
  tapToClose: "Tap anywhere to close",
};

export type TutorialLabels = Partial<typeof defaultTutorialLabels>;

interface InspectedVignetteCard {
  src: string;
  alt: string;
}

interface VignetteInspectApi {
  openPinned(card: InspectedVignetteCard): void;
  setHovered(card: InspectedVignetteCard | null, altKey: boolean): void;
}

const VignetteInspectContext = createContext<VignetteInspectApi | null>(null);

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
      `.db-hand-card:has(${hasCard}), [data-zone] > :has(${hasCard}) { position: relative; z-index: 30; }`,
      `[data-zone]:has(${hasCard}) [data-card]${notCards} { opacity: 0.52; transition: opacity 180ms ease; }`,
    );
  }
  return rules.length ? rules.join("\n") : null;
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
  chapterBanner = true,
  showSkip = true,
  showPromptDots = false,
  liveExplainTapToContinue = false,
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
  /** Show a dimmed cinematic Part banner when entering vignette chapters (default true; pass `false` to disable). */
  chapterBanner?: boolean | TutorialChapterBannerOptions;
  /** Show the Skip button in the coach header (default true; pass `false` when the host already provides exit navigation). */
  showSkip?: boolean;
  /** Show bottom per-prompt dots on multi-prompt vignette/focus steps (default false to avoid duplicating top chapter progress). */
  showPromptDots?: boolean;
  /** Allow tapping anywhere over live-table `explain` steps to advance, with a bottom tap cue and muted inactive footer actions (default false). */
  liveExplainTapToContinue?: boolean;
  /** Optional chapter emblem. A custom heading gets a lightbulb unless set to null. */
  titleIcon?: ReactNode | null;
  labels?: TutorialLabels;
}) {
  useHostCorners(true);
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
  const isLiveTableExplain = Boolean(
    !progress.complete && !isFullscreenExplain && step?.kind === "explain",
  );
  const useLiveExplainScrim = isLiveTableExplain && liveExplainTapToContinue;

  // Cinematic chapter intro banner with minDurationMs (ignore early taps) and maxDurationMs (auto-close).
  const chapterBannerConfig = useMemo(() => {
    if (chapterBanner === false) {
      return {
        enabled: false,
        minDurationMs: 1100,
        maxDurationMs: 3200,
        startChapterIndex: 1,
        partLabel: (partNumber: number) => `Part ${partNumber}`,
      };
    }
    const opts = chapterBanner === true ? {} : chapterBanner;
    const minDurationMs = Math.max(0, opts.minDurationMs ?? 1100);
    const maxDurationMs = Math.max(minDurationMs, opts.maxDurationMs ?? 3200);
    return {
      enabled: opts.enabled ?? true,
      minDurationMs,
      maxDurationMs,
      startChapterIndex: opts.startChapterIndex ?? 1,
      partLabel:
        opts.partLabel ?? ((partNumber: number) => `Part ${partNumber}`),
    };
  }, [chapterBanner]);

  const chapterBannerKey =
    chapterBannerConfig.enabled &&
    !progress.complete &&
    progress.chapterIndex >= chapterBannerConfig.startChapterIndex &&
    progress.stepIndex === 0 &&
    step?.kind === "explain" &&
    Boolean(step.vignette) &&
    chapter
      ? `${progress.chapterIndex}:${chapter.id}`
      : null;

  const createBanner = (
    key: string,
    chapterTitle: string,
    chapterIdx: number,
  ) => {
    const partNumber = chapterIdx - chapterBannerConfig.startChapterIndex + 1;
    const { minDurationMs, maxDurationMs } = chapterBannerConfig;
    return {
      key,
      kicker: chapterBannerConfig.partLabel(partNumber, chapterIdx),
      title: chapterTitle,
      canDismiss: minDurationMs === 0,
      minDurationMs,
      maxDurationMs,
    };
  };

  const [bannerState, setBannerState] = useState<{
    lastShownKey: string | null;
    active: {
      key: string;
      kicker: string;
      title: string;
      canDismiss: boolean;
      minDurationMs: number;
      maxDurationMs: number;
    } | null;
  }>(() => {
    if (!chapterBannerKey || !chapter || prefersReducedMotion()) {
      return { lastShownKey: chapterBannerKey, active: null };
    }
    return {
      lastShownKey: chapterBannerKey,
      active: createBanner(
        chapterBannerKey,
        chapter.title,
        progress.chapterIndex,
      ),
    };
  });

  if (!chapterBannerKey || !chapter) {
    const shouldResetLast =
      progress.complete ||
      progress.chapterIndex < chapterBannerConfig.startChapterIndex;
    const nextLastShownKey = shouldResetLast ? null : bannerState.lastShownKey;
    if (
      bannerState.active !== null ||
      bannerState.lastShownKey !== nextLastShownKey
    ) {
      setBannerState({ lastShownKey: nextLastShownKey, active: null });
    }
  } else if (bannerState.lastShownKey !== chapterBannerKey) {
    setBannerState({
      lastShownKey: chapterBannerKey,
      active: prefersReducedMotion()
        ? null
        : createBanner(chapterBannerKey, chapter.title, progress.chapterIndex),
    });
  }

  const activeBanner = bannerState.active;

  const {
    key: activeBannerKey,
    minDurationMs,
    maxDurationMs,
  } = activeBanner ?? { key: null, minDurationMs: 0, maxDurationMs: 0 };

  useEffect(() => {
    if (!activeBannerKey) return;

    let minTimer: ReturnType<typeof setTimeout> | undefined;
    let maxTimer: ReturnType<typeof setTimeout> | undefined;
    let frame: number | undefined;
    const armTimers = () => {
      if (minDurationMs > 0) {
        minTimer = setTimeout(() => {
          setBannerState((current) =>
            current.active?.key === activeBannerKey
              ? { ...current, active: { ...current.active, canDismiss: true } }
              : current,
          );
        }, minDurationMs);
      }
      maxTimer = setTimeout(() => {
        setBannerState((current) =>
          current.active?.key === activeBannerKey
            ? { ...current, active: null }
            : current,
        );
      }, maxDurationMs);
    };

    if (typeof requestAnimationFrame === "function") {
      frame = requestAnimationFrame(armTimers);
    } else {
      armTimers();
    }

    return () => {
      if (frame !== undefined && typeof cancelAnimationFrame === "function") {
        cancelAnimationFrame(frame);
      }
      if (minTimer !== undefined) clearTimeout(minTimer);
      if (maxTimer !== undefined) clearTimeout(maxTimer);
    };
  }, [activeBannerKey, minDurationMs, maxDurationMs]);

  useEffect(() => {
    if (!activeBanner) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (
        event.key === " " ||
        event.key === "Enter" ||
        event.key === "Escape" ||
        event.key === "ArrowRight"
      ) {
        event.preventDefault();
        event.stopImmediatePropagation();
        if (activeBanner.canDismiss) {
          setBannerState((current) => ({ ...current, active: null }));
        }
      }
    };
    window.addEventListener("keydown", onKeyDown, true);
    return () => window.removeEventListener("keydown", onKeyDown, true);
  }, [activeBanner]);

  // Vignette card inspection (click to pin, or hold Alt + hover on desktop).
  const [pinnedCard, setPinnedCard] = useState<InspectedVignetteCard | null>(
    null,
  );
  const [hoverTarget, setHoverTarget] = useState<InspectedVignetteCard | null>(
    null,
  );
  const [altHeld, setAltHeld] = useState(false);

  useEffect(() => {
    setPinnedCard(null);
    setHoverTarget(null);
  }, [stepKey, promptIndex]);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Alt") setAltHeld(true);
      if (event.key === "Escape" && pinnedCard) {
        event.preventDefault();
        event.stopImmediatePropagation();
        setPinnedCard(null);
      }
    };
    const onKeyUp = (event: KeyboardEvent) => {
      if (event.key === "Alt") setAltHeld(false);
    };
    const onBlur = () => setAltHeld(false);
    window.addEventListener("keydown", onKeyDown, true);
    window.addEventListener("keyup", onKeyUp);
    window.addEventListener("blur", onBlur);
    return () => {
      window.removeEventListener("keydown", onKeyDown, true);
      window.removeEventListener("keyup", onKeyUp);
      window.removeEventListener("blur", onBlur);
    };
  }, [pinnedCard]);

  const inspectApi = useMemo<VignetteInspectApi>(
    () => ({
      openPinned(card) {
        setPinnedCard(card);
      },
      setHovered(card, altKey) {
        setHoverTarget(card);
        setAltHeld(altKey);
      },
    }),
    [],
  );

  const previewCard = pinnedCard ?? (altHeld ? hoverTarget : null);

  const handleAdvance = useCallback(() => {
    if (progress.complete || activeBanner || pinnedCard) return;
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
    activeBanner,
    pinnedCard,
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
    const canKeyboardAdvance = isFullscreenExplain || useLiveExplainScrim;
    if (!canKeyboardAdvance && !progress.complete) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (activeBanner || pinnedCard) return;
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
        canKeyboardAdvance &&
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
    useLiveExplainScrim,
    progress.complete,
    activeBanner,
    pinnedCard,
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

  // A chapter already names the lesson. Keep explicit headings and emblems.
  const heading = customLabels?.heading ?? (chapter ? "" : labels.heading);
  const headerIcon =
    titleIcon === undefined && heading ? (
      <Lightbulb className="db-tutorial-icon" aria-hidden="true" />
    ) : (
      titleIcon
    );

  const chapterBannerNode = activeBanner && (
    <div
      className="db-tutorial-chapter-banner"
      data-ready={activeBanner.canDismiss || undefined}
      style={
        {
          "--db-chapter-banner-duration": `${activeBanner.maxDurationMs}ms`,
        } as CSSProperties
      }
      role="status"
      aria-live="polite"
      onClick={(event) => {
        event.stopPropagation();
        if (activeBanner.canDismiss) {
          setBannerState((current) => ({ ...current, active: null }));
        }
      }}
    >
      <div className="db-tutorial-chapter-banner-card">
        <span className="db-tutorial-chapter-banner-rule" aria-hidden="true" />
        <span className="db-tutorial-chapter-banner-kicker">
          {activeBanner.kicker}
        </span>
        <h2 className="db-tutorial-chapter-banner-title">
          {activeBanner.title}
        </h2>
        <span className="db-tutorial-chapter-banner-rule" aria-hidden="true" />
        <span
          className="db-tutorial-chapter-banner-hint"
          data-ready={activeBanner.canDismiss || undefined}
        >
          {labels.tapToContinue}
        </span>
      </div>
    </div>
  );

  const lightboxNode = previewCard && (
    <div
      className="db-vignette-lightbox"
      data-pinned={Boolean(pinnedCard) || undefined}
      role={pinnedCard ? "dialog" : undefined}
      aria-label={pinnedCard ? previewCard.alt : undefined}
      onClick={(event) => {
        event.stopPropagation();
        setPinnedCard(null);
      }}
    >
      <div className="db-vignette-lightbox-card">
        <img src={previewCard.src} alt={previewCard.alt} />
        <span className="db-vignette-lightbox-caption">
          {previewCard.alt}
          {pinnedCard && labels.tapToClose ? ` · ${labels.tapToClose}` : ""}
        </span>
      </div>
    </div>
  );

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

  const showTitleGroup = Boolean(headerIcon || heading || chapter);
  const showChapterDots = lesson.chapters.length > 1;
  const showStepDots =
    !showChapterDots && Boolean(chapter && chapter.steps.length > 1);
  const hasProgressDots = showChapterDots || showStepDots;
  const dialogueHeader = (showTitleGroup || hasProgressDots) && (
    <div className="db-tutorial-topbar">
      {showTitleGroup && (
        <div className="db-tutorial-title-group">
          {headerIcon}
          {heading && (
            <strong className="db-tutorial-heading">{heading}</strong>
          )}
          {chapter && (
            <span className="db-tutorial-chapter-pill">{chapter.title}</span>
          )}
        </div>
      )}
      {showChapterDots && (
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
      {showStepDots && chapter && (
        <div
          className="db-tutorial-chapter-dots"
          aria-label={`Step ${progress.stepIndex + 1} of ${chapter.steps.length}`}
        >
          {chapter.steps.map((_, idx) => (
            <span
              key={idx}
              className="db-tutorial-dot"
              data-state={
                idx < progress.stepIndex
                  ? "done"
                  : idx === progress.stepIndex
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
      <VignetteInspectContext.Provider value={inspectApi}>
        <section
          ref={overlayRef}
          className="db-tutorial-stage-overlay"
          data-mode={isVignetteMode ? "vignette" : "focus"}
          aria-label={lesson.title}
          onClick={(event) => {
            if (
              (event.target as HTMLElement).closest(
                "button, [data-inspectable]",
              )
            ) {
              return;
            }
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
              <ChevronLeft className="db-tutorial-chevron" aria-hidden="true" />
            </button>
            <div className="db-tutorial-dialogue-box">
              {dialogueHeader}
              {currentPrompt?.banner && (
                <StageBanner {...currentPrompt.banner} />
              )}
              {typewriterBody}
            </div>
            {showSkip && (
              <button
                type="button"
                className="db-tutorial-skip-btn"
                onClick={onExit}
              >
                {labels.skip}
              </button>
            )}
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
            {showPromptDots && step.prompts.length > 1 && (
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
              <span>
                {isTyping ? labels.tapToFinish : labels.tapToContinue}
              </span>
              <span className="db-tutorial-tap-arrow" aria-hidden="true">
                →
              </span>
            </button>
          </footer>
          {chapterBannerNode}
          {lightboxNode}
        </section>
      </VignetteInspectContext.Provider>
    );
  }

  return (
    <VignetteInspectContext.Provider value={inspectApi}>
      <section
        ref={overlayRef}
        className="db-tutorial-coach"
        aria-label={lesson.title}
        data-kind={step?.kind}
        data-live-explain={useLiveExplainScrim || undefined}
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
            <ChevronLeft className="db-tutorial-chevron" aria-hidden="true" />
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

          {((step?.kind === "explain" && !useLiveExplainScrim) || showSkip) && (
            <div className="db-tutorial-actions">
              {step?.kind === "explain" && !useLiveExplainScrim && (
                <button
                  type="button"
                  className="db-tutorial-btn-primary"
                  onClick={handleAdvance}
                >
                  {labels.next}
                </button>
              )}
              {showSkip && (
                <button
                  type="button"
                  className="db-tutorial-skip-btn"
                  onClick={onExit}
                >
                  {labels.skip}
                </button>
              )}
            </div>
          )}
        </div>
      </section>
      {useLiveExplainScrim && (
        <div
          className="db-tutorial-explain-scrim"
          role="button"
          tabIndex={0}
          aria-label={isTyping ? labels.tapToFinish : labels.tapToContinue}
          onClick={handleAdvance}
          onKeyDown={(event) => {
            if (event.key === "Enter" || event.key === " ") {
              event.preventDefault();
              event.stopPropagation();
              handleAdvance();
            }
          }}
        >
          <span className="db-tutorial-tap-cue db-tutorial-explain-cue">
            <span>{isTyping ? labels.tapToFinish : labels.tapToContinue}</span>
            <span className="db-tutorial-tap-arrow" aria-hidden="true">
              →
            </span>
          </span>
        </div>
      )}
      {chapterBannerNode}
      {lightboxNode}
    </VignetteInspectContext.Provider>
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

export type TutorialVignetteCardMotion =
  | "none"
  | "play-in"
  | "play-win"
  | "play-lose"
  | "beaten"
  | "draft"
  | "flip"
  | "pulse";

/** Card tile primitive for animated tutorial vignettes using real game card art. */
export function TutorialVignetteCard({
  src,
  alt,
  caption,
  badge,
  callout,
  state = "default",
  motion = "none",
  size = "default",
  inspectable,
  className,
  style,
}: {
  src?: string;
  alt: string;
  caption?: ReactNode;
  badge?: ReactNode;
  /** Floating callout pill anchored above the card (e.g. a boost or discounted price). */
  callout?: ReactNode;
  state?: "default" | "glow" | "dim" | "winner" | "sideways";
  /** Declarative looping motion preset synced with vignette beats. */
  motion?: TutorialVignetteCardMotion;
  /** Visual card scale (`"large"` for centered signature-card focus callouts). */
  size?: "default" | "large";
  /** Allow click-to-enlarge and Alt+hover inspection inside TutorialOverlay (defaults to true when `src` is provided). */
  inspectable?: boolean;
  className?: string;
  style?: CSSProperties;
}) {
  const inspectContext = useContext(VignetteInspectContext);
  const canInspect = Boolean(src && inspectContext && inspectable !== false);

  return (
    <figure
      className={
        className ? `db-vignette-card ${className}` : "db-vignette-card"
      }
      data-state={state}
      data-motion={motion !== "none" ? motion : undefined}
      data-size={size !== "default" ? size : undefined}
      style={style}
    >
      {callout && <span className="db-vignette-card-callout">{callout}</span>}
      <div
        className="db-vignette-card-frame"
        data-inspectable={canInspect || undefined}
        role={canInspect ? "button" : undefined}
        tabIndex={canInspect ? 0 : undefined}
        aria-label={canInspect ? `Inspect ${alt}` : undefined}
        title={canInspect ? "Click or hold Alt to enlarge" : undefined}
        onClick={
          canInspect && src
            ? (event) => {
                event.stopPropagation();
                inspectContext?.openPinned({ src, alt });
              }
            : undefined
        }
        onKeyDown={
          canInspect && src
            ? (event) => {
                if (event.key === "Enter" || event.key === " ") {
                  event.preventDefault();
                  event.stopPropagation();
                  inspectContext?.openPinned({ src, alt });
                }
              }
            : undefined
        }
        onMouseEnter={
          canInspect && src
            ? (event) => inspectContext?.setHovered({ src, alt }, event.altKey)
            : undefined
        }
        onMouseMove={
          canInspect && src
            ? (event) => inspectContext?.setHovered({ src, alt }, event.altKey)
            : undefined
        }
        onMouseLeave={
          canInspect ? () => inspectContext?.setHovered(null, false) : undefined
        }
      >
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
  animate = "enter",
  children,
  className,
}: {
  tone?: "accent" | "win" | "warn" | "neutral";
  /** `"enter"` zooms in once; `"beat"` pulses in sync with looping vignette plays. */
  animate?: "enter" | "beat";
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
      data-animate={animate !== "enter" ? animate : undefined}
    >
      {children}
    </div>
  );
}

/** Baseline-aligned inline icon for use inside vignette prompts, pills, badges, and score pops. */
export function TutorialInlineIcon({
  src,
  alt = "",
  className,
}: {
  src: string;
  alt?: string;
  className?: string;
}) {
  return (
    <img
      className={
        className
          ? `db-tutorial-inline-icon ${className}`
          : "db-tutorial-inline-icon"
      }
      src={src}
      alt={alt}
      aria-hidden={alt === "" || undefined}
      draggable={false}
    />
  );
}

export interface TutorialFlowStep {
  label: ReactNode;
  detail?: ReactNode;
  number?: ReactNode;
}

/** Vertical animated round/turn phase flow diagram with an optional side loop-back rail. */
export function TutorialVignetteFlow({
  steps,
  loopLabel,
  ariaLabel = "Round flow",
  className,
}: {
  steps: readonly TutorialFlowStep[];
  loopLabel?: ReactNode;
  ariaLabel?: string;
  className?: string;
}) {
  return (
    <div
      className={
        className ? `db-vignette-flow ${className}` : "db-vignette-flow"
      }
    >
      <div
        className="db-vignette-flow-steps"
        role="list"
        aria-label={ariaLabel}
      >
        {steps.map((item, idx) => (
          <div
            key={idx}
            className="db-vignette-flow-item"
            role="listitem"
            style={{ "--db-step-i": idx } as CSSProperties}
          >
            <div className="db-vignette-flow-node">
              <span className="db-vignette-flow-num">
                {item.number ?? idx + 1}
              </span>
              <div className="db-vignette-flow-text">
                <strong>{item.label}</strong>
                {item.detail && <small>{item.detail}</small>}
              </div>
            </div>
            {idx < steps.length - 1 && (
              <span className="db-vignette-flow-arrow" aria-hidden="true">
                ↓
              </span>
            )}
          </div>
        ))}
      </div>
      {loopLabel && (
        <div className="db-vignette-flow-loop">
          <span className="db-vignette-flow-loop-line" aria-hidden="true" />
          <span className="db-vignette-flow-loop-tag">{loopLabel}</span>
        </div>
      )}
    </div>
  );
}

/** Mini play mat container for trick, clash, or card-play vignette beats. */
export function TutorialVignetteMat({
  children,
  className,
}: {
  children: ReactNode;
  className?: string;
}) {
  return (
    <div
      className={className ? `db-vignette-mat ${className}` : "db-vignette-mat"}
    >
      {children}
    </div>
  );
}

/** Card slot inside a TutorialVignetteMat, with optional dashed target outline and hint label. */
export function TutorialVignetteSlot({
  hint,
  target = false,
  children,
  className,
}: {
  hint?: ReactNode;
  target?: boolean;
  children?: ReactNode;
  className?: string;
}) {
  return (
    <div
      className={
        className ? `db-vignette-slot ${className}` : "db-vignette-slot"
      }
      data-target={target || undefined}
    >
      {hint && <span className="db-vignette-slot-hint">{hint}</span>}
      {children}
    </div>
  );
}

export interface TutorialFanCard {
  id?: string;
  src?: string;
  alt: string;
  badge?: ReactNode;
  caption?: ReactNode;
  /** Highlight or play role within the fanned hand. */
  role?: "default" | "legal" | "locked" | "play";
  inspectable?: boolean;
}

/** Natural left-to-right overlapping hand fan keeping every top-left card index readable. */
export function TutorialVignetteFan({
  cards,
  ariaLabel = "Sample hand",
  className,
}: {
  cards: readonly TutorialFanCard[];
  ariaLabel?: string;
  className?: string;
}) {
  const mid = (cards.length - 1) / 2;
  return (
    <div
      className={className ? `db-vignette-fan ${className}` : "db-vignette-fan"}
      aria-label={ariaLabel}
    >
      {cards.map((card, idx) => (
        <div
          key={card.id ?? `${card.alt}-${idx}`}
          className="db-vignette-fan-card"
          data-role={card.role ?? "default"}
          style={
            {
              "--db-fan-pos": idx - mid,
              zIndex: idx + 1,
            } as CSSProperties
          }
        >
          <TutorialVignetteCard
            src={card.src}
            alt={card.alt}
            badge={card.badge}
            caption={card.caption}
            inspectable={card.inspectable}
          />
        </div>
      ))}
    </div>
  );
}

/** Horizontal shelf or comparison row with optional zero-jump sequential highlight wave. */
export function TutorialVignetteRow({
  stagger = false,
  gap = "md",
  children,
  className,
}: {
  /** Sequentially highlight direct children in a clean loop with no initial jump. */
  stagger?: boolean;
  gap?: "sm" | "md" | "lg";
  children: ReactNode;
  className?: string;
}) {
  return (
    <div
      className={className ? `db-vignette-row ${className}` : "db-vignette-row"}
      data-stagger={stagger || undefined}
      data-gap={gap}
    >
      {children}
    </div>
  );
}

/** Animated sequential pip/threshold meter for bids, HP, action points, or bust states. */
export function TutorialVignetteMeter({
  count,
  overCount = 0,
  tone = "win",
  label,
  ariaLabel,
  className,
}: {
  /** Number of target pips that fill sequentially. */
  count: number;
  /** Optional overflow pips rendered in warn tone (e.g., overtrick or bust). */
  overCount?: number;
  tone?: "accent" | "win" | "warn";
  label?: ReactNode;
  ariaLabel?: string;
  className?: string;
}) {
  const targetPips = Math.max(0, Math.trunc(count));
  const overflowPips = Math.max(0, Math.trunc(overCount));
  return (
    <div
      className={
        className ? `db-vignette-meter ${className}` : "db-vignette-meter"
      }
      data-tone={overflowPips > 0 ? "warn" : tone}
      role={ariaLabel ? "img" : undefined}
      aria-label={ariaLabel}
      style={{ "--db-pip-count": targetPips + overflowPips } as CSSProperties}
    >
      {Array.from({ length: targetPips }, (_, idx) => (
        <span
          key={`pip-${idx}`}
          className="db-vignette-pip"
          data-tone={tone}
          style={{ "--db-pip-i": idx } as CSSProperties}
          aria-hidden="true"
        />
      ))}
      {Array.from({ length: overflowPips }, (_, idx) => (
        <span
          key={`over-${idx}`}
          className="db-vignette-pip"
          data-tone="warn"
          data-overflow="true"
          style={{ "--db-pip-i": targetPips + idx } as CSSProperties}
          aria-hidden="true"
        />
      ))}
      {label && <span className="db-vignette-meter-label">{label}</span>}
    </div>
  );
}

/** Compact priority or turn-order strip with arrow separators and an active pill highlight. */
export function TutorialVignetteOrder({
  items,
  activeIndex = 0,
  className,
}: {
  items: readonly ReactNode[];
  activeIndex?: number;
  className?: string;
}) {
  return (
    <div
      className={
        className ? `db-vignette-order ${className}` : "db-vignette-order"
      }
    >
      {items.map((item, idx) => (
        <span key={idx} className="db-vignette-order-entry">
          <span
            className="db-vignette-order-pill"
            data-active={idx === activeIndex || undefined}
          >
            {item}
          </span>
          {idx < items.length - 1 && (
            <span className="db-vignette-order-arrow" aria-hidden="true">
              →
            </span>
          )}
        </span>
      ))}
    </div>
  );
}
