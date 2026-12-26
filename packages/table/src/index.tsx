import type { ComponentProps, ComponentType } from "react";
import {
  createTableHooks,
  RuntimeContext,
  type TableHooks,
  type TableOptions,
} from "./runtime";
import type { GameTableProps, TableZoneProps } from "./types";
import {
  createActionPreview,
  type ActionPreview,
} from "./components/action-preview";
import { SubmitStatus } from "./components/submit-status";
import { AmbientProvider } from "./ambient";
import { CardMotionProvider } from "./components/card-motion";
import { GameTable } from "./components/game-table";
import { TableZone } from "./components/zone";
import { Hand, type HandProps } from "./components/hand";
import { HandDrawer } from "./components/hand-drawer";
import { CardRow, type CardRowProps } from "./components/card-row";
import { CardPile, type CardPileProps } from "./components/card-pile";
import { CardControl, type CardControlProps } from "./components/card-control";
import { DrawPile, type DrawPileProps } from "./components/draw-pile";
import { DropArea, type DropAreaProps } from "./components/drop-area";
import { Actions, type ActionsProps } from "./components/actions";
import {
  BoardTargets,
  type BoardTargetsProps,
} from "./components/board-targets";
import {
  InteractionForm,
  type InteractionFormProps,
} from "./components/interaction-form";
import { TurnBanner } from "./components/turn-banner";
import { Inspector } from "./components/inspector";
import { CardPreview } from "./components/card-preview";
import { Seat } from "./components/seat";
import { Die, Dice, type DieProps, type DiceProps } from "./components/dice";

export { useAmbientMusic } from "./ambient";
export type {
  AmbientInput,
  AmbientSource,
  AmbientSpec,
  BuiltInAmbientTrackId,
} from "@dreamboard-games/sdk";
export { TableLocaleProvider } from "./table-locale";
export type { TableLocale } from "./table-messages";
export type * from "./types";
export type {
  TableOptions,
  TableCard,
  TableModel,
  TableFeatures,
} from "./runtime";
export type {
  HandProps,
  CardRowProps,
  CardPileProps,
  CardControlProps,
  DrawPileProps,
  DropAreaProps,
  ActionsProps,
  BoardTargetsProps,
  InteractionFormProps,
};
export type { ActionPreview, ActionHandoff } from "./components/action-preview";
export type TableBinding<G, Intent = never> = TableHooks<G> & {
  useActionPreview(): ActionPreview<Intent>;
  GameTable: ComponentType<GameTableProps<G>>;
  TableZone: ComponentType<TableZoneProps<G>>;
  Hand: ComponentType<HandProps<G>>;
  HandDrawer: ComponentType<HandProps<G>>;
  CardRow: ComponentType<CardRowProps<G>>;
  CardPile: ComponentType<CardPileProps<G>>;
  CardControl: ComponentType<CardControlProps<G>>;
  DrawPile: ComponentType<DrawPileProps<G>>;
  DropArea: ComponentType<DropAreaProps<G>>;
  Actions: ComponentType<ActionsProps<G>>;
  BoardTargets: ComponentType<BoardTargetsProps<G>>;
  InteractionForm: ComponentType<InteractionFormProps<G>>;
  TurnBanner: typeof TurnBanner;
  Inspector: typeof Inspector;
  Seat: typeof Seat;
  CardPreview: typeof CardPreview;
  Die: ComponentType<DieProps<G>>;
  Dice: ComponentType<DiceProps<G>>;
};
/** Binds public controls to the game's literal ids, card data and interaction descriptors.
 * Each returned provider owns its SDK instance, gesture session and table motion. */
export function createTable<G, Intent = never>(
  options?: TableOptions<G>,
): TableBinding<G, Intent>;
export function createTable(options: TableOptions<unknown> = {}): object {
  const hooks = createTableHooks(options);
  const { Provider: PreviewProvider, useActionPreview } =
    createActionPreview<unknown>();
  function GameProvider({
    children,
    ...props
  }: ComponentProps<typeof hooks.GameProvider>) {
    return (
      <hooks.GameProvider {...props}>
        <RuntimeContext value={hooks}>
          <AmbientProvider>
            <CardMotionProvider>
              <PreviewProvider>
                {children}
                <SubmitStatus />
              </PreviewProvider>
            </CardMotionProvider>
          </AmbientProvider>
        </RuntimeContext>
      </hooks.GameProvider>
    );
  }
  return {
    ...hooks,
    useActionPreview,
    GameProvider,
    GameTable,
    TableZone,
    Hand,
    HandDrawer,
    CardRow,
    CardPile,
    CardControl,
    DrawPile,
    DropArea,
    Actions,
    BoardTargets,
    InteractionForm,
    TurnBanner,
    Inspector,
    Seat,
    CardPreview,
    Die,
    Dice,
  } satisfies TableBinding<unknown, unknown>;
}

export * from "./components/table-surface";
export {
  Card,
  CardBack,
  type CardProps,
  type CardState,
} from "./components/card";
export * from "./components/seat";
export * from "./components/card-preview";
export * from "./components/dice";
export * from "./components/board-token";
export * from "./components/board-camera";
export * from "./components/board-viewport";
export * from "./components/event-log";
export * from "./components/move-history";
export * from "./components/image-card";
export * from "./components/move-notice";
export * from "./components/pile";
export * from "./components/playing-card";
export * from "./components/resources";
export * from "./components/results";
export * from "./components/scenario-controls";
export * from "./components/square-grid";
export * from "./components/standings";
export * from "./components/zone-actions";

export * from "./components/learning";
export * from "./components/table-stage";
export * from "./components/presentation";
export * from "./components/card-flight";
export * from "./components/card-reader";
export * from "./components/card-swipe";
