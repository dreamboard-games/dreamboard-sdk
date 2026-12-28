import {
  TableActionsContext,
  ToolbarContents,
  tooltipFor,
} from "./components/action-surface";
import {
  cardToolIcon,
  cardToolId,
  isSubmitting,
  readCardMarker,
  useCardShortcutKeys,
} from "./components/card-actions";
import { freePlaySlotId } from "./free-play-slot";
import { freePlayMoveText } from "./free-play-messages";
import { useInteractionPresentation } from "./interaction-presentation";
import { useTableMessages } from "./table-locale";
import type { TableLocale } from "./table-messages";
import type { AnyCard } from "@dreamboard-games/sdk";
import { Menu } from "@base-ui/react/menu";
import { Popover } from "@base-ui/react/popover";
import { Move, Minus, Plus, RotateCcw, RotateCw, X } from "lucide-react";
import { motion, useReducedMotion } from "motion/react";
import {
  useContext,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type CSSProperties,
  type ReactNode,
} from "react";
import { ActionContents, ActionMenuItem } from "./components/action-menu-item";
import { hostCollisionPadding } from "./components/host-insets";
import { Seat } from "./components/seat";
import {
  Card,
  CardBack,
  cardSpring,
  useMoving,
  type CardState,
} from "./components/card";
import { ImageCard } from "./components/image-card";
import { useGame } from "./runtime";
import type { TableZoneProps, ZoneLayout } from "./types";
import { freePlayCardRotation, type FreePlayView } from "./free-play-state";
import {
  FreePlayCardSlotsOverlay,
  FreePlayPlayerTray,
} from "./free-play-components";

type ZoneActions = {
  move?: string;
  reorder?: string;
  insert?: string;
  shuffle?: string;
  refill?: string;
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
  > &
  WhenBound<
    A,
    "refill",
    {
      refill?: {
        interaction: NonNullable<A["refill"]>;
        count: number;
        params: { source: string; destination: string; target: number };
      };
    }
  >;

const tableTools = new Set([
  "move",
  "reorder",
  "place",
  "sendToBack",
  "draw",
  "deal",
  "refill",
  "shuffle",
  "flip",
  "exhaust",
  "rotateLeft",
  "rotateRight",
  "addDamage",
  "removeDamage",
  "addCounter",
  "removeCounter",
  "createCopy",
  "removeCopy",
  "lookAtTop",
  "placeLookedCard",
  "finishLooking",
  "searchDeck",
  "takeSearchedCard",
  "finishSearching",
  "rollDie",
  "rollTray",
  "setDieValue",
  "placeComponent",
  "returnComponent",
]);

/** Pass only the interaction keys the phase registers for this zone. Literal keys survive the spread into TableZone. */
export function freePlayZoneProps<
  const A extends ZoneActions = Record<never, never>,
>(
  zone: { id: string; layout?: ZoneLayout },
  hostId: string,
  bindings?: A,
): ManualZoneProps<A>;
export function freePlayZoneProps(
  zone: { id: string; layout?: ZoneLayout },
  hostId: string,
  bindings: ZoneActions = {},
) {
  const slot = freePlaySlotId(zone.id, hostId);
  const boundTools = Object.values(bindings);
  const refillConfig = zone.layout?.refill;
  return {
    isPrimaryCardAction: ({ id, key }: { id: string; key: string }) =>
      !tableTools.has(cardToolId(id)) && !boundTools.includes(key),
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
    ...(bindings.refill &&
      refillConfig &&
      refillConfig.count > 0 && {
        refill: {
          interaction: bindings.refill,
          count: refillConfig.count,
          params: {
            source: freePlaySlotId(refillConfig.from, "table"),
            destination: slot,
            target: refillConfig.count,
          },
        },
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
  const text = useTableMessages();
  const game = useGame();
  const moving = useMoving();
  const reduced = useReducedMotion();
  const marker =
    view?.markers[freePlaySlotId(card.zone, card.hostId)]?.[card.index];
  const rotation = freePlayCardRotation(marker);
  const normalizedRotation = ((rotation % 360) + 360) % 360;
  const hasSlots = Boolean(card.view?.slots?.length);
  const hasMarkers = Boolean(
    marker?.exhausted || marker?.damage || marker?.counters,
  );
  const snapshot = game.snapshot;
  const previous = useRef({ snapshot, cardId: card.id, rotation });
  useEffect(() => {
    const last = previous.current;
    previous.current = { snapshot, cardId: card.id, rotation };
    if (
      !snapshot ||
      !last.snapshot ||
      snapshot.me !== last.snapshot.me ||
      card.id !== last.cardId ||
      snapshot.version !== last.snapshot.version + 1
    )
      return;
    if (rotation !== last.rotation) {
      game.feedback.playFrame("card.slide", "tick");
    }
  }, [snapshot, card.id, rotation, game.feedback]);
  const face =
    children ??
    (!card.view ? (
      <CardBack image={card.backImage} data-card-state={state} layout={false} />
    ) : card.view.frontImage ? (
      <ImageCard
        data-card-type={card.view.cardType}
        src={card.view.frontImage}
        alt={card.view.name ?? text.card}
        state={state}
        layout={false}
      />
    ) : (
      <Card data-card-type={card.view.cardType} state={state} layout={false}>
        {card.view.name ?? text.card}
      </Card>
    ));
  return (
    <motion.div
      className="db-free-play-card"
      layout={layout}
      initial={false}
      animate={{ rotate: rotation }}
      transition={reduced ? { duration: 0 } : cardSpring}
      {...moving}
      data-exhausted={marker?.exhausted || undefined}
      data-card-rotation={normalizedRotation || undefined}
      style={
        rotation !== 0
          ? ({ "--db-card-rotation": `${rotation}deg` } as CSSProperties)
          : undefined
      }
    >
      {face}
      {hasSlots ? <FreePlayCardSlotsOverlay card={card} view={view} /> : null}
      {hasMarkers ? (
        <span className="db-free-play-markers">
          {marker?.exhausted && <span>{text.exhausted}</span>}
          {(marker?.damage ?? 0) > 0 && (
            <span>{text.damageCount(marker!.damage)}</span>
          )}
          {(marker?.counters ?? 0) > 0 && (
            <span>{text.cardCounterCount(marker!.counters!)}</span>
          )}
        </span>
      ) : null}
    </motion.div>
  );
}

/** A live-region announcement for the latest move visible to this seat. */
export function describeFreePlayMove(
  view: Pick<FreePlayView, "moves"> | null,
  players: readonly { id: string; name: string }[],
  locale: TableLocale = "en",
): string | undefined {
  const latest = Object.entries(view?.moves ?? {}).sort(
    (a, b) => b[1].number - a[1].number,
  )[0];
  if (!latest) return;
  const actor = players.find((player) => player.id === latest[0]);
  if (actor) return freePlayMoveText(actor.name, latest[1], locale);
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
  const { style } = useContext(TableActionsContext);
  const text = useTableMessages();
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
  const snapshot = game.snapshot;
  const previous = useRef({ snapshot, playerId: player.id, balances });
  useEffect(() => {
    const last = previous.current;
    previous.current = { snapshot, playerId: player.id, balances };
    if (
      !snapshot ||
      !last.snapshot ||
      snapshot.me !== last.snapshot.me ||
      player.id !== last.playerId ||
      snapshot.version !== last.snapshot.version + 1
    )
      return;
    for (const [id, value] of Object.entries(balances)) {
      const before = last.balances[id];
      if (before !== undefined && value !== before) {
        game.feedback.playFrame(
          value > before ? "resource.gain" : "resource.spend",
        );
        break;
      }
    }
  }, [snapshot, player.id, balances, game.feedback]);
  const visibleCounters =
    view?.counters.filter((counter) => Object.hasOwn(balances, counter.id)) ??
    [];
  const score = visibleCounters.length ? (
    <span
      className="db-free-play-counters"
      data-layout={you ? "viewer" : "opponent"}
    >
      {visibleCounters.map((counter) => {
        const params = { counterId: counter.id, playerId: player.id };
        const value = balances[counter.id];
        const minus = decrease?.getSubmitProps(params);
        const plus = increase?.getSubmitProps(params);
        const editable = Boolean(minus || plus);
        const stepper = (inline: boolean) => (
          <span className={inline ? "db-free-play-stepper" : "db-toolbar-pair"}>
            {minus && (
              <button
                {...minus}
                className={inline ? undefined : "db-toolbar-mini"}
                disabled={value === 0 || minus.disabled}
                aria-label={text.decrease(counter.name)}
              >
                <Minus size={14} aria-hidden="true" />
              </button>
            )}
            <span
              className={
                inline ? "db-free-play-stepper-value" : "db-toolbar-count"
              }
            >
              {value}
            </span>
            {plus && (
              <button
                {...plus}
                className={inline ? undefined : "db-toolbar-mini"}
                aria-label={text.increase(counter.name)}
              >
                <Plus size={14} aria-hidden="true" />
              </button>
            )}
          </span>
        );
        const chipContent = (
          <>
            {counter.icon && (
              <span className="db-free-play-counter-icon" aria-hidden="true">
                {counter.icon}
              </span>
            )}
            <span className="db-free-play-counter-name">{counter.name}</span>{" "}
            <span className="db-free-play-counter-value">{value}</span>
          </>
        );
        const chip = !editable ? (
          <span
            key={counter.id}
            className="db-free-play-counter db-free-play-counter-chip"
          >
            {chipContent}
          </span>
        ) : (
          <Popover.Root key={counter.id}>
            <Popover.Trigger
              render={
                <button
                  type="button"
                  className="db-free-play-counter db-free-play-counter-chip"
                  data-editable="true"
                  aria-label={text.editCounter(
                    `${counter.name} ${value}`,
                    player.name,
                  )}
                />
              }
            >
              {chipContent}
            </Popover.Trigger>
            <Popover.Portal>
              <Popover.Positioner
                side={you ? "top" : "bottom"}
                align="center"
                sideOffset={6}
                collisionPadding={hostCollisionPadding()}
                className="z-50"
              >
                <Popover.Popup
                  className="db-action-surface db-card-toolbar db-free-play-counter-popover"
                  style={style}
                  aria-label={text.editCounter(counter.name, player.name)}
                >
                  {stepper(false)}
                  <span className="db-toolbar-caption">
                    {counter.icon && (
                      <span
                        className="db-free-play-counter-icon"
                        aria-hidden="true"
                      >
                        {counter.icon}
                      </span>
                    )}
                    {counter.name}
                  </span>
                </Popover.Popup>
              </Popover.Positioner>
            </Popover.Portal>
          </Popover.Root>
        );
        if (!you) return chip;
        // A narrow table shows the chip instead of the open stepper.
        return (
          <span key={counter.id} className="db-free-play-counter">
            <span className="db-free-play-counter-label">
              {counter.icon && (
                <span className="db-free-play-counter-icon" aria-hidden="true">
                  {counter.icon}
                </span>
              )}
              <span className="db-free-play-counter-name">
                {counter.name}
              </span>{" "}
            </span>
            {stepper(true)}
            {chip}
          </span>
        );
      })}
    </span>
  ) : undefined;
  // Opponent dice/tokens live inside their top seat card (wide single row).
  // The viewer's own personal tray sits in the bottom dock via GameTable `playerTray`.
  const hasOpponentComponents =
    !you &&
    Boolean(
      view?.dice?.some((die) => die.ownerId === player.id) ||
      view?.tokens?.some((token) => token.ownerId === player.id),
    );
  const opponentTray = hasOpponentComponents ? (
    <FreePlayPlayerTray
      playerId={player.id}
      view={view}
      interactive={false}
      compact
    />
  ) : null;
  const scoreWithTray =
    score || opponentTray ? (
      <>
        {score}
        {opponentTray}
      </>
    ) : undefined;
  const seats = [1, 2, 3, 4, 5, 6, 7, 8] as const;
  return (
    <Seat
      playerId={player.id}
      name={player.name}
      seat={seats[player.index % seats.length]}
      you={you}
      active={game.turn.activePlayerIds.includes(player.id)}
      cards={you || !slots.length ? undefined : cards}
      score={scoreWithTray}
    />
  );
}

/** Floats over the table while cards are selected, so nothing beneath shifts. */
export function FreePlaySelectionBar({
  actions = {
    move: "move",
    flip: "flip",
    rotateLeft: "rotateLeft",
    rotateRight: "rotateRight",
    sendToBack: "sendToBack",
    exhaust: "exhaust",
    addDamage: "addDamage",
    removeDamage: "removeDamage",
    addCounter: "addCounter",
    removeCounter: "removeCounter",
  },
}: {
  actions?: Partial<
    Record<
      | "move"
      | "flip"
      | "rotateLeft"
      | "rotateRight"
      | "sendToBack"
      | "exhaust"
      | "addDamage"
      | "removeDamage"
      | "addCounter"
      | "removeCounter",
      string
    >
  >;
}) {
  const text = useTableMessages();
  const game = useGame();
  const { actionLabel, choiceLabel } = useInteractionPresentation();
  const { style } = useContext(TableActionsContext);
  // A table update clears the selection. Changing damage or counters moves no
  // cards, so the bar holds on to them and selects them again afterwards.
  const [held, setHeld] = useState<{
    readonly cardIds: typeof game.cardSelection.cardIds;
    readonly snapshot: typeof game.snapshot;
  } | null>(null);
  const submitting = isSubmitting(game);
  useLayoutEffect(() => {
    if (!held || submitting) return;
    if (game.snapshot !== held.snapshot) game.cardSelection.set(held.cardIds);
    setHeld(null);
  }, [game, held, submitting]);
  const cardIds = [...(held?.cardIds ?? game.cardSelection.cardIds)];
  const stepProps = (action: NonNullable<ReturnType<typeof find>>) => {
    const props = action.getSubmitProps({ cardIds });
    return {
      ...props,
      onClick: () => {
        setHeld({ cardIds, snapshot: game.snapshot });
        props.onClick();
      },
    };
  };
  const keysFor = useCardShortcutKeys(cardIds[0]);
  if (!cardIds.length) return null;
  const find = (kind: keyof typeof actions) =>
    actions[kind]
      ? game.interactions.find(game.phase.current + "." + actions[kind])
      : undefined;
  const move = find("move");
  const choices = move
    ? (move.findInput("destination")?.getTargetOptions() ?? [])
    : [];
  const rotateLeft = find("rotateLeft");
  const rotateRight = find("rotateRight");
  const steppers = [
    {
      label: text.damage,
      add: find("addDamage"),
      remove: find("removeDamage"),
    },
    {
      label: text.cardCounters,
      add: find("addCounter"),
      remove: find("removeCounter"),
    },
  ].filter(({ add, remove }) => add || remove);
  return (
    <div
      role="toolbar"
      aria-label={text.selectedCards}
      className="db-action-surface db-card-toolbar db-card-toolbar-row db-free-play-selection"
    >
      <span role="status" className="db-free-play-selection-count">
        {text.selectedCount(cardIds.length)}
      </span>
      {move && choices.length > 0 && (
        <Menu.Root>
          <Menu.Trigger className="db-toolbar-item">
            <ToolbarContents
              icon={Move}
              label={text.moveTo(actionLabel(move), true)}
            />
          </Menu.Trigger>
          <Menu.Portal>
            <Menu.Positioner
              side="top"
              sideOffset={8}
              collisionPadding={hostCollisionPadding()}
              className="z-50"
            >
              <Menu.Popup
                aria-label={text.moveTo(actionLabel(move), false)}
                className="db-action-surface db-toolbar-overflow"
                style={style}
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
                      <ActionContents
                        label={choiceLabel(
                          game,
                          move.key,
                          "destination",
                          choice,
                        )}
                      />
                    </ActionMenuItem>
                  );
                })}
              </Menu.Popup>
            </Menu.Positioner>
          </Menu.Portal>
        </Menu.Root>
      )}
      {(["flip", "sendToBack", "exhaust"] as const).map((kind) => {
        const action = find(kind);
        if (!action) return null;
        const exhausted =
          kind === "exhaust" &&
          cardIds.every((id) => readCardMarker(game.cards.get(id))?.exhausted);
        const label =
          kind === "exhaust"
            ? exhausted
              ? text.ready
              : text.exhaust
            : actionLabel(action);
        const keys = keysFor(action);
        return (
          <button
            key={kind}
            className="db-toolbar-item"
            {...action.getSubmitProps({ cardIds })}
            title={tooltipFor(label, keys)}
            aria-keyshortcuts={keys.join(" ") || undefined}
          >
            <ToolbarContents
              icon={cardToolIcon(kind, exhausted)}
              label={label}
            />
          </button>
        );
      })}
      {(rotateLeft || rotateRight) && (
        <span
          role="group"
          aria-label={
            rotateLeft && rotateRight
              ? `${actionLabel(rotateLeft)} / ${actionLabel(rotateRight)}`
              : actionLabel((rotateLeft ?? rotateRight)!)
          }
          className="db-toolbar-group"
        >
          <span className="db-toolbar-pair">
            {rotateLeft && (
              <button
                className="db-toolbar-mini"
                {...rotateLeft.getSubmitProps({ cardIds })}
                aria-label={actionLabel(rotateLeft)}
                title={tooltipFor(actionLabel(rotateLeft), keysFor(rotateLeft))}
                aria-keyshortcuts={keysFor(rotateLeft).join(" ") || undefined}
              >
                <RotateCcw size={15} strokeWidth={1.9} aria-hidden="true" />
              </button>
            )}
            {rotateRight && (
              <button
                className="db-toolbar-mini"
                {...rotateRight.getSubmitProps({ cardIds })}
                aria-label={actionLabel(rotateRight)}
                title={tooltipFor(
                  actionLabel(rotateRight),
                  keysFor(rotateRight),
                )}
                aria-keyshortcuts={keysFor(rotateRight).join(" ") || undefined}
              >
                <RotateCw size={15} strokeWidth={1.9} aria-hidden="true" />
              </button>
            )}
          </span>
          <span aria-hidden="true" className="db-toolbar-caption">
            {text.rotate}
          </span>
        </span>
      )}
      {steppers.map(({ label, add, remove }) => (
        <span
          key={label}
          role="group"
          aria-label={label}
          className="db-toolbar-group"
        >
          <span className="db-toolbar-pair">
            {remove && (
              <button
                className="db-toolbar-mini"
                {...stepProps(remove)}
                aria-label={actionLabel(remove)}
              >
                <Minus size={14} strokeWidth={2.2} aria-hidden="true" />
              </button>
            )}
            {add && (
              <button
                className="db-toolbar-mini"
                {...stepProps(add)}
                aria-label={actionLabel(add)}
              >
                <Plus size={14} strokeWidth={2.2} aria-hidden="true" />
              </button>
            )}
          </span>
          <span aria-hidden="true" className="db-toolbar-caption">
            {label}
          </span>
        </span>
      ))}
      <button
        type="button"
        className="db-toolbar-item"
        onClick={() => game.cardSelection.clear()}
      >
        <ToolbarContents icon={X} label={text.clearSelection} />
      </button>
    </div>
  );
}

export { FreePlayDealButton } from "./components/free-play-deal-button";
export {
  FreePlayLookButton,
  FreePlayLookDialog,
  FreePlaySearchButton,
} from "./components/free-play-look";
