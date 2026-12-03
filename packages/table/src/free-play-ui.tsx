import type { AnyCard } from "@dreamboard-games/sdk";
import { useState } from "react";
import type { ReactNode } from "react";
import { Seat } from "./components/seat";
import { Card, CardBack, type CardState } from "./components/card";
import { ImageCard } from "./components/image-card";
import { useGame } from "./runtime";
import { freePlaySlotId, type FreePlayView } from "./free-play-state";

type ZoneActions = { move?: string; reorder?: string; shuffle?: string };
type WhenBound<A, K extends PropertyKey, Props> = K extends keyof A
  ? undefined extends A[K]
    ? Partial<Props>
    : Props
  : object;
type ManualZoneProps<A extends ZoneActions> = WhenBound<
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
    "shuffle",
    {
      shuffle: {
        interaction: NonNullable<A["shuffle"]>;
        params: { slot: string };
      };
    }
  >;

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
  return {
    ...(bindings.move && {
      fallbackDrop: {
        interaction: bindings.move,
        params: { destination: slot },
      },
      batchDrag: { interaction: bindings.move },
      selectable: true,
    }),
    ...(bindings.reorder && { reorder: { interaction: bindings.reorder } }),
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

export function FreePlaySeat({
  player,
  view,
  handZones = [],
  increaseCounter = "increaseCounter",
  decreaseCounter = "decreaseCounter",
}: {
  player: { id: string; name: string; index: number };
  view: FreePlayView | null;
  handZones?: readonly string[];
  increaseCounter?: string;
  decreaseCounter?: string;
}) {
  const game = useGame();
  const you = game.me?.id === player.id;
  const slots =
    view?.slots.filter(
      (slot) => slot.hostId === player.id && handZones.includes(slot.zoneId),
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
            {counter.name} {balances[counter.id]}
          </span>
          {minus && (
            <button
              {...minus}
              disabled={balances[counter.id] === 0 || minus.disabled}
              aria-label={"Decrease " + counter.name}
            >
              −
            </button>
          )}
          {increase && (
            <button
              {...increase.getSubmitProps(params)}
              aria-label={"Increase " + counter.name}
            >
              +
            </button>
          )}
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
      score={score}
    />
  );
}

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
  const [destination, setDestination] = useState("");
  const cardIds = [...game.cardSelection.cardIds];
  if (!cardIds.length) return null;
  const move =
    actions.move &&
    game.interactions.find(game.phase.current + "." + actions.move);
  const choices = move
    ? (move.findInput("destination")?.getTargetOptions() ?? [])
    : [];
  const chosen =
    choices.find((choice) => choice.value === destination) ?? choices[0];
  return (
    <div
      role="toolbar"
      aria-label="Selected cards"
      className="db-free-play-selection"
    >
      <span role="status">{cardIds.length} selected</span>
      {move && chosen && (
        <>
          <label>
            Destination{" "}
            <select
              value={String(chosen.value)}
              onChange={(event) => setDestination(event.currentTarget.value)}
            >
              {choices.map((choice) => (
                <option key={String(choice.value)} value={String(choice.value)}>
                  {choice.label}
                </option>
              ))}
            </select>
          </label>
          <button
            {...move.getSubmitProps({ cardIds, destination: chosen.value })}
          >
            {move.label}
          </button>
        </>
      )}
      {(["flip", "exhaust", "addDamage", "removeDamage"] as const).map(
        (kind) => {
          const action =
            actions[kind] &&
            game.interactions.find(game.phase.current + "." + actions[kind]);
          return action ? (
            <button key={kind} {...action.getSubmitProps({ cardIds })}>
              {action.label}
            </button>
          ) : null;
        },
      )}
      <button type="button" onClick={() => game.cardSelection.clear()}>
        Clear selection
      </button>
    </div>
  );
}
