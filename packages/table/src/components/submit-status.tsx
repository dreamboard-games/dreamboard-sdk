import { useEffect, useState } from "react";
import { useGame } from "../runtime";
import { useTableMessages } from "../table-locale";
import { useControlPreview } from "./action-preview";

/** Covers unbound commands and controls which disappear during submission. */
export function SubmitStatus() {
  const { pending, owned, active } = useControlPreview();
  const id = useGame((game) => game.request?.clientActionId);
  const text = useTableMessages();
  const [waitingFor, setWaitingFor] = useState<string>();
  useEffect(() => {
    if (!pending || !id) return;
    const timer = setTimeout(() => setWaitingFor(id), 1500);
    return () => clearTimeout(timer);
  }, [pending, id]);
  const waiting = id && waitingFor === id;
  if (!pending || (owned && !(active && waiting))) return null;
  return (
    <div role="status" className="db-submit-status">
      {waiting ? text.waitingForConfirmation : text.submitting}
    </div>
  );
}
