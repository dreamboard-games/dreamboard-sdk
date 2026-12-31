import { useControlPreview } from "./action-preview";
import { usePendingFor } from "./use-pending-for";
import { useTableMessages } from "../table-locale";
import { CardFlightLayer } from "./card-flight";
import { Drawer } from "@base-ui/react/drawer";
import {
  createContext,
  useContext,
  useId,
  useState,
  type ReactElement,
  type ReactNode,
  useRef,
} from "react";
import { useHostCorners } from "./host-insets";
import { useAmbientMusic } from "../ambient";
import { useGame } from "../runtime";
import { CardPreview } from "./card-preview";
import { InteractionForm } from "./interaction-form";
import { TableLayout } from "./table-surface";
import { Button } from "../ui/button";
import {
  getCardActions,
  getCardActionInput,
  ZoneCardActions,
  type CardAction,
} from "./card-actions";
import type { AmbientInput, SourceSnapshot } from "@dreamboard-games/sdk";

export type CardTapMode = "select" | "instant" | "menu" | "inspect";
interface StagedCard {
  id: string;
  bindings: React.ContextType<typeof ZoneCardActions>;
  choose?(action: CardAction): void;
  preview: ReactNode;
}
interface Staging {
  selected: StagedCard | null;
  reason?: string;
  stage(card: StagedCard | null, reason?: string): void;
  commit(card: StagedCard, action: CardAction): void;
}
const Staged = createContext<Staging | null>(null);
export const useStagedCard = () => useContext(Staged);

const InTableSheet = createContext(false);
export const useInTableSheet = () => useContext(InTableSheet);

export type TableStageLayout = "docked" | "full-bleed" | "board";
export type TableSheetSurface = "paper" | "table";

/**
 * A bounded arena, with persistent space for the hand and primary action.
 * `layout="full-bleed"` gives the whole screen to the arena and floats `top`,
 * `hand` and `footer` over its edges.
 * `layout="board"` pairs a non-overlapping aspect-bounded board with a desktop
 * right sidebar (`sideRail` + pinned `footer` action hearth) and stacks into a
 * mobile top bar (`top` + `sideRail` drawer), board, and bottom `footer` hearth.
 */
export function TableStage({
  top,
  hand,
  footer,
  layout = "docked",
  ambient,
  children,
  overlay,
  sideRail,
  detailsLabel = "Details",
  sheetSurface = "paper",
  departurePlayer,
  presentationKey,
}: {
  top?: ReactNode;
  hand?: ReactNode;
  footer?: ReactNode;
  layout?: TableStageLayout;
  ambient?: AmbientInput;
  children: ReactNode;
  overlay?: ReactNode;
  sideRail?: ReactNode;
  detailsLabel?: string;
  /** Surface theme for built-in stage sheets (`"table"` harmonizes with dark tables). */
  sheetSurface?: TableSheetSurface;
  departurePlayer?: string;
  presentationKey?: string;
}) {
  const game = useGame();
  useAmbientMusic(ambient);
  const requestsHostCorners =
    (layout === "docked" || layout === "board") && Boolean(top);
  useHostCorners(requestsHostCorners);
  const snapshot = game.snapshot;
  const source = game.getOptions().source;
  const [state, setState] = useState<{
    snapshot: SourceSnapshot | null;
    selected: StagedCard | null;
    reason?: string;
  } | null>(null);
  const [pending, setPending] = useState<{
    source: typeof source;
    snapshot: SourceSnapshot;
    key: string;
    input: string;
    card: string;
    step: number;
    awaitAdvance: boolean;
  } | null>(null);
  const candidate = pending && game.interactions.find(pending.key);
  const step = candidate?.getStep();
  // A committed card remains in the server's saved choices on subsequent steps.
  const advanced = !!(
    pending &&
    step &&
    step.index > pending.step &&
    step.selected[pending.input] === pending.card
  );
  const sameFrame = pending?.snapshot === snapshot;
  const ownsRoute =
    pending &&
    candidate &&
    snapshot &&
    source === pending.source &&
    snapshot.me === pending.snapshot.me &&
    (sameFrame || advanced);
  if (pending && !ownsRoute) setPending(null);
  const route =
    ownsRoute && (!pending.awaitAdvance || advanced) ? candidate : undefined;
  const presentationLocked = Boolean(presentationKey && overlay);

  function commit(card: StagedCard, action: CardAction) {
    const input = getCardActionInput(action, card.id);
    if (!input || !snapshot) return;
    if (card.choose) card.choose(action);
    else {
      const submit =
        input.selectionMode === "single" && action.getInputs().length === 1;
      const start = action.getStep();
      if (!submit || (start && start.index + 1 < start.total)) {
        setPending({
          source,
          snapshot,
          key: action.key,
          input: input.key,
          card: card.id,
          step: start?.index ?? -1,
          awaitAdvance: submit,
        });
      }
      if (submit) action.getSubmitHandler({ [input.key]: card.id })();
      else input.getSelectHandler(card.id)();
    }
    setState(null);
  }
  const details = sideRail && (
    <TableSheet
      trigger={<Button>{detailsLabel}</Button>}
      title={detailsLabel}
      surface={sheetSurface}
    >
      {sideRail}
    </TableSheet>
  );
  return (
    <Staged
      value={{
        commit,
        selected: state?.snapshot === snapshot ? state.selected : null,
        reason: state?.snapshot === snapshot ? state.reason : undefined,
        stage: (selected, reason) => setState({ snapshot, selected, reason }),
      }}
    >
      <main className="db-table-stage" data-layout={layout}>
        <CardFlightLayer
          inert={presentationLocked}
          departurePlayer={departurePlayer}
          presentationKey={presentationKey}
        >
          {layout === "full-bleed" ? (
            <div className="db-table-table">
              <div className="db-stage-arena">{children}</div>
            </div>
          ) : layout === "board" ? (
            <div className="db-board-shell">
              {(top || sideRail) && (
                <div className="db-board-mobile-top">
                  <div className="db-board-mobile-top-main">{top}</div>
                  {sideRail && (
                    <div className="db-board-mobile-details">{details}</div>
                  )}
                </div>
              )}
              <div className="db-board-body">
                <div className="db-stage-arena">{children}</div>
                {(sideRail || footer) && (
                  <aside className="db-board-sidebar">
                    {sideRail && (
                      <div className="db-board-sidebar-body">{sideRail}</div>
                    )}
                    {footer && <div className="db-board-hearth">{footer}</div>}
                  </aside>
                )}
              </div>
            </div>
          ) : (
            <TableLayout
              top={top}
              dock={
                <>
                  <div className="db-stage-hand">{hand}</div>
                  {footer}
                </>
              }
            >
              <div className="db-stage-arena">{children}</div>
              {sideRail && (
                <>
                  <aside className="db-stage-rail">{sideRail}</aside>
                  <div className="db-stage-details">{details}</div>
                </>
              )}
            </TableLayout>
          )}
        </CardFlightLayer>
        {layout === "full-bleed" && (top || sideRail) && (
          <div
            className="db-stage-hud"
            data-edge="top"
            inert={presentationLocked}
          >
            {top}
            {sideRail && details}
          </div>
        )}
        {layout === "full-bleed" && (hand || footer) && (
          <div
            className="db-stage-hud"
            data-edge="bottom"
            inert={presentationLocked}
          >
            {hand && <div className="db-stage-hand">{hand}</div>}
            {footer}
          </div>
        )}
        {overlay}
        {route && (
          <TableSheet
            open
            onOpenChange={(open) => {
              if (!open) setPending(null);
            }}
            title={route.label}
          >
            <InteractionForm interaction={route.key} />
          </TableSheet>
        )}
      </main>
    </Staged>
  );
}
export function ActionDock({
  prompt,
  children,
  inspectLabel = "Inspect card",
  cardPrompt,
  invalidLabel,
}: {
  prompt?: ReactNode;
  children?: ReactNode;
  /** Null leaves inspection to the card's own hold or hover preview. */
  inspectLabel?: string | null;
  cardPrompt?(id: string): ReactNode;
  invalidLabel?: string;
}) {
  const staged = useStagedCard();
  const selected = staged?.selected;
  const request = useControlPreview();
  const origin = useId();
  const text = useTableMessages();
  const slow = usePendingFor(
    request.active?.origin === origin
      ? request.active.clientActionId
      : undefined,
  );
  const card = useGame((game) =>
    selected ? game.cards.find(selected.id) : undefined,
  );
  const actions =
    card && selected ? getCardActions(card, selected.bindings) : [];
  const dock = useRef<HTMLElement>(null);
  const [preview, setPreview] = useState<{
    selected: StagedCard;
    anchor: HTMLElement;
  } | null>(null);
  return (
    <footer ref={dock} className="db-stage-actions">
      <div role="status" className="db-stage-prompt">
        {slow
          ? text.submitting
          : staged?.reason
            ? (invalidLabel ?? staged.reason)
            : ((card && cardPrompt?.(card.id)) ?? prompt)}
      </div>
      <div className="db-stage-buttons">
        {card && selected && actions.length
          ? actions.map((action) => (
              <Button
                key={action.key}
                onClick={() => {
                  const commit = () => staged.commit(selected, action);
                  if (selected.choose) commit();
                  else request.track(action.id, origin, commit);
                  card.game.feedback.play("card.slide", "medium");
                }}
              >
                {action.label}
              </Button>
            ))
          : children}
        {selected && inspectLabel !== null && (
          <Button
            variant="outline"
            onClick={() => {
              card?.game.feedback.play("button.tap", "tick");
              const anchor = dock.current
                ?.closest(".db-table-stage")
                ?.querySelector<HTMLElement>(
                  `[data-card="${CSS.escape(selected.id)}"]`,
                );
              if (anchor) setPreview({ selected, anchor });
            }}
          >
            {inspectLabel}
          </Button>
        )}
      </div>
      {preview && selected && preview.selected === selected && (
        <CardPreview
          via="action"
          anchor={preview.anchor}
          onClose={() => setPreview(null)}
        >
          {selected.preview}
        </CardPreview>
      )}
    </footer>
  );
}

export function OpponentStrip({
  seats,
  onInspectPlayer,
}: {
  seats: readonly {
    id: string;
    label: ReactNode;
    detail?: ReactNode;
    active?: boolean;
    color?: string;
  }[];
  onInspectPlayer?(id: string): void;
}) {
  return (
    <div className="db-opponent-strip">
      {seats.map((seat) => (
        <div
          key={seat.id}
          data-player={seat.id}
          data-active={seat.active || undefined}
        >
          {onInspectPlayer ? (
            <button type="button" onClick={() => onInspectPlayer(seat.id)}>
              <span style={{ borderColor: seat.color }}>{seat.label}</span>
              <small>{seat.detail}</small>
            </button>
          ) : (
            <>
              <span style={{ borderColor: seat.color }}>{seat.label}</span>
              <small>{seat.detail}</small>
            </>
          )}
        </div>
      ))}
    </div>
  );
}
export function TableSheet({
  trigger,
  open,
  onOpenChange,
  title,
  closeLabel = "Done",
  surface = "paper",
  children,
}: {
  trigger?: ReactElement;
  open?: boolean;
  onOpenChange?(open: boolean): void;
  title: ReactNode;
  closeLabel?: string;
  /** `"paper"` uses `--background`/`--foreground`; `"table"` harmonizes with the game's table palette (`--table`/`--table-foreground`). */
  surface?: TableSheetSurface;
  children: ReactNode;
}) {
  return (
    <Drawer.Root open={open} onOpenChange={onOpenChange} swipeDirection="down">
      {trigger && <Drawer.Trigger render={trigger} />}
      <Drawer.Portal>
        <Drawer.Backdrop className="db-stage-sheet-backdrop" />
        <Drawer.Viewport className="db-stage-sheet-viewport">
          <Drawer.Popup className="db-stage-sheet" data-surface={surface}>
            <div className="db-stage-sheet-handle" aria-hidden="true" />
            <header>
              <Drawer.Title>{title}</Drawer.Title>
              <Drawer.Close render={<Button variant="outline" />}>
                {closeLabel}
              </Drawer.Close>
            </header>
            <Drawer.Content className="db-stage-sheet-body">
              <InTableSheet.Provider value={true}>
                {children}
              </InTableSheet.Provider>
            </Drawer.Content>
          </Drawer.Popup>
        </Drawer.Viewport>
      </Drawer.Portal>
    </Drawer.Root>
  );
}
