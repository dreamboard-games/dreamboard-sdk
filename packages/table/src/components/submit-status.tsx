import { useGame } from "../runtime";
import { useTableMessages } from "../table-locale";
import { useControlPreview } from "./action-preview";
import { usePendingFor } from "./use-pending-for";

/** Covers unbound commands and controls which disappear during submission. */
export function SubmitStatus() {
  const { pending, owned, active } = useControlPreview();
  const requestId = useGame((game) => game.request?.clientActionId);
  const id = pending ? requestId : undefined;
  const text = useTableMessages();
  const slow = usePendingFor(id);
  const waiting = usePendingFor(id, 1500);
  if (!slow || (owned && !(active && waiting))) return null;
  return (
    <div role="status" className="db-submit-status">
      {waiting ? text.waitingForConfirmation : text.submitting}
    </div>
  );
}
