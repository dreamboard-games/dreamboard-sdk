import { useEffect, useRef, useState, type ReactNode } from "react";
import type { GameSource } from "@dreamboard-games/sdk";
import { GameProvider, useGame } from "./game";
import { App } from "./App";

type Notice = {
  message: string;
  source: GameSource;
  version: number | null;
  me: string | null;
};

function ErrorNotice({
  error,
  source,
  dismiss,
}: {
  error: Notice | null;
  source: GameSource;
  dismiss(): void;
}) {
  const notice = useRef<HTMLDivElement>(null);
  useEffect(() => {
    notice.current?.scrollIntoView({ block: "nearest" });
  }, [error]);
  const version = useGame((state) => state.version);
  const me = useGame((state) => state.me?.id ?? null);
  if (
    !error ||
    error.source !== source ||
    error.version !== version ||
    error.me !== me
  ) {
    return null;
  }
  return (
    <div ref={notice} role="alert" className="ludo-error-notice">
      <p>{error.message}</p>
      <button type="button" onClick={dismiss}>
        Dismiss
      </button>
    </div>
  );
}

export function GameShell({
  source,
  onSeatChange,
  botsEnabled,
  onToggleBots,
  onBotStep,
  onNewGame,
  children,
}: {
  source: GameSource;
  onSeatChange?: (id: string) => void;
  botsEnabled?: boolean;
  onToggleBots?: () => void;
  onBotStep?: (expectedVersion?: number) => Promise<boolean>;
  onNewGame?: () => void;
  children?: ReactNode;
}) {
  const [error, setError] = useState<Notice | null>(null);
  return (
    <GameProvider
      source={source}
      onError={(value) => {
        const snapshot = source.store.get().snapshot;
        setError({
          message: value instanceof Error ? value.message : String(value),
          source,
          version: snapshot?.version ?? null,
          me: snapshot?.me ?? null,
        });
      }}
    >
      {children}
      <App
        onSeatChange={onSeatChange}
        botsEnabled={botsEnabled}
        onToggleBots={onToggleBots}
        onBotStep={onBotStep}
        onNewGame={onNewGame}
        notice={
          <ErrorNotice
            error={error}
            source={source}
            dismiss={() => setError(null)}
          />
        }
      />
    </GameProvider>
  );
}
