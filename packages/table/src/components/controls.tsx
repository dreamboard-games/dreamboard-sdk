import { Dialog } from "@base-ui/react/dialog";
import { Popover } from "@base-ui/react/popover";

import type { ShortcutBinding } from "@dreamboard-games/sdk";
import type { ReactNode } from "react";
import { Button } from "../ui/button";
import { Seat, type SeatNumber } from "./seat";
import { useGame, type Game, type GamePlayer } from "../runtime";
import { hostCollisionPadding } from "./host-insets";
const CHOICE_DOMAINS: readonly string[] = ["choice", "choiceList"];
const CHOICE_LEGENDS: Readonly<Record<string, string>> = {
  source: "From",
  slot: "Zone",
  destination: "To",
  to: "Position",
  counterId: "Counter",
  playerId: "Player",
  playerIds: "Players",
};

/** Complete a menu action using the SDK's live choice domains. */
export function PendingAction() {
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
        <Dialog.Popup className="db-table-action-dialog">
          <Dialog.Title className="db-table-action-title">
            {action.label}
          </Dialog.Title>
          {choices.map((input) => (
            <fieldset key={input.key} className="db-table-choice-list">
              <legend>{CHOICE_LEGENDS[input.key] ?? action.label}</legend>
              {input.getTargetOptions().map((option) => (
                <Button
                  key={JSON.stringify(option.value)}
                  variant="outline"
                  aria-pressed={option.selected}
                  {...option.props}
                >
                  {option.label}
                </Button>
              ))}
            </fieldset>
          ))}
          <div className="db-table-action-controls">
            <Dialog.Close render={<Button variant="outline" />}>
              Cancel
            </Dialog.Close>
            <Button {...action.getSubmitProps()}>Confirm</Button>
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
  const mine = player.id === game.me?.id;
  return (
    <Seat
      playerId={player.id}
      name={player.name}
      aria-label={`${player.name} seat`}
      seat={((player.index % 6) + 1) as SeatNumber}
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
            aria-label="Controls"
          />
        }
      >
        ?
      </Popover.Trigger>
      <Popover.Portal>
        <Popover.Positioner
          side="top"
          align="end"
          sideOffset={8}
          collisionPadding={hostCollisionPadding()}
          className="z-50"
        >
          <Popover.Popup className="db-card-actions db-table-controls">
            <header>
              <Popover.Title>Controls</Popover.Title>
              <Popover.Close
                className="db-table-controls-close"
                aria-label="Close controls"
              >
                ✕
              </Popover.Close>
            </header>
            <div className="db-table-controls-keys">
              <p className="db-table-controls-device">Keyboard and mouse</p>
              <ControlSection title="Cards" note="hover or focus one">
                <ControlRow label="Actions">
                  <kbd className="db-kbd">Enter</kbd>
                </ControlRow>
                {keyRows("card")}
                <ControlRow label="Inspect">
                  hold <kbd className="db-kbd">{ALT_KEY}</kbd>
                </ControlRow>
              </ControlSection>
              {pileKeys.length ? (
                <ControlSection title="Piles" note="hover or focus one">
                  {pileKeys}
                </ControlSection>
              ) : null}
              <ControlSection title="Moving">
                <ControlRow label="Move a card">drag it</ControlRow>
                <ControlRow label="Reorder your hand">drag along it</ControlRow>
                <ControlRow label="Select cards">drag empty space</ControlRow>
                <ControlRow label="Add to selection">
                  <kbd className="db-kbd">Shift</kbd> click
                </ControlRow>
                <ControlRow label="Clear selection">
                  <kbd className="db-kbd">Escape</kbd>
                </ControlRow>
              </ControlSection>
            </div>
            <div className="db-table-controls-touch">
              <p className="db-table-controls-device">Touch</p>
              <ControlSection title="Cards">
                <ControlRow label="Actions">tap</ControlRow>
                <ControlRow label="Inspect">press and hold</ControlRow>
                <ControlRow label="Move">drag</ControlRow>
              </ControlSection>
              <ControlSection title="Selecting">
                <ControlRow label="Select cards">
                  zone title → Select cards
                </ControlRow>
                <ControlRow label="Clear selection">Clear selection</ControlRow>
              </ControlSection>
              <ControlSection title="Your hand">
                <ControlRow label="Browse">slide along it</ControlRow>
              </ControlSection>
              <ControlSection title="Piles">
                <ControlRow label="Draw a card">
                  tap, or drag to your hand
                </ControlRow>
                <ControlRow label="Shuffle">pile title → Shuffle</ControlRow>
              </ControlSection>
            </div>
          </Popover.Popup>
        </Popover.Positioner>
      </Popover.Portal>
    </Popover.Root>
  );
}
