import { useState } from "react";
import type { GameSource } from "@dreamboard-games/sdk";
import { ClashTable, GameProvider } from "./game";

export function App({
  source,
  onSeatChange,
  botsEnabled,
  onToggleBots,
  onReset,
}: {
  source: GameSource;
  onSeatChange?: (id: string) => void;
  botsEnabled?: boolean;
  onToggleBots?: () => void;
  onReset?: () => void;
}) {
  const [error, setError] = useState<string | null>(null);
  return (
    <GameProvider source={source} onError={(err) => setError(String(err))}>
      <ClashTable
        onSeatChange={onSeatChange}
        botsEnabled={botsEnabled}
        onToggleBots={onToggleBots}
        onReset={onReset}
      />
      {error && (
        <p role="alert" className="clash-error">
          {error}{" "}
          <button type="button" onClick={() => setError(null)}>
            Dismiss
          </button>
        </p>
      )}
    </GameProvider>
  );
}
