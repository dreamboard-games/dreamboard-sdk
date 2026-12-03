import type { TableAddress } from "../types";
import type { TableCard } from "../runtime";
import { useDragOverlay, useGame, useZonePresentation } from "../runtime";
import type { ComponentProps, ReactNode } from "react";
import { CardBack } from "./card";
import { Pile } from "./pile";

export type CardPileProps<G = unknown> = Omit<
  ComponentProps<"div">,
  "children"
> &
  TableAddress<G> & {
    label: string;
    /** Aggregate count for a zone whose card identities are not projected. */
    count?: number;
    /** An optional visual in an empty pile. */
    empty?: ReactNode;
    /** The authored control, including selection, actions and drag policy. */
    renderCard(card: TableCard<G>, arriving: boolean): ReactNode;
    /** An inert face beneath lifted cards. Do not render another card control. */
    renderFace(card: TableCard<G>): ReactNode;
  };

/** A top-first pile that keeps the lifted control alive until its drag settles. */
export function CardPile({
  zoneId,
  hostId,
  label,
  count,
  empty,
  renderCard,
  renderFace,
  className = "",
  ...props
}: CardPileProps) {
  const presentation = useZonePresentation(zoneId, hostId);
  const { cards, arrivingIds } = presentation;
  const authoritativeCount = useGame(
    (game) => game.zones.find(zoneId, hostId)?.count ?? 0,
  );
  const pendingDelta = presentation.count - authoritativeCount;
  const overlay = useDragOverlay();
  const liftedIds = overlay && !overlay.settling ? overlay.cardIds : [];
  const lifted = cards.filter((card) => liftedIds.includes(card.id));
  const next = lifted.length
    ? cards.find((card) => !liftedIds.includes(card.id))
    : undefined;
  const top = cards[0];
  return (
    <div
      {...props}
      data-zone-id={zoneId}
      data-host-id={hostId}
      data-display="pile"
      className={`db-card-pile ${className}`}
    >
      <Pile
        count={
          (count === undefined ? presentation.count : count + pendingDelta) -
          lifted.length
        }
        label={label}
        empty={empty}
      >
        {next ? (
          <div aria-hidden className="db-card-pile-underneath">
            {renderFace(next)}
          </div>
        ) : !top ? (
          <CardBack />
        ) : null}
      </Pile>
      {top ? (
        <div key={top.id} className="db-card-pile-control">
          {renderCard(top, arrivingIds.includes(top.id))}
        </div>
      ) : null}
    </div>
  );
}
