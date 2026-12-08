import type { ReactNode } from "react";
import { PlayingCard } from "@dreamboard-games/table";
import type { PlayingCardView } from "./cards";

export function TrickArea({
  trick,
  winner,
  result,
}: {
  trick: readonly PlayingCardView[];
  winner?: string;
  result: ReactNode;
}) {
  return (
    <section
      data-zone="current-trick"
      data-zone-host="table"
      data-flight-to-player={winner}
      aria-label="Current trick"
      className="grid justify-center gap-3"
    >
      <div className="hearts-trick-heading">
        {result ?? <h2>Current trick · {trick.length}/4</h2>}
      </div>
      <div className="hearts-slots">
        {[0, 1, 2, 3].map((index) => {
          const card = trick[index];
          return card ? (
            <PlayingCard
              key={card.id}
              data-card={card.id}
              rank={card.properties.rank}
              suit={card.properties.suit}
            />
          ) : (
            <div key={index} aria-hidden="true" className="hearts-slot" />
          );
        })}
      </div>
    </section>
  );
}
