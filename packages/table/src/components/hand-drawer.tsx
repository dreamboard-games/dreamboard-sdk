import { useTableMessages } from "../table-locale";
import { Hand, type HandProps } from "./hand";
export function HandDrawer({ label, ...props }: HandProps) {
  const text = useTableMessages();
  const title = label === undefined ? text.hand : label;
  return (
    <details className="db-hand-drawer" open>
      <summary className="cursor-pointer">{title}</summary>
      <Hand label={title} {...props} />
    </details>
  );
}
