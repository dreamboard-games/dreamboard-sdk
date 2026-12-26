import { useCallback, useEffect, useRef, useState } from "react";
import { createRoot } from "react-dom/client";
import { ScenarioControls } from "@dreamboard-games/table";
import {
  createDevelopmentSource,
  createFreshLiveSource,
  runBotStepForActiveSeat,
  SCENARIOS,
  type LudoDevelopmentSource,
} from "./development-source";
import { Inspector, useGame } from "./game";
import { GameShell } from "./shell";
import "./style.css";

const params = new URLSearchParams(location.search);
const showDevtools = params.get("devtools") === "1";
const hasScenario = Boolean(params.get("scenario"));
const initialBotsEnabled = !hasScenario && params.get("bots") !== "0";
const initialSource = await createDevelopmentSource(params);

function DevelopmentControls({
  source,
}: {
  readonly source: LudoDevelopmentSource;
}) {
  const snapshot = useGame((state) => state.snapshot);
  if (!showDevtools || !snapshot) return null;
  return (
    <aside aria-label="Local development" className="ludo-devtools">
      <ScenarioControls
        scenarios={Object.keys(SCENARIOS)}
        players={snapshot.players}
        me={snapshot.me}
        onSeatChange={(id) => source.switchSeat(id)}
        onCheckpoint={() => source.checkpoint()}
        onRestore={(checkpoint) => source.restore(checkpoint)}
      />
      <Inspector />
    </aside>
  );
}

function DevApp() {
  const [source, setSource] = useState<LudoDevelopmentSource>(initialSource);
  const [botsEnabled, setBotsEnabled] = useState<boolean>(initialBotsEnabled);
  const sourceRef = useRef(source);
  sourceRef.current = source;

  useEffect(() => {
    return () => {
      if (source !== initialSource) {
        source.dispose();
      }
    };
  }, [source]);

  const handleSeatChange = useCallback((id: string) => {
    sourceRef.current.switchSeat(id);
  }, []);

  const handleBotStep = useCallback(async (expectedVersion?: number) => {
    return runBotStepForActiveSeat(sourceRef.current, expectedVersion);
  }, []);

  const handleToggleBots = useCallback(() => {
    setBotsEnabled((current) => !current);
  }, []);

  const handleNewGame = useCallback(() => {
    const previous = sourceRef.current;
    const currentSeat = previous.inspect().me;
    void createFreshLiveSource(currentSeat).then((fresh) => {
      setSource(fresh);
      previous.dispose();
    });
  }, []);

  return (
    <GameShell
      source={source}
      onSeatChange={handleSeatChange}
      botsEnabled={hasScenario ? false : botsEnabled}
      onToggleBots={hasScenario ? undefined : handleToggleBots}
      onBotStep={hasScenario ? undefined : handleBotStep}
      onNewGame={hasScenario ? undefined : handleNewGame}
    >
      <DevelopmentControls source={source} />
    </GameShell>
  );
}

createRoot(document.getElementById("root")!).render(<DevApp />);
