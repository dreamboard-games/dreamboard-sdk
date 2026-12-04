import type { AnyCard } from "@dreamboard-games/sdk";
import { Menu } from "@base-ui/react/menu";
import { ChevronDown, Minus, Plus, X } from "lucide-react";
import type { ReactNode } from "react";
import { ActionContents, ActionMenuItem } from "./components/action-menu-item";
import { hostCollisionPadding } from "./components/host-insets";
import { Seat } from "./components/seat";
import { Card, CardBack, type CardState } from "./components/card";
import { ImageCard } from "./components/image-card";
import { useGame } from "./runtime";
import type { TableZoneProps, ZoneLayout } from "./types";
import {
  freePlaySlotId,
  type FreePlayMove,
  type FreePlayView,
} from "./free-play-state";

type ZoneActions = {
  move?: string;
  reorder?: string;
  insert?: string;
  shuffle?: string;
};
type WhenBound<A, K extends PropertyKey, Props> = K extends keyof A
  ? undefined extends A[K]
    ? Partial<Props>
    : Props
  : object;
type ManualZoneProps<A extends ZoneActions> = Required<
  Pick<TableZoneProps, "isPrimaryCardAction">
> &
  WhenBound<
    A,
    "move",
    {
      fallbackDrop: {
        interaction: NonNullable<A["move"]>;
        params: { destination: string };
      };
      batchDrag: { interaction: NonNullable<A["move"]> };
      selectable: true;
    }
  > &
  WhenBound<
    A,
    "reorder",
    { reorder: { interaction: NonNullable<A["reorder"]> } }
  > &
  WhenBound<
    A,
    "insert",
    { insert: { interaction: NonNullable<A["insert"]> } }
  > &
  WhenBound<
    A,
    "shuffle",
    {
      shuffle: {
        interaction: NonNullable<A["shuffle"]>;
        params: { slot: string };
      };
    }
  >;

const tableTools = new Set([
  "move",
  "reorder",
  "place",
  "draw",
  "deal",
  "shuffle",
  "flip",
  "exhaust",
  "addDamage",
  "removeDamage",
]);

/** Pass only the interaction keys the phase registers for this zone. Literal keys survive the spread into TableZone. */
export function freePlayZoneProps<
  const A extends ZoneActions = Record<never, never>,
>(zone: { id: string }, hostId: string, bindings?: A): ManualZoneProps<A>;
export function freePlayZoneProps(
  zone: { id: string },
  hostId: string,
  bindings: ZoneActions = {},
) {
  const slot = freePlaySlotId(zone.id, hostId);
  const boundTools = Object.values(bindings);
  return {
    isPrimaryCardAction: ({ id, key }: { id: string; key: string }) =>
      !tableTools.has(id) && !boundTools.includes(key),
    ...(bindings.move && {
      fallbackDrop: {
        interaction: bindings.move,
        params: { destination: slot },
      },
      batchDrag: { interaction: bindings.move },
      selectable: true,
    }),
    ...(bindings.reorder && { reorder: { interaction: bindings.reorder } }),
    ...(bindings.insert && { insert: { interaction: bindings.insert } }),
    ...(bindings.shuffle && {
      shuffle: { interaction: bindings.shuffle, params: { slot } },
    }),
  };
}
export function FreePlayCardFace({
  card,
  state = "idle",
  layout = false,
  view,
  children,
}: {
  card: AnyCard & { readonly backImage?: string | null };
  state?: CardState;
  layout?: boolean;
  view: FreePlayView | null;
  children?: ReactNode;
}) {
  const marker =
    view?.markers[freePlaySlotId(card.zone, card.hostId)]?.[card.index];
  const face =
    children ??
    (!card.view ? (
      <CardBack
        image={card.backImage}
        data-card-state={state}
        layout={layout}
      />
    ) : card.view.frontImage ? (
      <ImageCard
        data-card-type={card.view.cardType}
        src={card.view.frontImage}
        alt={card.view.name ?? "Card"}
        state={state}
        layout={layout}
      />
    ) : (
      <Card data-card-type={card.view.cardType} state={state} layout={layout}>
        {card.view.name ?? "Card"}
      </Card>
    ));
  if (!marker?.exhausted && !marker?.damage) return face;
  return (
    <div
      className="db-free-play-card"
      data-exhausted={marker.exhausted || undefined}
    >
      {face}
      <span className="db-free-play-markers">
        {marker.exhausted && <span>Exhausted</span>}
        {marker.damage > 0 && <span>{marker.damage} damage</span>}
      </span>
    </div>
  );
}

const moveText: Record<FreePlayMove["kind"], string> = {
  deal: "dealt cards to everyone",
  draw: "drew a card",
  playCard: "played a card",
  move: "moved cards",
  reorder: "reordered cards",
  flip: "flipped cards",
  shuffle: "shuffled a zone",
  exhaust: "changed exhaustion",
  addDamage: "added damage",
  removeDamage: "removed damage",
  increaseCounter: "increased a counter",
  decreaseCounter: "decreased a counter",
};

/** A live-region announcement for the latest move visible to this seat. */
export function describeFreePlayMove(
  view: Pick<FreePlayView, "moves"> | null,
  players: readonly { id: string; name: string }[],
): string | undefined {
  const latest = Object.entries(view?.moves ?? {}).sort(
    (a, b) => b[1].number - a[1].number,
  )[0];
  if (!latest) return;
  const actor = players.find((player) => player.id === latest[0]);
  if (actor) return actor.name + " " + moveText[latest[1].kind];
}

export function FreePlaySeat({
  player,
  view,
  handZones,
  layout,
  increaseCounter = "increaseCounter",
  decreaseCounter = "decreaseCounter",
}: {
  player: { id: string; name: string; index: number };
  view: FreePlayView | null;
  /** Overrides the hands identified by layout. */
  handZones?: readonly string[];
  layout?: Readonly<Partial<Record<string, ZoneLayout>>>;
  increaseCounter?: string;
  decreaseCounter?: string;
}) {
  const game = useGame();
  const you = game.me?.id === player.id;
  const slots =
    view?.slots.filter(
      (slot) =>
        slot.hostId === player.id &&
        (handZones?.includes(slot.zoneId) ??
          layout?.[slot.zoneId]?.display === "hand"),
    ) ?? [];
  const cards = slots.reduce((count, slot) => count + slot.count, 0);
  const increase = game.interactions.find(
    game.phase.current + "." + increaseCounter,
  );
  const decrease = game.interactions.find(
    game.phase.current + "." + decreaseCounter,
  );
  const balances = view?.balances[player.id] ?? {};
  const score = view?.counters
    .filter((counter) => Object.hasOwn(balances, counter.id))
    .map((counter) => {
      const params = { counterId: counter.id, playerId: player.id };
      const minus = decrease?.getSubmitProps(params);
      return (
        <span key={counter.id} className="db-free-play-counter">
          <span>
            {counter.icon && <span aria-hidden="true">{counter.icon} </span>}
            {counter.name}{" "}
          </span>
          <span className="db-free-play-stepper">
            {minus && (
              <button
                {...minus}
                disabled={balances[counter.id] === 0 || minus.disabled}
                aria-label={"Decrease " + counter.name}
              >
                <Minus aria-hidden="true" />
              </button>
            )}
            <span className="db-free-play-stepper-value">
              {balances[counter.id]}
            </span>
            {increase && (
              <button
                {...increase.getSubmitProps(params)}
                aria-label={"Increase " + counter.name}
              >
                <Plus aria-hidden="true" />
              </button>
            )}
          </span>
        </span>
      );
    });
  const seats = [1, 2, 3, 4, 5, 6] as const;
  return (
    <Seat
      playerId={player.id}
      name={player.name}
      seat={seats[player.index % seats.length]}
      you={you}
      active={game.turn.activePlayerIds.includes(player.id)}
      cards={you || !slots.length ? undefined : cards}
      score={score?.length ? score : undefined}
    />
  );
}

/** Floats over the table while cards are selected, so nothing beneath shifts. */
export function FreePlaySelectionBar({
  actions = {
    move: "move",
    flip: "flip",
    exhaust: "exhaust",
    addDamage: "addDamage",
    removeDamage: "removeDamage",
  },
}: {
  actions?: Partial<
    Record<"move" | "flip" | "exhaust" | "addDamage" | "removeDamage", string>
  >;
}) {
  const game = useGame();
  const cardIds = [...game.cardSelection.cardIds];
  if (!cardIds.length) return null;
  const find = (kind: keyof typeof actions) =>
    actions[kind]
      ? game.interactions.find(game.phase.current + "." + actions[kind])
      : undefined;
  const move = find("move");
  const choices = move
    ? (move.findInput("destination")?.getTargetOptions() ?? [])
    : [];
  const addDamage = find("addDamage");
  const removeDamage = find("removeDamage");
  return (
    <div
      role="toolbar"
      aria-label="Selected cards"
      className="db-free-play-selection"
    >
      <span role="status" className="db-free-play-selection-count">
        {cardIds.length} selected
      </span>
      {move && choices.length > 0 && (
        <Menu.Root>
          <Menu.Trigger className="db-free-play-selection-menu">
            {move.label} to…
            <ChevronDown aria-hidden="true" />
          </Menu.Trigger>
          <Menu.Portal>
            <Menu.Positioner
              side="top"
              sideOffset={8}
              collisionPadding={hostCollisionPadding()}
              className="z-50"
            >
              <Menu.Popup
                aria-label={move.label + " to"}
                className="db-card-actions db-action-menu"
              >
                {choices.map((choice) => {
                  const submit = move.getSubmitProps({
                    cardIds,
                    destination: choice.value,
                  });
                  return (
                    <ActionMenuItem
                      key={String(choice.value)}
                      disabled={submit.disabled}
                      onClick={() => submit.onClick()}
                    >
                      <ActionContents label={choice.label} />
                    </ActionMenuItem>
                  );
                })}
              </Menu.Popup>
            </Menu.Positioner>
          </Menu.Portal>
        </Menu.Root>
      )}
      {(["flip", "exhaust"] as const).map((kind) => {
        const action = find(kind);
        return action ? (
          <button key={kind} {...action.getSubmitProps({ cardIds })}>
            {action.label}
          </button>
        ) : null;
      })}
      {(addDamage || removeDamage) && (
        <span role="group" aria-label="Damage" className="db-free-play-stepper">
          {removeDamage && (
            <button
              {...removeDamage.getSubmitProps({ cardIds })}
              aria-label={removeDamage.label}
            >
              <Minus aria-hidden="true" />
            </button>
          )}
          <span className="db-free-play-stepper-value">Damage</span>
          {addDamage && (
            <button
              {...addDamage.getSubmitProps({ cardIds })}
              aria-label={addDamage.label}
            >
              <Plus aria-hidden="true" />
            </button>
          )}
        </span>
      )}
      <button
        type="button"
        className="db-free-play-selection-clear"
        aria-label="Clear selection"
        onClick={() => game.cardSelection.clear()}
      >
        <X aria-hidden="true" />
      </button>
    </div>
  );
}

export { FreePlayDealButton } from "./components/free-play-deal-button";
