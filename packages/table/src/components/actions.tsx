import { useTableMessages } from "../table-locale";
import { useInteractionPresentation } from "../interaction-presentation";
import { Button } from "../ui/button";
import { useGame } from "../runtime";
import type { GameModel as Model } from "../runtime";
export type BoundInteraction = NonNullable<
  ReturnType<Model["interactions"]["get"]>
>;
export type InteractionKey = Parameters<Model["interactions"]["get"]>[0];
export interface ActionsProps<G = unknown> {
  interaction: import("@dreamboard-games/sdk").InteractionKey<G>;
  className?: string;
}
export function Actions({ interaction: key, className }: ActionsProps) {
  const text = useTableMessages();
  const { actionLabel, unavailableReason } = useInteractionPresentation();
  const connection = useGame((game) => game.connection);
  const interaction = useGame((game) => game.interactions.find(key));
  if (!interaction) return null;
  const step = interaction.getStep();
  const blocked = unavailableReason(interaction);
  const busy = interaction.getStatus() !== "open" || connection !== "ready";
  return (
    <div
      className={`db-actions flex flex-wrap items-center gap-3 ${className ?? ""}`}
    >
      <Button className="min-h-11" {...interaction.getSubmitProps()}>
        {busy
          ? text.submitting
          : step
            ? text.continue
            : actionLabel(interaction)}
      </Button>
      {step?.canCancel && (
        <Button
          variant="outline"
          className="min-h-11"
          type="button"
          data-action="cancel"
          data-interaction={key}
          disabled={busy}
          data-disabled={busy}
          onClick={() => {
            void interaction
              .cancel()
              .then((result) => {
                if (!result.accepted) {
                  interaction.game.getOptions().onError?.(
                    new Error(result.message ?? result.errorCode, {
                      cause: result,
                    }),
                  );
                }
              })
              .catch((error) => interaction.game.getOptions().onError?.(error));
          }}
        >
          {text.cancel}
        </Button>
      )}
      <Button
        variant="outline"
        className="min-h-11"
        type="button"
        data-action="reset"
        data-interaction={key}
        disabled={busy}
        data-disabled={busy}
        onClick={() => interaction.reset()}
      >
        {text.resetSelection}
      </Button>
      {blocked && <p role="status">{blocked}</p>}
    </div>
  );
}
