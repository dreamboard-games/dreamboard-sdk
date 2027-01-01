import { CircleHelp, X } from "lucide-react";
import { useActionSurface } from "./action-surface";
import { useTableMessages } from "../table-locale";
import { useInteractionPresentation } from "../interaction-presentation";
import { Dialog } from "@base-ui/react/dialog";
import { Popover } from "@base-ui/react/popover";

import type { ShortcutBinding } from "@dreamboard-games/sdk";
import type { ReactNode } from "react";
import { Button } from "../ui/button";
import { Seat, type SeatNumber } from "./seat";
import { useGame, type Game, type GamePlayer } from "../runtime";
import { hostCollisionPadding } from "./host-insets";
const CHOICE_DOMAINS: readonly string[] = ["choice", "choiceList"];
const CHOICE_LEGENDS: Readonly<
  Partial<
    Record<
      string,
      "from" | "zone" | "to" | "position" | "counter" | "player" | "players"
    >
  >
> = {
  source: "from",
  slot: "zone",
  destination: "to",
  to: "position",
  counterId: "counter",
  playerId: "player",
  playerIds: "players",
};

/** Complete a menu action using the SDK's live choice domains. */
export function PendingAction() {
  const surface = useActionSurface("db-table-action-dialog");
  const text = useTableMessages();
  const { actionLabel, choiceLabel } = useInteractionPresentation();
  const game = useGame();
  const key = game.state.activeInteraction;
  const action = key ? game.interactions.find(key) : undefined;
  const choices =
    action
      ?.getInputs()
      .filter(
        (input) =>
          CHOICE_DOMAINS.includes(input.domainType) ||
          input.kind === "position",
      ) ?? [];
  if (!action || !choices.length || action.getStatus() !== "open") return null;
  return (
    <Dialog.Root
      open
      onOpenChange={(open) => {
        if (!open) action.reset();
      }}
    >
      <Dialog.Portal>
        <Dialog.Backdrop className="db-table-action-backdrop" />
        <Dialog.Popup {...surface}>
          <Dialog.Title className="db-table-action-title">
            {actionLabel(action)}
          </Dialog.Title>
          {choices.map((input) => {
            const legend = CHOICE_LEGENDS[input.key];
            return (
              <fieldset key={input.key} className="db-table-choice-list">
                <legend>{legend ? text[legend] : actionLabel(action)}</legend>
                {input.getTargetOptions().map((option) => (
                  <Button
                    key={JSON.stringify(option.value)}
                    variant="outline"
                    aria-pressed={option.selected}
                    {...option.props}
                  >
                    {choiceLabel(game, action.key, input.key, option)}
                  </Button>
                ))}
              </fieldset>
            );
          })}
          <div className="db-table-action-controls">
            <Dialog.Close render={<Button variant="outline" />}>
              {text.cancel}
            </Dialog.Close>
            <Button {...action.getSubmitProps()}>{text.confirm}</Button>
          </div>
        </Dialog.Popup>
      </Dialog.Portal>
    </Dialog.Root>
  );
}

/** Game-agnostic seat header: active ring, optional score and card count. */
export function SeatSummary({
  player,
  cards,
  score,
}: {
  player: GamePlayer;
  cards?: number;
  score?: ReactNode;
}) {
  const game = useGame();
  const text = useTableMessages();
  const mine = player.id === game.me?.id;
  return (
    <Seat
      playerId={player.id}
      name={player.name}
      aria-label={text.seatLabel(player.name)}
      seat={((player.index % 8) + 1) as SeatNumber}
      you={mine}
      active={game.turn.activePlayerIds.includes(player.id)}
      cards={mine ? undefined : cards}
      score={score}
    />
  );
}

/** A Mac keyboard labels Alt as Option. */
export const ALT_KEY = globalThis.navigator?.userAgent.includes("Mac")
  ? "⌥"
  : "Alt";

function ControlSection({
  title,
  note,
  children,
}: {
  title: string;
  note?: string;
  children: ReactNode;
}) {
  return (
    <section className="db-table-controls-section">
      <h3>
        {title}
        {note ? <span> · {note}</span> : null}
      </h3>
      <dl>{children}</dl>
    </section>
  );
}

function ControlRow({
  label,
  children,
}: {
  label: string;
  children: ReactNode;
}) {
  return (
    <div>
      <dt>{label}</dt>
      <dd>{children}</dd>
    </div>
  );
}

/**
 * Lists the controls this device can use: keys wherever a mouse or trackpad
 * can hover, gestures wherever a finger can touch, and both on a hybrid.
 * Keys come from the game's own shortcut bindings.
 */
export function Controls({
  bindings,
}: {
  bindings: readonly ShortcutBinding<Game>[];
}) {
  const surface = useActionSurface("db-card-actions db-table-controls");
  const text = useTableMessages();
  // One row per action, however many cards or piles it targets.
  const keyRows = (target: "card" | "zone") =>
    [
      ...new Map(
        bindings
          .filter((binding) => binding.target === target)
          .map((binding) => [binding.label, binding.keys]),
      ),
    ].map(([label, keys]) => (
      <ControlRow key={label} label={label}>
        {keys.map((key) => (
          <kbd key={key} className="db-kbd">
            {key}
          </kbd>
        ))}
      </ControlRow>
    ));
  const pileKeys = keyRows("zone");
  return (
    <Popover.Root>
      <Popover.Trigger
        render={
          <button
            type="button"
            className="db-table-help"
            aria-label={text.controls}
          />
        }
      >
        <CircleHelp size={17} aria-hidden="true" />
      </Popover.Trigger>
      <Popover.Portal>
        <Popover.Positioner
          side="top"
          align="end"
          sideOffset={8}
          collisionPadding={hostCollisionPadding()}
          // The guide's height ignores the button, so slide it into view
          // where the room above the button is shorter than the guide.
          collisionAvoidance={{ side: "shift", align: "shift" }}
          className="z-50"
        >
          <Popover.Popup {...surface}>
            <header>
              <Popover.Title>{text.controls}</Popover.Title>
              <Popover.Close
                className="db-table-controls-close"
                aria-label={text.closeControls}
              >
                <X size={17} aria-hidden="true" />
              </Popover.Close>
            </header>
            <div className="db-table-controls-keys">
              <p className="db-table-controls-device">
                {text.keyboardAndMouse}
              </p>
              <ControlSection title={text.cards} note={text.hoverOrFocus}>
                <ControlRow label={text.actions}>
                  <kbd className="db-kbd">Enter</kbd>
                </ControlRow>
                {keyRows("card")}
                <ControlRow label={text.inspect}>
                  {text.holdKey(
                    <kbd key="hold" className="db-kbd">
                      {ALT_KEY}
                    </kbd>,
                  )}
                </ControlRow>
              </ControlSection>
              {pileKeys.length ? (
                <ControlSection title={text.piles} note={text.hoverOrFocus}>
                  {pileKeys}
                </ControlSection>
              ) : null}
              <ControlSection title={text.moving}>
                <ControlRow label={text.moveCard}>{text.dragCard}</ControlRow>
                <ControlRow label={text.reorderHand}>
                  {text.dragAlong}
                </ControlRow>
                <ControlRow label={text.selectCards}>
                  {text.dragEmptySpace}
                </ControlRow>
                <ControlRow label={text.addToSelection}>
                  {text.shiftClick(
                    <kbd key="click" className="db-kbd">
                      Shift
                    </kbd>,
                  )}
                </ControlRow>
                <ControlRow label={text.clearSelection}>
                  <kbd className="db-kbd">Escape</kbd>
                </ControlRow>
              </ControlSection>
            </div>
            <div className="db-table-controls-touch">
              <p className="db-table-controls-device">{text.touch}</p>
              <ControlSection title={text.cards}>
                <ControlRow label={text.actions}>{text.tap}</ControlRow>
                <ControlRow label={text.inspect}>
                  {text.pressAndHold}
                </ControlRow>
                <ControlRow label={text.move}>{text.drag}</ControlRow>
              </ControlSection>
              <ControlSection title={text.selecting}>
                <ControlRow label={text.selectCards}>
                  {text.selectFromZone}
                </ControlRow>
                <ControlRow label={text.clearSelection}>
                  {text.clearSelection}
                </ControlRow>
              </ControlSection>
              <ControlSection title={text.yourHand}>
                <ControlRow label={text.browse}>{text.slideAlong}</ControlRow>
              </ControlSection>
              <ControlSection title={text.piles}>
                <ControlRow label={text.drawCard}>
                  {text.drawGesture}
                </ControlRow>
                <ControlRow label={text.shuffle}>
                  {text.shuffleFromPile}
                </ControlRow>
              </ControlSection>
            </div>
          </Popover.Popup>
        </Popover.Positioner>
      </Popover.Portal>
    </Popover.Root>
  );
}
