import { useTableMessages } from "../table-locale";
import { useInteractionPresentation } from "../interaction-presentation";
import { CardDeal } from "./card-action-icons";
import { ActionButton, useActionSurface } from "./action-surface";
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
  const dialog = useActionSurface("db-table-action-dialog");
  const text = useTableMessages();
  const { submitError } = useInteractionPresentation();
  const game = useGame();
  const count = game.zones.find(source, "table")?.count ?? 0;
  const players = game.players.getAll().length;
  const max = Math.floor(count / players);
  const action = game.interactions.find(interaction);
  const [open, setOpen] = useState(false);
  const [amount, setAmount] = useState<number | undefined>(1);
  const [error, setError] = useState<{
    message?: string;
    code?: string;
  } | null>(null);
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
      else setError({ message: result.message, code: result.errorCode });
    } catch (cause) {
      setError({
        message: cause instanceof Error ? cause.message : String(cause),
      });
    }
  }
  return (
    <Dialog.Root
      open={open}
      onOpenChange={(next) => {
        if (next) {
          setAmount(1);
          setError(null);
        }
        setOpen(next);
      }}
    >
      <Dialog.Trigger
        render={
          <ActionButton
            icon={CardDeal}
            label={text.dealOpen}
            disabled={!available}
          />
        }
      />
      <Dialog.Portal>
        <Dialog.Backdrop className="db-table-action-backdrop" />
        <Dialog.Popup
          {...dialog}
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
            {text.dealCards}
          </Dialog.Title>
          <Dialog.Description className="db-table-action-description">
            {text.dealDescription(players)}
          </Dialog.Description>
          <Stepper
            label={text.cardsPerPlayer}
            value={amount}
            onChange={setAmount}
            bounds={{ min: 1, max, step: 1 }}
            disabled={busy}
          />
          <p role="status" className="db-table-action-hint">
            {valid
              ? text.leftInPile(count - amount * players)
              : max > 0
                ? text.wholeNumberRange(max)
                : text.tooFewToDeal}
          </p>
          {error && (
            <p role="alert">
              {submitError(interaction, error, text.dealFailed)}
            </p>
          )}
          <div className="db-table-action-controls">
            <Dialog.Close render={<Button variant="outline" />}>
              {text.cancel}
            </Dialog.Close>
            <Button
              disabled={!available || !valid || busy}
              onClick={() => void submit()}
            >
              {valid ? text.dealCount(amount * players) : text.deal}
            </Button>
          </div>
        </Dialog.Popup>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
