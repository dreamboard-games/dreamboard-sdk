import { useEffect, type ReactNode } from "react";
import { TableSheet } from "./table-stage";

export interface CardReaderSheetAction<T> {
  readonly label: string;
  run(card: T): void;
}

export interface CardReaderSheetProps<T> {
  readonly cards: readonly T[];
  readonly currentId: string | undefined;
  getCardId(card: NoInfer<T>): string;
  getCardLabel(card: NoInfer<T>): string;
  renderCard(card: NoInfer<T>): ReactNode;
  onBrowse(card: NoInfer<T>): void;
  onClose(): void;
  readonly action?: CardReaderSheetAction<NoInfer<T>>;
  readonly unavailableLabel?: string;
  readonly closeLabel?: string;
  readonly previousLabel?: string;
  readonly nextLabel?: string;
  readonly className?: string;
}

function ReaderChevron({ direction }: { direction: "left" | "right" }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2.2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      {direction === "left" ? (
        <path d="m15 18-6-6 6-6" />
      ) : (
        <path d="m9 18 6-6-6-6" />
      )}
    </svg>
  );
}

/**
 * Browseable card inspection sheet: tap any card to read it large, step through
 * sibling cards with buttons or arrow keys, and optionally run a single action.
 */
export function CardReaderSheet<T>({
  cards,
  currentId,
  getCardId,
  getCardLabel,
  renderCard,
  onBrowse,
  onClose,
  action,
  unavailableLabel,
  closeLabel = "Close",
  previousLabel = "Previous card",
  nextLabel = "Next card",
  className,
}: CardReaderSheetProps<T>) {
  const index =
    currentId === undefined
      ? -1
      : cards.findIndex((item) => getCardId(item) === currentId);
  const current = index >= 0 ? cards[index] : undefined;
  const multiple = cards.length > 1;

  const step = (delta: number) => {
    if (!multiple || index < 0) return;
    const next = cards[(index + delta + cards.length) % cards.length];
    if (next !== undefined) onBrowse(next);
  };

  useEffect(() => {
    if (!current || !multiple) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "ArrowLeft" || event.key === "ArrowRight") {
        event.preventDefault();
        event.stopPropagation();
        step(event.key === "ArrowLeft" ? -1 : 1);
      }
    };
    window.addEventListener("keydown", onKeyDown, true);
    return () => window.removeEventListener("keydown", onKeyDown, true);
  });

  const label = current ? getCardLabel(current) : undefined;

  return (
    <TableSheet
      open={Boolean(current)}
      title={label}
      closeLabel={closeLabel}
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
    >
      {current && (
        <div
          className={
            className ? `db-card-reader ${className}` : "db-card-reader"
          }
        >
          <div className="db-card-reader-stage">
            {multiple && (
              <button
                type="button"
                className="db-card-reader-nav"
                aria-label={previousLabel}
                onClick={() => step(-1)}
              >
                <ReaderChevron direction="left" />
              </button>
            )}
            <div className="db-card-reader-face">{renderCard(current)}</div>
            {multiple && (
              <button
                type="button"
                className="db-card-reader-nav"
                aria-label={nextLabel}
                onClick={() => step(1)}
              >
                <ReaderChevron direction="right" />
              </button>
            )}
          </div>
          {multiple && (
            <div
              className="db-card-reader-count"
              aria-live="polite"
              aria-atomic="true"
            >
              <span className="sr-only">{label}, </span>
              {index + 1} / {cards.length}
            </div>
          )}
          {action ? (
            <button
              type="button"
              className="db-card-reader-action"
              onClick={() => {
                onClose();
                action.run(current);
              }}
            >
              {action.label}
            </button>
          ) : unavailableLabel ? (
            <span className="db-card-reader-unavailable">
              {unavailableLabel}
            </span>
          ) : null}
        </div>
      )}
    </TableSheet>
  );
}
