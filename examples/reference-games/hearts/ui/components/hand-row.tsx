import { useId } from "react";
import {
  useGame,
  useDragOverlay,
  useGameShortcuts,
  useShortcutTarget,
  type GamePlayer,
  Hand,
  type GameCard as HandCard,
} from "../game";
import { PlayingCard, CardBack, type CardState } from "@dreamboard-games/table";

// Module scope keeps the fanned cards memoized through a drag.
const cardLabel = (card: HandCard) =>
  card.hidden ? "Face-down card" : (card.view.name ?? card.id);
function renderCard(card: HandCard, state: CardState) {
  return card.hidden ? (
    <CardBack />
  ) : (
    <PlayingCard
      rank={card.view.properties.rank}
      suit={card.view.properties.suit}
      state={state}
    />
  );
}

export function HandRow() {
  const game = useGame();
  const me = game.me;
  if (!me) return null;
  return (
    <section className="hearts-hand-row" aria-label="Your cards">
      <div className="hearts-hand-heading">
        <strong>Your hand · {game.view?.hand.length}</strong>
        <HandOrder hostId={me.id} />
      </div>
      <Hand
        zoneId="hand"
        hostId={me.id}
        options={{ tuck: 0.1, focusScale: 1.4, angle: 1.5 }}
        label="Your hand"
        className="hearts-hand"
        getCardLabel={cardLabel}
        renderCard={renderCard}
      />
    </section>
  );
}

/** Hand order is a local presentation preference, including while waiting. */
function HandOrder({ hostId }: { hostId: GamePlayer["id"] }) {
  const game = useGame();
  const hand = game.zones.get("hand", hostId);
  const mode = game.hand.getSortMode(hand);
  const dragging = useDragOverlay() !== null;
  const name = useId();
  const shortcut = useShortcutTarget({ kind: "zone", zoneId: "hand", hostId });
  useGameShortcuts({
    bindings: [
      {
        kind: "local",
        keys: ["s"],
        label: "Change hand order",
        target: "zone",
        zoneId: "hand",
        getIsAvailable: ({ target }) => target.hostId === hostId && !dragging,
        run: () =>
          game.hand.setSortMode(hand, mode === "suit" ? "rank" : "suit"),
      },
    ],
  });
  return (
    <fieldset disabled={dragging} className="hearts-hand-order">
      <legend>Sort cards</legend>
      <div className="hearts-hand-order-options">
        {game.hand.getSortModes(hand).map((id) => (
          <label key={id}>
            <input
              {...shortcut.props}
              type="radio"
              name={name}
              value={id}
              checked={mode === id}
              onChange={() => game.hand.setSortMode(hand, id)}
            />
            <span>{id === "suit" ? "Suit" : "Rank"}</span>
          </label>
        ))}
      </div>
    </fieldset>
  );
}
