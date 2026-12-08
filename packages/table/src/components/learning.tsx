import { StageBanner } from "./presentation";
import type { ReactNode } from "react";
import type {
  TutorialDefinition,
  TutorialProgress,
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

const englishLabels = {
  next: "Continue",
  skip: "Skip tutorial",
  replay: "Replay",
  exit: "Back to game",
  complete: "Ready to play",
};

export function TutorialOverlay({
  lesson,
  progress,
  onNext,
  onExit,
  onReplay,
  labels = englishLabels,
}: {
  lesson: TutorialDefinition;
  progress: TutorialProgress;
  onNext(): void;
  onExit(): void;
  onReplay(): void;
  labels?: typeof englishLabels;
}) {
  const step = lesson.steps[progress.stepIndex];
  const spotlight =
    !progress.complete && step && "spotlight" in step
      ? step.spotlight
      : undefined;
  return (
    <section className="db-tutorial-coach" aria-label={lesson.title}>
      {spotlight && (
        <style>{`[data-spotlight="${CSS.escape(spotlight)}"] { outline: 3px solid var(--ring); outline-offset: -3px; }`}</style>
      )}
      <div className="db-tutorial-copy">
        {!progress.complete && step?.kind === "explain" && step.banner && (
          <StageBanner {...step.banner} />
        )}
        <div role="status" aria-live="polite" aria-atomic="true">
          <strong>{progress.complete ? labels.complete : lesson.title}</strong>
          {!progress.complete && (
            <span className="db-tutorial-position">
              {progress.stepIndex + 1} / {lesson.steps.length}
            </span>
          )}
          {!progress.complete && <p>{progress.hint ?? step?.message}</p>}
        </div>
      </div>
      <div className="db-tutorial-actions">
        {progress.complete ? (
          <>
            <button type="button" onClick={onExit}>
              {labels.exit}
            </button>
            <button type="button" onClick={onReplay}>
              {labels.replay}
            </button>
          </>
        ) : (
          <>
            {step?.kind === "explain" && (
              <button type="button" onClick={onNext}>
                {labels.next}
              </button>
            )}
            <button type="button" onClick={onExit}>
              {labels.skip}
            </button>
          </>
        )}
      </div>
    </section>
  );
}
