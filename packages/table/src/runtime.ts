import {
  boardFeature,
  feedbackFeature,
  type FeedbackOptions,
  cardSelectionFeature,
  dragFeature,
  handFeature,
  originsFeature,
  panZoomFeature,
  shortcutsFeature,
  type AssetKeyOf,
  type Card,
  type CoreInstance,
  type FeatureContext,
  type GameSnapshot,
  type HandOptions,
  type PanZoomOptions,
  type IdOf,
  type HandSort,
  type Player,
  type SeatCardId,
  type ShortcutZoneTarget as SDKZoneTarget,
} from "@dreamboard-games/sdk";
import {
  createGameHook,
  type CardGestureOptions,
  type SelectionOptions,
} from "@dreamboard-games/sdk/react";
import { createContext, useContext } from "react";

export interface TableOptions<G> {
  assets?: Readonly<Record<AssetKeyOf<G>, string>>;
  hand?: HandOptions<G>;
  feedback?: FeedbackOptions;
  viewport?: PanZoomOptions;
}

type ZoneSorts<G> = Partial<
  Readonly<Record<IdOf<G, "zoneId">, Readonly<Record<string, HandSort<G>>>>>
>;
export type TableFeatures<G> = {
  feedback: ReturnType<typeof feedbackFeature<G>>;
  selection: ReturnType<typeof cardSelectionFeature<G>>;
  drag: ReturnType<typeof dragFeature<G>>;
  hand: ReturnType<typeof handFeature<G, ZoneSorts<G>>>;
  origins: ReturnType<typeof originsFeature<G>>;
  shortcuts: ReturnType<typeof shortcutsFeature<G>>;
  board: ReturnType<typeof boardFeature<G>>;
  viewport: ReturnType<typeof panZoomFeature<G>>;
};
function tableFeatures<G>(
  core: CoreInstance<G>,
  context: FeatureContext<G>,
  options: TableOptions<G>,
): TableFeatures<G> {
  const selection = cardSelectionFeature(core, context);
  return {
    selection,
    feedback: feedbackFeature(core, options.feedback),
    hand: handFeature(core, context, options.hand),
    drag: dragFeature(core, context, {
      getSelection(id, route) {
        if (!route?.interaction) return undefined;
        const selected = selection.root.cardSelection.cardIds;
        return selected.length > 1 && selected.includes(id)
          ? selected
          : undefined;
      },
    }),
    origins: originsFeature(core),
    shortcuts: shortcutsFeature(core, context),
    board: boardFeature(core, context),
    viewport: panZoomFeature(core, context, options.viewport),
  };
}

export type TableModel<G> = GameSnapshot<G, TableFeatures<G>>;
export type TableCard<G> = Card<G, TableFeatures<G>>;
export function createTableHooks<G>(options: TableOptions<G>) {
  return createGameHook<G>()<TableFeatures<G>>({
    ...(options.assets === undefined ? {} : { assets: options.assets }),
    features: (core, context) => tableFeatures(core, context, options),
  });
}
export type TableHooks<G> = ReturnType<typeof createTableHooks<G>>;

/** Shared controls read the provider's live descriptors. Author-facing hooks retain the chosen game. */
type Hooks = TableHooks<unknown>;
export const RuntimeContext = createContext<Hooks | null>(null);
function useBindings() {
  const hooks = useContext(RuntimeContext);
  if (!hooks) throw new Error("Table controls require their GameProvider.");
  return hooks;
}
export type Game = unknown;
export type RuntimeGame = import("@dreamboard-games/sdk").GameInstance<
  Game,
  TableFeatures<Game>
>;
export const GameInstanceContext = createContext<RuntimeGame | null>(null);
export function useOptionalGame(): RuntimeGame | null {
  return useContext(GameInstanceContext);
}
export type GameModel = TableModel<Game>;
export type GameCard = TableCard<Game>;
export type GamePlayer = Player<Game>;
export type ZoneId = string;
export type InteractionKey = string;
export type CardId = SeatCardId<Game>;
export type ShortcutZoneTarget = SDKZoneTarget<Game>;
export type CardDrag = CardGestureOptions<Game>["drag"];
export function useGame(): RuntimeGame;
export function useGame<V>(
  selector: (model: GameModel) => V,
  options?: SelectionOptions<V>,
): V;
export function useGame<V>(
  selector?: (model: GameModel) => V,
  options?: SelectionOptions<V>,
) {
  const { useGame } = useBindings();
  // The selector overload subscribes exactly once in either form.
  return selector ? useGame(selector, options) : useGame();
}
export function useCardRow(...args: Parameters<Hooks["useCardRow"]>) {
  return useBindings().useCardRow(...args);
}
export function useDropArea(...args: Parameters<Hooks["useDropArea"]>) {
  return useBindings().useDropArea(...args);
}
export function useGameShortcuts(
  ...args: Parameters<Hooks["useGameShortcuts"]>
) {
  return useBindings().useGameShortcuts(...args);
}
export function useActiveCard(...args: Parameters<Hooks["useActiveCard"]>) {
  return useBindings().useActiveCard(...args);
}
export function useCardGesture(...args: Parameters<Hooks["useCardGesture"]>) {
  return useBindings().useCardGesture(...args);
}
export function useDragOverlay(...args: Parameters<Hooks["useDragOverlay"]>) {
  return useBindings().useDragOverlay(...args);
}
export function useZonePresentation(
  ...args: Parameters<Hooks["useZonePresentation"]>
) {
  return useBindings().useZonePresentation(...args);
}
export function useCardPresentation(
  ...args: Parameters<Hooks["useCardPresentation"]>
) {
  return useBindings().useCardPresentation(...args);
}
export function useShortcutHints(
  ...args: Parameters<Hooks["useShortcutHints"]>
) {
  return useBindings().useShortcutHints(...args);
}
export function useShortcutTarget(
  ...args: Parameters<Hooks["useShortcutTarget"]>
) {
  return useBindings().useShortcutTarget(...args);
}
