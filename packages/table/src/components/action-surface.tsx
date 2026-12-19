import { Popover } from "@base-ui/react/popover";
import type { LucideIcon } from "lucide-react";
import {
  createContext,
  useContext,
  type ComponentProps,
  type CSSProperties,
} from "react";
import type { CardActionsLayout } from "../types";
import { Button } from "../ui/button";

// Portals inherit React context but sit outside the table's CSS scope.
export const TableActionsContext = createContext<{
  layout: CardActionsLayout;
  style?: CSSProperties;
}>({ layout: "menu" });

export function useActionSurface(className: string) {
  const { layout, style } = useContext(TableActionsContext);
  return layout === "toolbar"
    ? { className: `db-action-surface ${className}`, style }
    : { className };
}

export function tooltipFor(label: string, keys: readonly string[]) {
  return keys.length
    ? `${label} (${keys.map((k) => k.toUpperCase()).join(" / ")})`
    : label;
}

export function ToolbarContents({
  icon: Icon,
  label,
}: {
  icon: LucideIcon;
  label: string;
}) {
  return (
    <>
      <Icon size={17} strokeWidth={1.85} aria-hidden="true" />
      <span className="db-toolbar-caption">{label}</span>
    </>
  );
}

const InActionToolbar = createContext(false);

export function ActionPopover({
  children,
  ...props
}: ComponentProps<typeof Popover.Popup>) {
  const { layout, style } = useContext(TableActionsContext);
  const toolbar = layout === "toolbar";
  return (
    <Popover.Popup
      initialFocus
      className={
        toolbar ? "db-action-surface db-card-toolbar" : "db-card-actions"
      }
      style={toolbar ? style : undefined}
      {...props}
    >
      {toolbar ? (
        <InActionToolbar.Provider value>
          <div className="db-card-toolbar-row">{children}</div>
        </InActionToolbar.Provider>
      ) : (
        <>
          <Popover.Arrow className="db-card-action-arrow" />
          {children}
        </>
      )}
    </Popover.Popup>
  );
}

/** Also used as a Base UI trigger or close button, and outside a pile in the dock. */
export function ActionButton({
  icon,
  label,
  keys = [],
  primary = false,
  ...props
}: ComponentProps<"button"> & {
  icon: LucideIcon;
  label: string;
  keys?: readonly string[];
  primary?: boolean;
}) {
  const toolbar = useContext(InActionToolbar);
  if (toolbar)
    return (
      <button
        type="button"
        {...props}
        className="db-toolbar-item"
        title={tooltipFor(label, keys)}
        aria-keyshortcuts={keys.join(" ") || undefined}
      >
        <ToolbarContents icon={icon} label={label} />
      </button>
    );
  return (
    <Button type="button" variant={primary ? "default" : "outline"} {...props}>
      {label}
      {keys.map((key) => (
        <kbd key={key} aria-hidden="true" className="db-kbd ml-2">
          {key}
        </kbd>
      ))}
    </Button>
  );
}
