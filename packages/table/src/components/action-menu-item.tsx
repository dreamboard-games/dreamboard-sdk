import { Menu } from "@base-ui/react/menu";
import type { ComponentProps } from "react";
import type { LucideIcon } from "lucide-react";

/** Base UI owns menu navigation, selection and dismissal. */
export function ActionMenuItem(props: ComponentProps<typeof Menu.Item>) {
  return <Menu.Item className="db-action-menu-item" {...props} />;
}

export function ActionContents({
  icon: Icon,
  label,
  keys = [],
}: {
  icon?: LucideIcon;
  label: string;
  keys?: readonly string[];
}) {
  return (
    <>
      {Icon && (
        <span className="db-action-menu-icon" aria-hidden="true">
          <Icon size={18} strokeWidth={1.75} />
        </span>
      )}
      <span>{label}</span>
      <span className="db-action-menu-keys" aria-hidden="true">
        {keys.map((key) => (
          <kbd key={key} className="db-kbd">
            {key}
          </kbd>
        ))}
      </span>
    </>
  );
}
