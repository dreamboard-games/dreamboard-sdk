import { useTableMessages } from "../table-locale";
import { Check, SquareDashedMousePointer } from "lucide-react";
import { CardShuffle } from "./card-action-icons";
import { ActionContents, ActionMenuItem } from "./action-menu-item";
import { Popover } from "@base-ui/react/popover";
import { handFanPresets } from "@dreamboard-games/sdk";
import { useMarqueeSelection } from "@dreamboard-games/sdk/react";
import { useRef, useState } from "react";
import { createPortal } from "react-dom";
import { ActionButton } from "./action-surface";
import { CardBack } from "./card";
import { CardControl } from "./card-control";
import { CardRow } from "./card-row";
import { Hand } from "./hand";
import { DrawPile } from "./draw-pile";
import { DropArea } from "./drop-area";
import { CardPile } from "./card-pile";
import { PileLook } from "./pile-look";
import { PileRiffle } from "./pile-riffle";
import { ZoneActions } from "./zone-actions";
import type { TableZoneProps } from "../types";
import { isMultiCardTargetInput } from "@dreamboard-games/sdk";
import {
  useGame,
  useZonePresentation,
  useShortcutHints,
  type CardId,
  type GameCard,
} from "../runtime";
import {
  ZoneCardActions,
  getCardActionInput,
  type CardAction,
} from "./card-actions";
import { TableCard, renderCard as defaultRenderCard, cardLabel } from "./cards";
export function TableZone({
  zone,
  hostId,
  drop = null,
  fallbackDrop = null,
  reorder,
  insert,
  selectable = false,
  batchDrag,
  draw,
  shuffle,
  refill,
  count: explicitCount,
  isPrimaryCardAction,
  onChooseCardAction = selectable ? chooseSelectedCards : undefined,
  renderCard = defaultRenderCard,
  renderPreview,
  openingBack,
}: TableZoneProps) {
  const text = useTableMessages();
  const game = useGame();
  const [selecting, setSelecting] = useState(false);
  const cardArea = useRef<HTMLDivElement>(null);
  const area = useRef<HTMLElement>(null);
  const zoneId = zone.id;
  const zoneHost = hostId;
  const zoneAddress = { zoneId, hostId };
  const { cards, count, arrivingIds } = useZonePresentation(zoneId, zoneHost);
  const mine = hostId === game.me?.id;
  const owned = zone.scope === "shared" || mine;
  const total = explicitCount ?? count;
  const pile = zone.layout.display === "pile";
  const { binding, positionReorder } = zoneDropRoutes(
    zone,
    hostId,
    game.drag.active?.cardIds.map((id) => game.cards.find(id)),
    { drop, fallbackDrop, reorder, insert },
    game.drag.active && game.drag.active.cardIds.length > 1
      ? game.drag.getDropTargets()
      : undefined,
  );
  const shuffleAction = shuffle
    ? game.interactions.find(shuffle.interaction)
    : undefined;
  const shuffleProps = shuffleAction?.getSubmitProps(shuffle?.params);
  const refillAction = refill
    ? game.interactions.find(refill.interaction)
    : undefined;
  const refillProps = refillAction?.getSubmitProps(refill?.params);
  const canRefill = Boolean(
    refill &&
    zone.layout.display === "row" &&
    cards.length < refill.count &&
    refillProps &&
    !refillProps.disabled,
  );
  const zoneHints = useShortcutHints({
    kind: "zone",
    ...zoneAddress,
  });
  const shuffleKeys = shuffle
    ? zoneHints.flatMap((hint) =>
        hint.kind === "interaction" && hint.interaction === shuffle.interaction
          ? hint.keys
          : [],
      )
    : [];
  const drawPile =
    pile &&
    owned &&
    draw &&
    (draw.destinationZoneId !== zoneId || draw.destinationHostId !== zoneHost);
  const handDisplay = zone.layout.display === "hand" && mine;
  const rowDisplay = zone.layout.display === "row";
  // When cards are selected in Free Play, tapping a valid destination moves them directly.
  const selectedIds = selectable ? [...game.cardSelection.cardIds] : [];
  const selectedAllHere =
    selectedIds.length > 0 &&
    selectedIds.every((id) => {
      const card = game.cards.find(id);
      return card?.zone === zoneId && card.hostId === hostId;
    });
  const tapMoveAction =
    selectedIds.length > 0 && !selectedAllHere && fallbackDrop
      ? game.interactions.find(fallbackDrop.interaction)
      : undefined;
  const tapMoveInput = tapMoveAction?.getInputs().find(isMultiCardTargetInput);
  const tapMoveParams = Object.fromEntries(
    Object.entries(fallbackDrop?.params ?? {}).filter(
      (entry): entry is [string, NonNullable<(typeof entry)[1]>] =>
        entry[1] !== undefined,
    ),
  );
  const tapMoveSubmit =
    tapMoveAction && tapMoveInput
      ? tapMoveAction.getSubmitProps({
          ...tapMoveParams,
          [tapMoveInput.key]: selectedIds,
        })
      : undefined;
  const canTapMove = Boolean(tapMoveSubmit && !tapMoveSubmit.disabled);
  const marquee = useMarqueeSelection<CardId>({
    clearOnClick: !canTapMove,
    enabled:
      selectable && !!game.me && game.turn.activePlayerIds.includes(game.me.id),
    getCards: () =>
      cards.flatMap((card) => {
        const element = cardArea.current?.querySelector(
          `[data-card="${CSS.escape(card.id)}"]`,
        );
        return element ? [{ id: card.id, element }] : [];
      }),
    onSelect: (ids, additive) =>
      game.cardSelection.set(
        additive ? [...game.cardSelection.cardIds, ...ids] : ids,
      ),
  });

  if (zone.layout.display === "reference" && zone.scope === "shared")
    return (
      <section
        data-zone={zone.id}
        data-zone-host={hostId}
        data-display="reference"
        className="db-table-zone"
        aria-label={zone.name}
      >
        <div className="db-table-cards">
          {cards.map((card) => (
            <CardControl
              key={card.id}
              cardId={card.id}
              clickOnly
              tapMode="inspect"
              drag={false}
              className="db-table-table-card"
              renderCard={renderCard}
              renderPreview={renderPreview}
              getCardLabel={(item) => cardLabel(item, text.faceDownCard)}
            />
          ))}
        </div>
        <span className="db-table-zone-label db-table-zone-caption">
          {zone.name}
        </span>
      </section>
    );

  const canShufflePile =
    owned && pile && zone.visibility !== "public" && !!shuffleAction;
  // A gathered pile opens its actions from the pile itself, so its name is
  // only a caption.
  const collapsed = pile;
  const content = (
    <DropArea
      ref={area}
      data-zone-id={zone.id}
      data-host-id={hostId}
      data-zone-actions-root
      data-display={zone.layout.display}
      data-tap-destination={canTapMove || undefined}
      onClick={
        canTapMove
          ? (event) => {
              if (
                event.defaultPrevented ||
                event.shiftKey ||
                event.altKey ||
                event.ctrlKey ||
                event.metaKey ||
                (event.target as Element).closest(
                  'button, a, input, [role="button"], [data-card]',
                )
              )
                return;
              tapMoveSubmit!.onClick();
              game.cardSelection.clear();
            }
          : undefined
      }
      binding={binding}
      zone={zoneAddress}
      visibility={zone.visibility}
      index={pile ? 0 : undefined}
      label={handDisplay ? text.dropArea(zone.name) : zone.name}
      className={`db-table-zone${handDisplay ? " db-table-hand-zone" : ""}`}
      data-zone={handDisplay || rowDisplay || drawPile ? undefined : zone.id}
      data-zone-host={
        handDisplay || rowDisplay || drawPile ? undefined : hostId
      }
    >
      {handDisplay ? (
        <Hand
          zoneId={zoneId}
          hostId={zoneHost}
          label={zone.name}
          className="db-table-hand"
          options={handFanPresets.tucked}
          renderCard={renderCard}
          renderPreview={renderPreview}
          reorder={positionReorder}
          getCardLabel={(card) => cardLabel(card, text.faceDownCard)}
          onChooseCardAction={onChooseCardAction}
        />
      ) : rowDisplay ? (
        <CardRow
          label={zone.name}
          className="db-table-cards"
          ref={cardArea}
          zoneId={zoneId}
          hostId={zoneHost}
          reorder={positionReorder}
          {...marquee.props}
          data-selectable={selectable || undefined}
          renderCard={(card, arriving) => (
            <TableCard
              renderCard={renderCard}
              renderPreview={renderPreview}
              card={card}
              onChooseAction={
                onChooseCardAction
                  ? (action) => onChooseCardAction(card, action)
                  : undefined
              }
              arriving={arriving}
              selectable={selectable}
              selecting={selecting}
              batchDrag={batchDrag}
            />
          )}
        />
      ) : pile ? (
        drawPile ? (
          <DrawPile {...zoneAddress} {...draw} label={zone.name}>
            {draw.menu}
            {canShufflePile && (
              <Popover.Close
                render={
                  <ActionButton
                    {...shuffleProps}
                    icon={CardShuffle}
                    label={text.shuffle}
                    keys={shuffleKeys}
                    disabled={count < 2 || shuffleProps?.disabled}
                  />
                }
              />
            )}
          </DrawPile>
        ) : (
          <div className="db-table-pile">
            <CardPile
              zoneId={zoneId}
              hostId={zoneHost}
              count={!owned && zone.visibility !== "public" ? total : undefined}
              label={zone.name}
              empty={
                openingBack === undefined ? undefined : (
                  <div aria-hidden data-opening-deck>
                    <CardBack image={openingBack} />
                  </div>
                )
              }
              renderCard={(card, arriving) => (
                <TableCard
                  renderCard={renderCard}
                  renderPreview={renderPreview}
                  card={card}
                  onChooseAction={
                    onChooseCardAction
                      ? (action) => onChooseCardAction(card, action)
                      : undefined
                  }
                  arriving={arriving}
                  layout={false}
                  moreActions={
                    canShufflePile ? (
                      <>
                        <p className="db-table-menu-section">{zone.name}</p>
                        <ActionMenuItem
                          disabled={count < 2 || shuffleProps?.disabled}
                          onClick={() => shuffleProps?.onClick()}
                          label={text.shuffle}
                        >
                          <ActionContents
                            icon={CardShuffle}
                            label={text.shuffle}
                            keys={shuffleKeys}
                          />
                        </ActionMenuItem>
                      </>
                    ) : undefined
                  }
                />
              )}
              renderFace={(card) => renderCard(card, "idle")}
            />
            <div className="db-table-pile-riffle">
              <PileRiffle {...zoneAddress} openingBack={openingBack} />
              <PileLook {...zoneAddress} />
            </div>
          </div>
        )
      ) : (
        <>
          <div
            ref={cardArea}
            className="db-table-cards"
            {...marquee.props}
            data-selectable={selectable || undefined}
          >
            {cards.map((card) => (
              <TableCard
                renderCard={renderCard}
                renderPreview={renderPreview}
                key={card.id}
                card={card}
                onChooseAction={
                  onChooseCardAction
                    ? (action) => onChooseCardAction(card, action)
                    : undefined
                }
                arriving={arrivingIds.includes(card.id)}
                selectable={selectable}
                selecting={selecting}
                batchDrag={batchDrag}
              />
            ))}
            {!cards.length && total > 0 ? <CardBack /> : null}
          </div>
        </>
      )}
      {marquee.bounds
        ? createPortal(
            <div className="db-table-marquee" style={marquee.bounds} />,
            document.body,
          )
        : null}
      {!collapsed && selectable && (selecting || cards.length > 0) ? (
        <ZoneActions label={zone.name} className="db-table-zone-label">
          <Popover.Close
            render={
              <ActionButton
                icon={selecting ? Check : SquareDashedMousePointer}
                label={selecting ? text.finishSelecting : text.selectCards}
                onClick={() => setSelecting(!selecting)}
              />
            }
          />
        </ZoneActions>
      ) : (
        <span className="db-table-zone-label db-table-zone-caption">
          {zone.name}
        </span>
      )}
      {canRefill && refill && refillProps ? (
        <button
          {...refillProps}
          className="db-zone-refill"
          aria-label={text.refillZone(zone.name, refill.count)}
        >
          {text.refill}
        </button>
      ) : null}
    </DropArea>
  );
  return (
    <ZoneCardActions.Provider value={{ reorder, insert, isPrimaryCardAction }}>
      {content}
    </ZoneCardActions.Provider>
  );
}

/** Select the outer zone route and the nested row or hand position route for this drag. */
export function zoneDropRoutes(
  zone: TableZoneProps["zone"],
  hostId: string,
  dragged:
    | readonly (
        Pick<GameCard, "id" | "zone" | "hostId" | "getInteractions"> | undefined
      )[]
    | undefined,
  {
    drop,
    fallbackDrop,
    reorder,
    insert,
  }: Pick<TableZoneProps, "drop" | "fallbackDrop" | "reorder" | "insert">,
  groupTargets?: readonly { interactionKey: string }[],
) {
  const sameSlot = dragged?.every(
    (card) => card?.zone === zone.id && card.hostId === hostId,
  );
  // Returning a collapsed pile's top card cancels the drag.
  if (sameSlot && zone.layout.display === "pile")
    return { binding: null, positionReorder: undefined };
  const binding =
    drop &&
    (!groupTargets ||
      groupTargets.some(
        (target) => target.interactionKey === drop.interaction,
      )) &&
    ((!fallbackDrop && !insert) ||
      dragged?.every((card) => {
        if (!card || (zone.scope === "perPlayer" && card.hostId !== hostId))
          return false;
        const route = card
          .getInteractions()
          .find((route) => route.key === drop.interaction);
        return route && getCardActionInput(route, card.id);
      }))
      ? drop
      : (fallbackDrop ?? null);
  // A single card can use an inner insertion slot. Groups and primary game
  // actions use the outer drop even when the pointer is over that slot.
  let positionReorder = reorder;
  if (dragged) {
    if (dragged.length !== 1 || (drop && binding === drop))
      positionReorder = undefined;
    else if (!sameSlot)
      positionReorder = insert ?? (binding ? undefined : reorder);
  }
  return { binding, positionReorder };
}

/** Batch actions start from the table's selection, or from this card alone. */
function chooseSelectedCards(card: GameCard, route: CardAction) {
  const input = route.getInputs().find(isMultiCardTargetInput);
  const selected = card.game.cardSelection.cardIds;
  if (!input) {
    getCardActionInput(route, card.id)?.getSelectHandler(card.id)();
    return;
  }
  if (selected.includes(card.id)) {
    route.reset();
    input.setValue([...selected]);
    route.activate();
  } else {
    input.getSelectHandler(card.id)();
  }
  const current = card.game.interactions.get(route.key);
  if (current.getInputs().length === 1 && current.getIsReady())
    current.getSubmitProps().onClick();
}
