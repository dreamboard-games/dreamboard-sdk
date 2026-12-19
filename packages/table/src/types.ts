import type {
  AmbientInput,
  AnyInteraction,
  DropAreaBinding,
  IdOf,
  InteractionKey,
  InteractionParams,
  Player,
  ShortcutBinding,
  ShortcutZoneTarget,
  ZoneHostId,
  ZoneMetadata,
} from "@dreamboard-games/sdk";
import type { CardGestureOptions } from "@dreamboard-games/sdk/react";
import type { ComponentType, ReactNode } from "react";
import type { TableCard, TableFeatures } from "./runtime";
import type { CardState } from "./components/card";
import type { TableSurfaceProps } from "./components/table-surface";

export interface ZoneLayout {
  readonly display: "pile" | "row" | "hand" | "reference" | "tray";
  readonly size?: "compact" | "standard" | "wide";
  readonly newRow?: boolean;
  /** Expected visible card count for a row (proportions shared bands). */
  readonly slots?: number;
  /** Secondary rows collapse compactly when empty; primary rows stay generous. */
  readonly prominence?: "primary" | "secondary";
  /** Optional named shared table section (e.g. "Market") shown as a local tab. */
  readonly section?: string;
  /** Optional supply deck and target card count for setup fill and one-click Refill. */
  readonly refill?: {
    readonly from: string;
    readonly count: number;
  };
}
export interface TableZoneDefinition<G = unknown> extends ZoneMetadata {
  readonly id: IdOf<G, "zoneId">;
  readonly layout: ZoneLayout;
}
export type TableAddress<G> =
  ShortcutZoneTarget<G> extends infer T
    ? T extends { zoneId: infer Z; hostId: infer H }
      ? { zoneId: Z; hostId: H }
      : never
    : never;
export type TableDestination<G> =
  TableAddress<G> extends infer T
    ? T extends { zoneId: infer Z; hostId: infer H }
      ? { destinationZoneId: Z; destinationHostId: H }
      : never
    : never;
export type TableAction<G> = AnyInteraction<G, TableFeatures<G>>;
type CommandParams<P> = keyof P extends never
  ? { params?: never }
  : Record<never, never> extends P
    ? { params?: P }
    : { params: P };
export type TableCommand<G> = {
  [K in InteractionKey<G>]: { interaction: K } & CommandParams<
    InteractionParams<G, K>
  >;
}[InteractionKey<G>];
export type TableDrawBinding<G = unknown> = {
  [K in InteractionKey<G>]: TableDestination<G> & {
    interaction: K;
    /** Optional resolver for dragging a top card onto any valid zone on the table. */
    resolveDropParams?: (
      target: TableAddress<G>,
    ) => InteractionParams<G, K> | null;
    menu?: ReactNode;
  } & CommandParams<InteractionParams<G, K>>;
}[InteractionKey<G>];
type PickRoute<T> = T extends { interaction: unknown; position: unknown }
  ? Pick<T, Extract<keyof T, "interaction" | "input">>
  : never;
export type ReorderBinding<G> = PickRoute<DropAreaBinding<G>>;
export type RenderCard<G> = (
  card: TableCard<G>,
  state: CardState,
  layout?: boolean,
) => ReactNode;
export interface TableZoneProps<G = unknown> {
  readonly zone: TableZoneDefinition<G>;
  readonly hostId: ZoneHostId<G>;
  readonly drop?: DropAreaBinding<G> | null;
  readonly fallbackDrop?: DropAreaBinding<G> | null;
  readonly reorder?: ReorderBinding<G>;
  /** A precise position for one incoming card when the primary drop does not apply. */
  readonly insert?: ReorderBinding<G>;
  readonly selectable?: boolean;
  readonly batchDrag?: CardGestureOptions<G>["drag"];
  readonly draw?: TableDrawBinding<G>;
  readonly shuffle?: TableCommand<G>;
  /** Optional one-click Refill action for market/display rows supplied by a deck. */
  readonly refill?: TableCommand<G> & {
    readonly count: number;
  };
  readonly count?: number;
  readonly openingBack?: string | null;
  readonly renderCard?: RenderCard<G>;
  /** Draws the inspected face. Defaults to the idle card. */
  readonly renderPreview?: (card: TableCard<G>) => ReactNode;
  /** Which rules to explain when a card is blocked. */
  readonly isPrimaryCardAction?: (
    action: Pick<TableAction<G>, "id" | "key">,
  ) => boolean;
  readonly onChooseCardAction?: (
    card: TableCard<G>,
    action: TableAction<G>,
  ) => void;
}
export type TableSurfaceTexture =
  "felt" | "marbled" | "dots" | "linen" | "flat";

export type CardActionsLayout = "menu" | "toolbar";

export interface GameTableProps<G = unknown> {
  className?: string;
  ambient?: AmbientInput;
  bindings?: readonly ShortcutBinding<G>[];
  layout?: Partial<Record<IdOf<G, "zoneId">, ZoneLayout>>;
  /** Optional hex color overriding `--table` with automatic light/dark foreground contrast. */
  tableColor?: string;
  /** Optional tabletop surface micro-texture; defaults to `"felt"`. */
  tableSurface?: TableSurfaceTexture;
  /** Table action layout and popup styling. Free Play tables default to `"toolbar"`; custom games default to `"menu"`. */
  cardActionsLayout?: CardActionsLayout;
  actions?: ReactNode;
  turn?: ReactNode;
  /** Optional compact shared tray strip (e.g. dice & tokens) shown above shared zones. */
  tray?: ReactNode;
  /** Optional compact personal tray strip (e.g. viewer's dice & tokens) shown in the bottom dock above the hand. */
  playerTray?: ReactNode;
  status?: ReactNode;
  footer?: ReactNode;
  dealIntro?: boolean;
  renderCard?: RenderCard<G>;
  renderPlayer?(player: Player<G>): ReactNode;
  /** The surface may request a hidden seat slot whose contents the viewer cannot see. */
  renderZone?(
    zone: TableZoneDefinition<G>,
    hostId: ZoneHostId<G>,
    dealing: boolean,
  ): ReactNode;
  surface?: ComponentType<TableSurfaceProps<G>>;
}
