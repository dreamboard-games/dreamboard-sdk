import { useTableMessages } from "../table-locale";
import { cn } from "cn";
import type { ComponentProps, ReactNode } from "react";
export type EventDisplay = { id: string; summary: string; detail?: ReactNode };
export type EventLogProps = ComponentProps<"ol"> & {
  events: readonly EventDisplay[];
  emptyMessage?: string;
};
/** Static history: the caller decides whether newly appended events need announcements. */
export function EventLog({
  events,
  emptyMessage,
  className = "",
  ...props
}: EventLogProps) {
  const text = useTableMessages();
  return (
    <ol
      aria-label={text.gameEvents}
      {...props}
      className={cn("db-event-log m-0 list-none p-0", className)}
    >
      {events.length === 0 ? (
        <li className="db-empty border-b border-border py-3 text-muted-foreground">
          {emptyMessage === undefined ? text.noEvents : emptyMessage}
        </li>
      ) : (
        events.map((event) => (
          <li className="border-b border-border py-3" key={event.id}>
            <span>{event.summary}</span>
            {event.detail && (
              <small className="mt-1 block text-muted-foreground">
                {event.detail}
              </small>
            )}
          </li>
        ))
      )}
    </ol>
  );
}
