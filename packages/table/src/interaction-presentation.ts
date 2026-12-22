import type {
  InteractionAvailability,
  RuntimeJson,
} from "@dreamboard-games/sdk";
import { freePlayErrors, freePlayPlayer } from "./free-play-messages";
import { freePlaySlotId } from "./free-play-slot";
import type { GameModel } from "./runtime";
import { useTablePresentation } from "./table-locale";
import { tableMessages } from "./table-messages";

export function useInteractionPresentation() {
  const { locale, messages, actionLabel, freePlayAction } =
    useTablePresentation();

  function reason(
    interactionKey: string,
    fallback: string | undefined,
    code?: string,
  ) {
    if (locale === "en") return fallback ?? code;
    if (
      code === "NOT_YOUR_TURN" &&
      (fallback === undefined || fallback === tableMessages.en.notYourTurn)
    )
      return messages.notYourTurn;
    if (
      code === "NO_LEGAL_INPUT" &&
      (fallback === undefined || fallback === tableMessages.en.noLegalInput)
    )
      return messages.noLegalInput;
    const tool = freePlayAction(interactionKey);
    if (
      (code === "action-unavailable" || tool) &&
      fallback === tableMessages.en.interactionUnavailable
    )
      return messages.interactionUnavailable;
    if (tool === "increaseCounter" || tool === "decreaseCounter") {
      if (fallback === freePlayErrors.counterOwner.en)
        return freePlayErrors.counterOwner[locale];
      if (fallback === freePlayErrors.counterZero.en)
        return freePlayErrors.counterZero[locale];
    }
    if (tool === "createCopy" && fallback === freePlayErrors.copyLimit.en)
      return freePlayErrors.copyLimit[locale];
    if (
      (tool === "reorder" || tool === "place") &&
      fallback === freePlayErrors[tool].en
    )
      return freePlayErrors[tool][locale];
    return fallback;
  }

  return {
    actionLabel,
    choiceLabel(
      game: GameModel,
      interactionKey: string,
      inputKey: string,
      { value, label }: { value: RuntimeJson; label: string },
    ) {
      if (locale === "en" || typeof value !== "string") return label;
      const tool = freePlayAction(interactionKey);
      const order = game.snapshot?.frame.players ?? [];
      if (
        (tool === "increaseCounter" || tool === "decreaseCounter") &&
        inputKey === "playerId"
      ) {
        const index = order.indexOf(value);
        return index >= 0 && label === freePlayPlayer.en(index)
          ? freePlayPlayer[locale](index)
          : label;
      }
      if (
        (tool === "move" && inputKey === "destination") ||
        (tool === "draw" &&
          (inputKey === "source" || inputKey === "destination")) ||
        (tool === "shuffle" && inputKey === "slot")
      ) {
        const zones = game.zones.getAll();
        for (const [index, playerId] of order.entries()) {
          // A hidden hand may only be projected for the viewer. Its zone ID
          // still identifies the matching hand in an eligible destination.
          const zone = zones.find(
            ({ id }) => freePlaySlotId(id, playerId) === value,
          );
          if (!zone) continue;
          const name = zone.metadata?.name ?? zone.id;
          if (label === `${name} · ${freePlayPlayer.en(index)}`)
            return `${name} · ${freePlayPlayer[locale](index)}`;
        }
      }
      return label;
    },
    unavailableReason(
      action:
        { key: string; getAvailability(): InteractionAvailability } | undefined,
    ) {
      if (!action) return;
      const availability = action.getAvailability();
      if (availability.status === "available") return;
      const code =
        availability.status === "notYourTurn"
          ? "NOT_YOUR_TURN"
          : availability.code;
      return reason(action.key, availability.reason, code);
    },
    submitError(
      key: string,
      error: { message?: string; code?: string },
      fallback: string,
    ) {
      return reason(key, error.message, error.code) ?? fallback;
    },
  };
}
