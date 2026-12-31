import { useEffect, useState } from "react";
import { useGame } from "../runtime";
import { useTableMessages } from "../table-locale";
import { useControlPreview } from "./action-preview";

/** Covers unbound commands and controls which disappear during submission. */
export function SubmitStatus() {
  const { pending, owned, active } = useControlPreview();
  const id = useGame((game) => game.request?.clientActionId);
  const text = useTableMessages();
  const [slow, setSlow] = useState<{ id: string; waiting: boolean }>();
  // Most moves settle within a frame or two. Show the status only if one lasts.
  useEffect(() => {
    if (!pending || !id) return;
    const show = setTimeout(() => setSlow({ id, waiting: false }), 300);
    const wait = setTimeout(() => setSlow({ id, waiting: true }), 1500);
    return () => {
      clearTimeout(show);
      clearTimeout(wait);
    };
  }, [pending, id]);
  if (!pending || !slow || slow.id !== id) return null;
  const { waiting } = slow;
  if (owned && !(active && waiting)) return null;
  return (
    <div role="status" className="db-submit-status">
      {waiting ? text.waitingForConfirmation : text.submitting}
    </div>
  );
}
