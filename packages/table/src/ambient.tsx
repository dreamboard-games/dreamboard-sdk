import {
  ambientCommandsEqual,
  isBuiltInAmbientTrackId,
  type AmbientCommand,
  type AmbientInput,
  type AmbientSource,
  type GameSource,
} from "@dreamboard-games/sdk";
import {
  createContext,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { useGame } from "./runtime";

interface AmbientEntry {
  readonly id: symbol;
  readonly order: number;
  command: AmbientCommand | null;
}

interface AmbientCoordinator {
  allocateOrder(): number;
  upsert(id: symbol, order: number, command: AmbientCommand | null): void;
  remove(id: symbol): void;
}

const AmbientContext = createContext<AmbientCoordinator | null>(null);

function resolveAmbientCommand(
  input: AmbientInput,
  source: GameSource,
): AmbientCommand | null {
  if (input === null) return null;
  if (typeof input === "string") {
    return isBuiltInAmbientTrackId(input) ? { source: { track: input } } : null;
  }
  const resolvedSource = resolveAmbientSource(input.source, source);
  if (!resolvedSource) return null;
  return {
    source: resolvedSource,
    ...(input.volume !== undefined && { volume: input.volume }),
    ...(input.fadeMs !== undefined && { fadeMs: input.fadeMs }),
    ...(input.loop !== undefined && { loop: input.loop }),
  };
}

function resolveAmbientSource(
  source: AmbientSource,
  gameSource: GameSource,
): AmbientCommand["source"] | null {
  if (typeof source === "string") {
    return isBuiltInAmbientTrackId(source) ? { track: source } : null;
  }
  if ("track" in source) {
    return isBuiltInAmbientTrackId(source.track)
      ? { track: source.track }
      : null;
  }
  const assetPath =
    gameSource.resolveAssetPath?.(source.src) ??
    (source.src.startsWith("assets/") ? source.src : undefined);
  return assetPath ? { assetPath } : null;
}

/** Coordinates ambient music requests inside a table provider so nested phases can override and restore smoothly. */
export function AmbientProvider({
  children,
}: {
  readonly children: ReactNode;
}) {
  const game = useGame();
  const source = game.getOptions().source;
  const sourceRef = useRef(source);
  const lastSourceRef = useRef(source);
  sourceRef.current = source;

  const entriesRef = useRef<AmbientEntry[]>([]);
  const activeRef = useRef<AmbientCommand | null | undefined>(undefined);
  const hadAmbientRef = useRef(false);

  const flush = () => {
    const entries = entriesRef.current;
    let highest: AmbientEntry | undefined;
    for (const entry of entries) {
      if (!highest || entry.order > highest.order) highest = entry;
    }
    const next: AmbientCommand | null | undefined = highest
      ? highest.command
      : hadAmbientRef.current
        ? null
        : undefined;
    if (next === undefined) return;
    if (
      activeRef.current !== undefined &&
      ambientCommandsEqual(activeRef.current, next)
    )
      return;
    activeRef.current = next;
    sourceRef.current.setAmbient?.(next);
  };

  useEffect(() => {
    if (lastSourceRef.current === source) return;
    lastSourceRef.current = source;
    if (activeRef.current !== undefined) {
      source.setAmbient?.(activeRef.current);
    }
  }, [source]);

  const coordinator = useMemo<AmbientCoordinator>(() => {
    let nextOrder = 0;
    return {
      allocateOrder() {
        return ++nextOrder;
      },
      upsert(id, order, command) {
        hadAmbientRef.current = true;
        const entries = entriesRef.current;
        const existing = entries.find((entry) => entry.id === id);
        if (existing) existing.command = command;
        else entries.push({ id, order, command });
        flush();
      },
      remove(id) {
        const entries = entriesRef.current;
        const index = entries.findIndex((entry) => entry.id === id);
        if (index === -1) return;
        entries.splice(index, 1);
        flush();
      },
    };
  }, []);

  return <AmbientContext value={coordinator}>{children}</AmbientContext>;
}

/**
 * Declares the ambient music track or custom audio asset for the current table or phase.
 * Pass `null` to fade out to silence, or `undefined` to leave the current ambient music unchanged.
 */
export function useAmbientMusic(input: AmbientInput | undefined): void {
  const game = useGame();
  const source = game.getOptions().source;
  const coordinator = useContext(AmbientContext);
  const [{ id, order }] = useState(() => ({
    id: Symbol("ambient"),
    order: coordinator?.allocateOrder() ?? 0,
  }));

  const command =
    input === undefined ? undefined : resolveAmbientCommand(input, source);
  const commandRef = useRef(command);
  commandRef.current = command;
  const key =
    command === undefined
      ? "unset"
      : command === null
        ? "null"
        : JSON.stringify(command);

  const hasRegisteredRef = useRef(false);

  useEffect(() => {
    const next = commandRef.current;
    if (next === undefined) {
      if (hasRegisteredRef.current) {
        hasRegisteredRef.current = false;
        if (coordinator) coordinator.remove(id);
        else source.setAmbient?.(null);
      }
      return;
    }
    hasRegisteredRef.current = true;
    if (coordinator) coordinator.upsert(id, order, next);
    else source.setAmbient?.(next);
  }, [coordinator, id, order, source, key]);

  useEffect(() => {
    return () => {
      if (!hasRegisteredRef.current) return;
      hasRegisteredRef.current = false;
      if (coordinator) coordinator.remove(id);
      else source.setAmbient?.(null);
    };
  }, [coordinator, id, source]);
}
