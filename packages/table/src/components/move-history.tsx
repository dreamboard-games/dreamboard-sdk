import type { ReactNode } from "react";

export type MoveHistoryTone = "neutral" | "good" | "bad" | "accent";

export interface MoveHistoryEntry {
  readonly id: string;
  readonly title: ReactNode;
  readonly detail?: ReactNode;
  readonly route?: ReactNode;
  readonly icon?: ReactNode;
  readonly tone?: MoveHistoryTone;
}

export interface MoveHistoryGroup {
  readonly key: string;
  readonly actor: ReactNode;
  readonly color?: string;
  readonly badge?: ReactNode;
  readonly entries: readonly MoveHistoryEntry[];
}

export interface MoveHistoryProps {
  readonly title?: ReactNode;
  readonly groups: readonly MoveHistoryGroup[];
  readonly emptyMessage?: ReactNode;
  readonly className?: string;
}

/**
 * Compact, turn-grouped move history feed with icon slots, tones, and a bounded
 * scrollable viewport so surrounding HUD elements never shift.
 */
export function MoveHistory({
  title = "History",
  groups,
  emptyMessage = "Moves will appear here.",
  className = "",
}: MoveHistoryProps) {
  return (
    <section
      className={`db-move-history ${className}`.trim()}
      aria-label={typeof title === "string" ? title : "Move history"}
    >
      {title && <div className="db-move-history-head">{title}</div>}
      <div className="db-move-history-scroll">
        {groups.length === 0 ? (
          <p className="db-move-history-empty">{emptyMessage}</p>
        ) : (
          groups.map((group) => (
            <div key={group.key} className="db-move-history-group">
              <div className="db-move-history-group-head">
                {group.color && (
                  <span
                    className="db-move-history-swatch"
                    style={{ backgroundColor: group.color }}
                    aria-hidden="true"
                  />
                )}
                <span className="db-move-history-actor">{group.actor}</span>
                {group.badge !== undefined && group.badge !== null && (
                  <span className="db-move-history-badge">{group.badge}</span>
                )}
              </div>
              <ul className="db-move-history-list">
                {group.entries.map((entry) => (
                  <li
                    key={entry.id}
                    className="db-move-history-item"
                    data-tone={entry.tone ?? "neutral"}
                  >
                    {entry.icon && (
                      <span className="db-move-history-icon" aria-hidden="true">
                        {entry.icon}
                      </span>
                    )}
                    <div className="db-move-history-main">
                      <span className="db-move-history-title">
                        {entry.title}
                      </span>
                      {entry.detail && (
                        <span className="db-move-history-detail">
                          {entry.detail}
                        </span>
                      )}
                    </div>
                    {entry.route && (
                      <span className="db-move-history-route">
                        {entry.route}
                      </span>
                    )}
                  </li>
                ))}
              </ul>
            </div>
          ))
        )}
      </div>
    </section>
  );
}
