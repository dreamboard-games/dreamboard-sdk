import { Dialog } from "@base-ui/react/dialog";
import { useState } from "react";
import { useGame } from "../runtime";
import { Button } from "../ui/button";
import { Stepper } from "./interaction-form";

/** Opens a count dialog for a shared pile bound to a freePlayTools.deal interaction. */
export function FreePlayDealButton({
  interaction,
  source,
}: {
  interaction: string;
  source: string;
}) {
  const game = useGame();
  const count = game.zones.find(source, "table")?.count ?? 0;
  const players = game.players.getAll().length;
  const max = Math.floor(count / players);
  const action = game.interactions.find(interaction);
  const [open, setOpen] = useState(false);
  const [amount, setAmount] = useState<number | undefined>(1);
  const [error, setError] = useState("");
  const available = !!action?.getIsAvailable() && max >= 1;
  const valid =
    amount !== undefined &&
    Number.isInteger(amount) &&
    amount >= 1 &&
    amount <= max;
  const busy = action?.getStatus() === "submitting";
  async function submit() {
    if (!action || !valid || busy || !available) return;
    try {
      const result = await action.submit({ source, cardsPerPlayer: amount });
      if (result.accepted) setOpen(false);
      else setError(result.message ?? result.errorCode);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : String(cause));
    }
  }
  return (
    <Dialog.Root
      open={open}
      onOpenChange={(next) => {
        if (next) {
          setAmount(1);
          setError("");
        }
        setOpen(next);
      }}
    >
      <Dialog.Trigger
        render={<Button variant="outline" disabled={!available} />}
      >
        Deal…
      </Dialog.Trigger>
      <Dialog.Portal>
        <Dialog.Backdrop className="db-table-action-backdrop" />
        <Dialog.Popup
          className="db-table-action-dialog"
          onKeyDown={(event) => {
            if (
              event.key === "Enter" &&
              event.target instanceof HTMLInputElement
            ) {
              event.preventDefault();
              void submit();
            }
          }}
        >
          <Dialog.Title className="db-table-action-title">
            Deal cards
          </Dialog.Title>
          <Dialog.Description className="db-table-action-description">
            Each of the {players} players gets the same number from the top.
          </Dialog.Description>
          <Stepper
            label="Cards per player"
            value={amount}
            onChange={setAmount}
            bounds={{ min: 1, max, step: 1 }}
            disabled={busy}
          />
          <p role="status" className="db-table-action-hint">
            {valid
              ? `${count - amount * players} left in the pile`
              : max > 0
                ? `Enter a whole number from 1 to ${max}.`
                : "Too few cards to deal to every player."}
          </p>
          {error && <p role="alert">{error}</p>}
          <div className="db-table-action-controls">
            <Dialog.Close render={<Button variant="outline" />}>
              Cancel
            </Dialog.Close>
            <Button
              disabled={!available || !valid || busy}
              onClick={() => void submit()}
            >
              {valid ? `Deal ${amount * players} cards` : "Deal"}
            </Button>
          </div>
        </Dialog.Popup>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
