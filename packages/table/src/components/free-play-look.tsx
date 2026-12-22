import { Dialog } from "@base-ui/react/dialog";
import { Popover } from "@base-ui/react/popover";
import { ScanSearch, Search } from "lucide-react";
import { useState, type ReactNode } from "react";
import { freePlaySlotId } from "../free-play-slot";
import type { FreePlayView } from "../free-play-state";
import { useInteractionPresentation } from "../interaction-presentation";
import { useGame, type GameModel } from "../runtime";
import { useTableMessages } from "../table-locale";
import { Button } from "../ui/button";
import { Input } from "../ui/input";
import { ActionButton, useActionSurface } from "./action-surface";
import { Card } from "./card";
import { Stepper } from "./interaction-form";

type Action = NonNullable<ReturnType<GameModel["interactions"]["find"]>>;

/** Submits a look action and keeps the reason when the table refuses it. */
function useLookSubmit() {
  const text = useTableMessages();
  const { submitError } = useInteractionPresentation();
  const [error, setError] = useState<string | null>(null);
  return {
    error,
    clear: () => setError(null),
    async submit(action: Action, params: Parameters<Action["submit"]>[0]) {
      setError(null);
      try {
        const result = await action.submit(params);
        if (!result.accepted)
          setError(
            submitError(
              action.key,
              { message: result.message, code: result.errorCode },
              text.lookFailed,
            ),
          );
        return result.accepted;
      } catch (cause) {
        setError(cause instanceof Error ? cause.message : String(cause));
        return false;
      }
    },
  };
}

/** Asks how many top cards to look at. Put it in a deck's `draw.menu`. */
export function FreePlayLookButton({
  interaction,
  source,
  host = "table",
}: {
  interaction: string;
  source: string;
  host?: string;
}) {
  const dialog = useActionSurface("db-table-action-dialog");
  const text = useTableMessages();
  const game = useGame();
  const max = game.zones.find(source, host)?.count ?? 0;
  const action = game.interactions.find(interaction);
  const [open, setOpen] = useState(false);
  const [amount, setAmount] = useState<number | undefined>(1);
  const { error, clear, submit } = useLookSubmit();
  const available = !!action?.getIsAvailable() && max >= 1;
  const valid =
    amount !== undefined &&
    Number.isInteger(amount) &&
    amount >= 1 &&
    amount <= max;
  const busy = action?.getStatus() === "submitting";
  async function look() {
    if (!action || !available || !valid || busy) return;
    if (
      await submit(action, {
        source: freePlaySlotId(source, host),
        count: amount,
      })
    )
      setOpen(false);
  }
  return (
    <Dialog.Root
      open={open}
      onOpenChange={(next) => {
        if (next) {
          setAmount(Math.min(3, max));
          clear();
        }
        setOpen(next);
      }}
    >
      <Dialog.Trigger
        render={
          <ActionButton
            icon={ScanSearch}
            label={text.lookOpen}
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
              void look();
            }
          }}
        >
          <Dialog.Title className="db-table-action-title">
            {text.lookTitle}
          </Dialog.Title>
          <Dialog.Description className="db-table-action-description">
            {text.lookDescription}
          </Dialog.Description>
          <Stepper
            label={text.lookCount}
            value={amount}
            onChange={setAmount}
            bounds={{ min: 1, max, step: 1 }}
            disabled={busy}
          />
          {!valid && (
            <p role="status" className="db-table-action-hint">
              {text.wholeNumberRange(max)}
            </p>
          )}
          {error && <p role="alert">{error}</p>}
          <div className="db-table-action-controls">
            <Dialog.Close render={<Button variant="outline" />}>
              {text.cancel}
            </Dialog.Close>
            <Button
              disabled={!available || !valid || busy}
              onClick={() => void look()}
            >
              {text.look}
            </Button>
          </div>
        </Dialog.Popup>
      </Dialog.Portal>
    </Dialog.Root>
  );
}

/** Starts a private search. Put it in a deck's `draw.menu`. */
export function FreePlaySearchButton({
  interaction,
  source,
  host = "table",
}: {
  interaction: string;
  source: string;
  host?: string;
}) {
  const text = useTableMessages();
  const props = useGame()
    .interactions.find(interaction)
    ?.getSubmitProps({ source: freePlaySlotId(source, host) });
  return (
    <Popover.Close
      render={
        <ActionButton
          icon={Search}
          label={text.searchTitle}
          disabled={props?.disabled ?? true}
          onClick={() => props?.onClick()}
        />
      }
    />
  );
}

/**
 * Shows the player the cards they are looking at. Render it once in
 * `GameTable.footer`, where it takes the table's styling. It steps aside while
 * the player cannot act, so a look left open when the turn passes never covers
 * the table, and returns with their next turn. Interactions are found by id.
 */
export function FreePlayLookDialog() {
  const game = useGame();
  const view = game.view as Pick<FreePlayView, "looks" | "lookedCards"> | null;
  const kind = view?.looks?.find(
    (entry) => entry.playerId === game.me?.id,
  )?.kind;
  const cards = view?.lookedCards ?? [];
  const byId = (id: string) =>
    game.interactions.list().find((action) => action.id === id);
  const [act, finish] =
    kind === "search"
      ? [byId("takeSearchedCard"), byId("finishSearching")]
      : [byId("placeLookedCard"), byId("finishLooking")];
  if (!kind || !act || !finish) return null;
  if (finish.getAvailability().status === "notYourTurn") return null;
  return kind === "search" ? (
    <SearchDialog cards={cards} take={act} finish={finish} />
  ) : (
    <TopCardsDialog cards={cards} place={act} finish={finish} />
  );
}

type LookedCards = NonNullable<FreePlayView["lookedCards"]>;

function LookDialog({
  title,
  description,
  busy,
  error,
  onDone,
  children,
}: {
  title: string;
  description: string;
  busy: boolean;
  error: string | null;
  onDone(): void;
  children: ReactNode;
}) {
  const dialog = useActionSurface(
    "db-table-action-dialog db-free-play-look-dialog",
  );
  const text = useTableMessages();
  return (
    <Dialog.Root
      open
      disablePointerDismissal
      onOpenChange={(next) => {
        if (!next && !busy) onDone();
      }}
    >
      <Dialog.Portal>
        <Dialog.Backdrop className="db-table-action-backdrop" />
        <Dialog.Popup {...dialog}>
          <Dialog.Title className="db-table-action-title">{title}</Dialog.Title>
          <Dialog.Description className="db-table-action-description">
            {description}
          </Dialog.Description>
          {children}
          {error && <p role="alert">{error}</p>}
          <div className="db-table-action-controls">
            <Button disabled={busy} onClick={onDone}>
              {text.lookDone}
            </Button>
          </div>
        </Dialog.Popup>
      </Dialog.Portal>
    </Dialog.Root>
  );
}

const isBusy = (...actions: Action[]) =>
  actions.some((action) => action.getStatus() === "submitting");

function TopCardsDialog({
  cards,
  place,
  finish,
}: {
  cards: LookedCards;
  place: Action;
  finish: Action;
}) {
  const text = useTableMessages();
  const { error, submit } = useLookSubmit();
  const busy = isBusy(place, finish);
  const discards = place.getInputs().some((input) => {
    const domain = input.getDomain();
    return (
      domain.type === "choice" &&
      domain.choices.some((choice) => choice.value === "discard")
    );
  });
  const places = [
    ["top", text.putOnTop],
    ["bottom", text.putOnBottom],
    ...(discards ? [["discard", text.putInDiscard] as const] : []),
  ] as const;
  return (
    <LookDialog
      title={text.lookedTitle}
      description={text.lookedDescription}
      busy={busy}
      error={error}
      onDone={() => void submit(finish, {})}
    >
      <ul className="db-free-play-look-cards">
        {cards.map((card, index) => (
          <li key={index}>
            <LookedCard card={card} />
            <div className="db-free-play-look-places">
              {places.map(([to, label]) => (
                <Button
                  key={to}
                  variant="outline"
                  size="sm"
                  disabled={busy}
                  aria-label={text.putCard(card.name ?? text.card, label)}
                  onClick={() =>
                    void submit(place, { card: String(index), to })
                  }
                >
                  {label}
                </Button>
              ))}
            </div>
          </li>
        ))}
      </ul>
    </LookDialog>
  );
}

/** Ignores case and full-width forms, so ＡＢＣ finds abc. */
const searchable = (value: string) => value.normalize("NFKC").toLowerCase();

function SearchDialog({
  cards,
  take,
  finish,
}: {
  cards: LookedCards;
  take: Action;
  finish: Action;
}) {
  const text = useTableMessages();
  const { error, submit } = useLookSubmit();
  const [query, setQuery] = useState("");
  const [shuffle, setShuffle] = useState(true);
  const busy = isBusy(take, finish);
  const params = { shuffle: shuffle ? "yes" : "no" };
  const found = cards
    .map((card, index) => ({ card, index }))
    .filter(({ card }) =>
      searchable(card.name ?? "").includes(searchable(query.trim())),
    );
  return (
    <LookDialog
      title={text.searchTitle}
      description={text.searchDescription}
      busy={busy}
      error={error}
      onDone={() => void submit(finish, params)}
    >
      <Input
        type="search"
        aria-label={text.searchName}
        placeholder={text.searchName}
        value={query}
        onChange={(event) => setQuery(event.target.value)}
      />
      {found.length === 0 && <p role="status">{text.searchEmpty}</p>}
      <ul className="db-free-play-look-cards db-free-play-search-cards">
        {found.map(({ card, index }) => (
          <li key={index}>
            <LookedCard card={card} />
            <div className="db-free-play-look-places">
              <Button
                variant="outline"
                size="sm"
                disabled={busy}
                aria-label={text.takeCard(card.name ?? text.card)}
                onClick={() =>
                  void submit(take, { card: String(index), ...params })
                }
              >
                {text.take}
              </Button>
            </div>
          </li>
        ))}
      </ul>
      <label className="db-free-play-search-shuffle">
        <input
          type="checkbox"
          checked={shuffle}
          onChange={(event) => setShuffle(event.target.checked)}
        />
        {text.searchShuffle}
      </label>
    </LookDialog>
  );
}

function LookedCard({ card }: { card: LookedCards[number] }) {
  const text = useTableMessages();
  const name = card.name ?? text.card;
  return card.frontImage ? (
    <img
      className="db-free-play-look-face"
      src={card.frontImage}
      alt={name}
      draggable={false}
    />
  ) : (
    <Card layout={false}>{name}</Card>
  );
}
