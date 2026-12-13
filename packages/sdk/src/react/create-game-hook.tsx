import { createStore } from "@tanstack/store";
import { inputValueKey } from "../shared/input-domain.js";
import { useShortcutsAdapter } from "./shortcuts.js";
import type {
  ShortcutOptions,
  ShortcutTarget,
  ShortcutHint,
  ShortcutActivity,
  ShortcutsController,
  RuntimeShortcutTarget,
} from "../headless/features/shortcuts.js";
import {
  createGestureSession,
  resolveDropArea,
  sameDropTarget,
  GestureContext,
  useGestureSession,
  useGestureState,
  type CardGestureProps,
  type DragFit,
  type DropAreaInput,
  type GestureGame,
  type GestureSession,
} from "./gesture.js";
import type { GestureOptions } from "../headless/gesture.js";
import type { SeatCardId, IdOf, ZoneHostId, Card } from "../headless/model.js";
import type { ZoneVisibility } from "../shared/domain/contracts.js";
import type {
  DropAreaBinding,
  DropTarget,
  RuntimeTargetOptions,
  TargetOptions,
} from "../headless/targets.js";
import {
  Component,
  createContext,
  useContext,
  useId,
  useLayoutEffect,
  useRef,
  useState,
  useMemo,
  type CSSProperties,
  type ReactNode,
} from "react";
import { useSelector } from "@tanstack/react-store";
import { createGameInstance } from "../headless/instance.js";
import type {
  CoreInstance,
  FeatureContext,
  Features,
  GameInstance,
  GameSnapshot,
  GameSource,
  InstanceOptions,
} from "../headless/model.js";

export interface SelectionOptions<Value> {
  readonly compare?: (previous: Value, next: Value) => boolean;
}

/** Inspection stays enabled when this control does not support dragging. */
export interface CardGestureOptions<Game> {
  /** "visual" picks up one card without targets, interaction drafts or submissions. Release returns it. */
  readonly drag: false | "visual" | TargetOptions<Game>;
  /** Fixed cards can lift in any direction. Default vertical pulls leave horizontal scrolling available. */
  readonly dragDirection?: GestureOptions["dragDirection"];
}

/** An area that runs this interaction with whichever card is dropped on it. */
export type { DropAreaBinding } from "../headless/targets.js";

export interface CardGesture {
  /** Spread on the card's own control, after the card's selection props. */
  readonly props: CardGestureProps;
  readonly canDrag: boolean;
  readonly isDragging: boolean;
  /** Submitted and waiting for the authoritative frame; cannot start another gesture. */
  readonly isPending: boolean;
  readonly isActive: boolean;
  /** Held on touch, or rested on with a mouse. */
  readonly inspecting: "hold" | "hover" | null;
}

export interface DropAreaOptions<Game> {
  readonly zone: import("../headless/features/shortcuts.js").ShortcutZoneTarget<Game> extends infer Target
    ? Target extends { readonly kind: "zone" }
      ? Omit<Target, "kind">
      : never
    : never;
  readonly visibility: ZoneVisibility;
  /** Defaults to the end of the zone; piles can land on their top at index 0. */
  readonly index?: number;
}

export interface ZonePresentation<Game, Enabled extends Features> {
  readonly cards: readonly Card<Game, Enabled>[];
  readonly count: number;
  readonly arrivingIds: readonly SeatCardId<Game>[];
}

export interface CardPresentation<Game, Enabled extends Features> {
  readonly card: Card<Game, Enabled> | undefined;
  readonly isPending: boolean;
  readonly hidden: boolean;
}

export interface CardRow {
  /** Spread on the element holding the row's cards; touching them never scrolls. */
  readonly props: {
    readonly "data-card-row": string;
    readonly style: CSSProperties;
  };
}

export interface DropArea {
  readonly props: {
    readonly "data-drop-area": string;
    readonly "data-drop-target"?: "true";
    readonly "data-drop-over"?: true;
  };
  readonly isEligible: boolean;
  readonly isOver: boolean;
}

export interface DragOverlay<G> {
  readonly cardId: SeatCardId<G>;
  readonly cardIds: readonly SeatCardId<G>[];
  /** Dropped and submitted; the authoritative frame has not arrived yet. */
  readonly settling: boolean;
  /** Where the card lands if dropped now; kept while it settles. */
  readonly target: DropTarget<G> | null;
  /** A registered zone landing; absent for interactions with no zone destination. */
  readonly landing:
    | import("../shared/position-target.js").PositionTarget<
        IdOf<G, "zoneId">,
        ZoneHostId<G>
      >
    | null;
  /**
   * Draw the copy at `fit.scale` once it is known, in place of its lifted
   * size, and as its back while `fit.concealed`. The ref already moves it
   * into a pile's slot while `fit.snapped`.
   */
  readonly fit: DragFit;
  /** Attach to a fixed-position copy of the card; it follows the pointer. */
  readonly ref: (element: HTMLElement | null) => (() => void) | undefined;
}

class GameRenderBoundary extends Component<
  {
    children?: ReactNode;
    report(error: Error): void;
  },
  { failed: boolean }
> {
  state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  componentDidCatch(cause: unknown) {
    this.props.report(
      cause instanceof Error ? cause : new Error(String(cause)),
    );
  }
  render() {
    return this.state.failed ? (
      <p role="alert">The game could not be displayed.</p>
    ) : (
      this.props.children
    );
  }
}

/** Bind erased game types and features; each provider owns its source lifetime. */
export function createGameHook<Game, Source extends GameSource = GameSource>() {
  return function <const Enabled extends Features = Record<never, never>>(
    defaults: Omit<InstanceOptions<Game, Source>, "source"> & {
      features?: (
        core: CoreInstance<Game>,
        context: FeatureContext<Game>,
      ) => Enabled;
    },
  ) {
    type Instance = GameInstance<Game, Enabled, Source>;
    type Snapshot = GameSnapshot<Game, Enabled>;
    type ProviderProps = Partial<
      Omit<InstanceOptions<Game, Source>, "source">
    > & {
      source: Source;
      children?: ReactNode;
    };
    const Context = createContext<Instance | null>(null);

    /** Owns the source. Do not share it between independently mounted providers. */
    function GameProvider({ children, ...overrides }: ProviderProps) {
      const [owned, setOwned] = useState<{
        instance: Instance;
        session: GestureSession;
      } | null>(null);
      const lifetime = useRef<{
        instance: Instance;
        session: GestureSession;
        generation: number;
      } | null>(null);
      const options = {
        ...defaults,
        ...overrides,
      };
      useLayoutEffect(() => {
        let current = lifetime.current;
        if (!current) {
          const instance = createGameInstance<Game>()(options);
          current = {
            instance,
            // One bound game crosses into the framework adapter's erased runtime.
            session: createGestureSession(instance as GestureGame),
            generation: 0,
          };
          lifetime.current = current;
          setOwned({ instance, session: current.session });
        }
        const owned = current;
        ++owned.generation;
        return () => {
          const generation = ++owned.generation;
          queueMicrotask(() => {
            if (owned.generation !== generation) return;
            owned.session.dispose();
            owned.instance.dispose();
            if (lifetime.current === owned) lifetime.current = null;
          });
        };
        // Construction belongs to this committed provider lifetime. Current
        // options are installed separately without recreating features.
        // eslint-disable-next-line react-hooks/exhaustive-deps -- Construct once per committed provider lifetime; the next effect updates options.
      }, []);
      useLayoutEffect(() => {
        lifetime.current?.instance.setOptions(options);
      });
      return owned ? (
        <Context.Provider value={owned.instance}>
          <GestureContext.Provider value={owned.session}>
            <GameRenderBoundary
              report={(error) => {
                if (options.source.reportRenderError)
                  options.source.reportRenderError(error);
                else options.onError?.(error);
              }}
            >
              {children}
            </GameRenderBoundary>
          </GestureContext.Provider>
        </Context.Provider>
      ) : null;
    }

    function useInstance(): Instance {
      const instance = useContext(Context);
      if (!instance) throw new Error("useGame requires its GameProvider.");
      return instance;
    }

    function useGame(): Instance;
    function useGame<Value>(
      selector: (snapshot: Snapshot) => Value,
      options?: SelectionOptions<Value>,
    ): Value;
    function useGame<Value>(
      selector?: (snapshot: Snapshot) => Value,
      options?: SelectionOptions<Value>,
    ): Instance | Value {
      const instance = useInstance();
      const selected = useSelector(
        instance.store,
        (snapshot): { value: Value } | { snapshot: Snapshot } =>
          selector ? { value: selector(snapshot) } : { snapshot },
        {
          compare: (previous, next) =>
            "value" in previous && "value" in next
              ? (options?.compare ?? Object.is)(previous.value, next.value)
              : "snapshot" in previous &&
                "snapshot" in next &&
                Object.is(previous.snapshot, next.snapshot),
        },
      );
      return "value" in selected ? selected.value : instance;
    }

    function Subscribe<Value>({
      selector,
      compare,
      children,
    }: {
      selector: (snapshot: Snapshot) => Value;
      compare?: SelectionOptions<Value>["compare"];
      children: (value: Value) => ReactNode;
    }) {
      return children(useGame(selector, { compare }));
    }

    // Game-binding boundary: typed ids and routes cross into the erased session.
    const dragOf = (snapshot: Snapshot) =>
      (snapshot as Pick<GestureGame, "drag">).drag;

    /** Tap, hold, drag and browse on one card; hover intent with a mouse. */
    function useCardGesture(
      cardId: SeatCardId<Game>,
      options: CardGestureOptions<Game>,
    ): CardGesture {
      const session = useGestureSession();
      const control = `${session.id}${useId()}`;
      const routes = options.drag as false | "visual" | RuntimeTargetOptions;
      const latestRoutes = useRef(routes);
      useLayoutEffect(() => {
        latestRoutes.current = routes;
      });
      useLayoutEffect(
        () => session.registerControl(control, () => latestRoutes.current),
        [session, control],
      );
      const canDrag = useGame((snapshot) =>
        routes === "visual"
          ? !!snapshot.cards.find(cardId)
          : routes !== false &&
            (dragOf(snapshot)?.getCanDrag(cardId, routes) ?? false),
      );
      const dragging = useGestureState(
        session,
        (state) => state.drag?.cardIds.includes(cardId) ?? false,
      );
      const pending = useGestureState(
        session,
        (state) =>
          !!state.drag?.settling && state.drag.cardIds.includes(cardId),
      );
      const inspecting = useGestureState(session, (state) =>
        state.inspect?.cardId === cardId ? state.inspect.via : null,
      );
      const isActive = useGestureState(
        session,
        (state) =>
          state.activeTarget?.kind === "card" &&
          state.activeTarget.value === cardId,
      );
      return {
        props: session.cardProps(cardId, control, routes, {
          dragDirection: options.dragDirection,
          dragging,
          inspecting,
        }),
        canDrag,
        isDragging: dragging,
        isPending: pending,
        isActive,
        inspecting,
      };
    }

    /**
     * Marks an element where a dragged card can land: a board destination,
     * or an area that runs an interaction with the dropped card. A function
     * is read at each dragged point, as for the insertion point under the
     * pointer; that area is eligible and over while the card is over it.
     */
    function useDropArea(
      binding:
        | DropTarget<Game>
        | DropAreaBinding<Game>
        | null
        | ((point: {
            readonly x: number;
            readonly y: number;
          }) => DropTarget<Game> | DropAreaBinding<Game> | null),
      options?: DropAreaOptions<Game>,
    ): DropArea {
      const session = useGestureSession();
      const id = `${session.id}${useId()}`;
      const erased = binding as DropAreaInput;
      const fixed = typeof erased === "function" ? null : erased;
      const target = useGame(
        (snapshot) => resolveDropArea(dragOf(snapshot), fixed),
        { compare: sameDropTarget },
      );
      const isOver = useGame((snapshot) => {
        const active = dragOf(snapshot)?.active?.target;
        return !!target && sameDropTarget(active ?? null, target);
      });
      const following = useGestureState(
        session,
        (state) =>
          typeof erased === "function" &&
          state.drag?.area === id &&
          state.drag.target !== null,
      );
      const latest = useRef(erased);
      const latestPresentation = useRef(options);
      useLayoutEffect(() => {
        latest.current = erased;
        latestPresentation.current = options;
      });
      useLayoutEffect(
        () =>
          session.registerArea(
            id,
            (point) => {
              const current = latest.current;
              return typeof current === "function" ? current(point) : current;
            },
            () => latestPresentation.current,
          ),
        [session, id],
      );
      return {
        props: {
          "data-drop-area": id,
          "data-drop-target": target || following ? "true" : undefined,
          "data-drop-over": isOver || following || undefined,
        },
        isEligible: target !== null || following,
        isOver: isOver || following,
      };
    }

    /** Presentation-only zone contents. The source snapshot and domain models stay authoritative. */
    function useZonePresentation<Z extends IdOf<Game, "zoneId">>(
      zoneId: Z,
      hostId: ZoneHostId<Game, Z>,
      options?: { readonly order: readonly SeatCardId<Game>[] },
    ): ZonePresentation<Game, Enabled> {
      const game = useGame();
      const session = useGestureSession();
      const landing = useGestureState(session, (state) =>
        state.drag?.settling ? state.drag.landing : null,
      );
      const zone = game.zones.find(zoneId, hostId);
      const actual = useMemo(
        () => (zone?.getCards() ?? []) as readonly Card<Game, Enabled>[],
        [zone],
      );
      const active = landing;
      const incoming = active?.zoneId === zoneId && active.hostId === hostId;
      const outgoing =
        active?.cards.filter(
          (card) => card.zone === zoneId && card.hostId === hostId,
        ) ?? [];
      const cards = useMemo(() => {
        const ordered = options
          ? options.order.flatMap((id) => {
              const card = actual.find((card) => card.id === id);
              return card ? [card] : [];
            })
          : actual;
        if (!active) return ordered;
        const moving = new Set(active.cards.map((card) => card.id));
        const remaining = ordered.filter((card) => !moving.has(card.id));
        if (incoming) {
          const before = ordered
            .slice(0, active.index)
            .filter((card) => moving.has(card.id)).length;
          const index = Math.max(
            0,
            Math.min(remaining.length, active.index - before),
          );
          // This hook belongs to the same bound game as the captured drag.
          remaining.splice(
            index,
            0,
            ...(active.cards as readonly Card<Game, Enabled>[]),
          );
        }
        return remaining;
      }, [actual, active, incoming, options]);
      const source = game.getOptions().source;
      const me = game.me?.id;
      const count =
        (zone?.count ?? 0) -
        outgoing.filter((moving) =>
          actual.some((card) => card.id === moving.id),
        ).length +
        (incoming
          ? active.cards.filter(
              (moving) => !actual.some((card) => card.id === moving.id),
            ).length
          : 0);
      const previous = useRef({
        source,
        me,
        ids: new Set(actual.map((card) => card.id)),
        incoming: 0,
        count: zone?.count ?? 0,
      });
      const newlyArriving =
        previous.current.source === source && previous.current.me === me
          ? cards
              .filter(
                (card) =>
                  !previous.current.ids.has(card.id) &&
                  !active?.cards.some((pending) => pending.id === card.id),
              )
              .map((card) => card.id as SeatCardId<Game>)
          : [];
      // A concealed source can reveal a different ID on acceptance. Suppress
      // a second flight when the already-filled destination is replaced by
      // exactly that many new cards; never invent a persistent hidden identity.
      const arrivingIds =
        previous.current.incoming > 0 &&
        newlyArriving.length === previous.current.incoming &&
        count === previous.current.count
          ? []
          : newlyArriving;
      useLayoutEffect(() => {
        // Include authority as well as the display list so rejection cannot replay an old arrival.
        previous.current = {
          source,
          me,
          ids: new Set([...actual, ...cards].map((card) => card.id)),
          incoming: incoming ? active.cards.length : 0,
          count,
        };
      });
      return {
        cards,
        count,
        arrivingIds,
      };
    }

    /** One card's face and pending status, shared by every standard card control. */
    function useCardPresentation(
      cardId: SeatCardId<Game>,
    ): CardPresentation<Game, Enabled> {
      const game = useGame();
      const session = useGestureSession();
      const landing = useGestureState(session, (state) =>
        state.drag?.settling ? state.drag.landing : null,
      );
      const active = landing;
      const captured = active?.cards.find((card) => card.id === cardId);
      const card =
        game.cards.find(cardId) ??
        (captured as Card<Game, Enabled> | undefined);
      return {
        card,
        isPending: !!captured,
        hidden:
          card?.hidden === true || (!!captured && active?.concealed === true),
      };
    }

    const shortcutsOf = (snapshot: Snapshot) =>
      (
        snapshot as Snapshot & {
          readonly shortcuts?: ShortcutsController<Game>;
        }
      ).shortcuts;
    const noShortcutsConfiguration = createStore<ShortcutOptions<Game> | null>(
      null,
    );
    const sameHints = (
      left: readonly ShortcutHint<Game>[],
      right: readonly ShortcutHint<Game>[],
    ) =>
      left.length === right.length &&
      left.every((hint, index) => {
        const next = right[index];
        return (
          hint.label === next.label &&
          hint.kind === next.kind &&
          (hint.kind !== "interaction" ||
            (next.kind === "interaction" &&
              hint.interaction === next.interaction)) &&
          hint.keys.length === next.keys.length &&
          hint.keys.every((key, at) => key === next.keys[at])
        );
      });
    /** Current eligible hints; configuration and projected domains each notify their own readers. */
    function useShortcutHints(
      target: ShortcutTarget<Game> | null,
    ): readonly ShortcutHint<Game>[] {
      const controller = shortcutsOf(useInstance());
      const session = useGestureSession();
      useSelector(session.store, () => session.getShortcutActivity(), {
        compare: (left, right) =>
          left.focusedTarget === right.focusedTarget &&
          left.pointerActive === right.pointerActive &&
          left.touch === right.touch,
      });
      useGame(
        (snapshot) =>
          shortcutsOf(snapshot)?.getHints(
            target,
            session.getShortcutActivity() as ShortcutActivity<Game>,
          ) ?? [],
        {
          compare: sameHints,
        },
      );
      return useSelector(
        controller?.configuration ?? noShortcutsConfiguration,
        () =>
          controller?.getHints(
            target,
            session.getShortcutActivity() as ShortcutActivity<Game>,
          ) ?? [],
        { compare: sameHints },
      );
    }

    /** Installs the authored keyboard bindings for this mounted application. */
    function useGameShortcuts(options: ShortcutOptions<Game>): {
      readonly target: ShortcutTarget<Game> | null;
      readonly hints: readonly ShortcutHint<Game>[];
    } {
      const instance = useInstance();
      const session = useGestureSession();
      // Feature-composition boundary: this binding and its installed root feature share Game.
      const controller = shortcutsOf(instance);
      if (!controller)
        throw new Error(
          "useGameShortcuts requires shortcutsFeature in the game binding.",
        );
      useShortcutsAdapter(instance, controller, session, options, (result) => {
        if (result instanceof Error) instance.getOptions().onError?.(result);
        else if (result.kind === "interaction" && !result.result.accepted)
          instance.getOptions().onError?.(
            new Error(result.result.message ?? result.result.errorCode, {
              cause: result.result,
            }),
          );
      });
      const target = useGestureState(
        session,
        (state) => state.activeTarget,
      ) as ShortcutTarget<Game> | null;
      const hints = useShortcutHints(target);
      return { target, hints };
    }

    /** Shares the canonical pointer and keyboard focus with a zone, tile or board control. */
    function useShortcutTarget(target: ShortcutTarget<Game>) {
      const session = useGestureSession();
      const id = `${session.id}${useId()}`;
      const latest = useRef<RuntimeShortcutTarget>(target);
      const targetKey = inputValueKey(target);
      useLayoutEffect(() => {
        latest.current = target;
      });
      useLayoutEffect(
        () => session.registerTarget(id, () => latest.current),
        [session, id, targetKey],
      );
      return { props: session.targetProps(id) };
    }

    /** The card being dragged, and a ref that keeps its copy under the pointer. */
    function useDragOverlay(): DragOverlay<Game> | null {
      const session = useGestureSession();
      const drag = useGestureState(session, (state) => state.drag);
      return drag
        ? {
            cardId: drag.cardId as SeatCardId<Game>,
            cardIds: drag.cardIds as readonly SeatCardId<Game>[],
            settling: drag.settling,
            // The drag feature resolved this target from this game's routes.
            target: drag.target as DropTarget<Game> | null,
            landing: drag.landing
              ? {
                  zoneId: drag.landing.zoneId as IdOf<Game, "zoneId">,
                  hostId: drag.landing.hostId as ZoneHostId<Game>,
                  index: drag.landing.index,
                }
              : null,
            fit: drag.fit,
            ref: session.overlayRef,
          }
        : null;
    }

    /**
     * Marks a row of cards that fits without scrolling, such as a hand. A
     * finger pressed on one of its cards slides along the row: `cardAt`
     * names the card whose resting place is under a viewport point, or null
     * off the row. That card becomes active; lifting the finger there clicks
     * it, and pulling up drags it.
     */
    function useCardRow(
      cardAt: (point: {
        readonly x: number;
        readonly y: number;
      }) => SeatCardId<Game> | null,
    ): CardRow {
      const session = useGestureSession();
      const id = `${session.id}${useId()}`;
      const latest = useRef(cardAt);
      useLayoutEffect(() => {
        latest.current = cardAt;
      });
      useLayoutEffect(
        () => session.registerRow(id, (point) => latest.current(point)),
        [session, id],
      );
      return { props: session.rowProps(id) };
    }

    /** Presentation focus shared by the fan, inspection and pointer activation. */
    function useActiveCard(): SeatCardId<Game> | null {
      const session = useGestureSession();
      return useGestureState(
        session,
        (state) =>
          (state.activeTarget?.kind === "card"
            ? state.activeTarget.value
            : null) as SeatCardId<Game> | null,
      );
    }

    return {
      GameProvider,
      useGame,
      Subscribe,
      useCardGesture,
      useCardRow,
      useActiveCard,
      useGameShortcuts,
      useShortcutTarget,
      useShortcutHints,
      useDropArea,
      useDragOverlay,
      useZonePresentation,
      useCardPresentation,
    };
  };
}
