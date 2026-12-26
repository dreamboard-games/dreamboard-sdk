import "./style.css";
import { useCallback, useEffect, useRef, useState } from "react";
import { createRoot } from "react-dom/client";
import type { LocalSource } from "@dreamboard-games/sdk/testing";
import type game from "../app/game";
import { App } from "./app";
import {
  createDevelopmentSource,
  runBotStepForActiveSeat,
} from "./development-source";

const initialParams = new URLSearchParams(location.search);
const hasScenario = Boolean(initialParams.get("scenario"));
const initialBotsEnabled = !hasScenario && initialParams.get("bots") !== "0";
const initialSeedParam = initialParams.get("seed");
const parsedInitialSeed = initialSeedParam
  ? Number.parseInt(initialSeedParam, 10)
  : 1;
const startingSeed = Number.isSafeInteger(parsedInitialSeed)
  ? parsedInitialSeed
  : 1;

const initialSource = await createDevelopmentSource(initialParams);

function DevShell() {
  const [matchKey, setMatchKey] = useState(0);
  const [source, setSource] = useState<LocalSource<typeof game>>(initialSource);
  const [botsEnabled, setBotsEnabled] = useState(initialBotsEnabled);
  const nextSeedRef = useRef(startingSeed + 1);
  const resettingRef = useRef(false);

  useEffect(() => {
    return () => {
      source.dispose();
    };
  }, [source]);

  const handleBotStep = useCallback(
    (version: number) => runBotStepForActiveSeat(source, version),
    [source],
  );

  const handleToggleBots = useCallback(() => {
    setBotsEnabled((enabled) => !enabled);
  }, []);

  const handleReset = useCallback(() => {
    if (resettingRef.current) return;
    resettingRef.current = true;
    const seed = nextSeedRef.current;
    nextSeedRef.current += 1;
    void createDevelopmentSource(initialParams, { seed })
      .then((freshSource) => {
        setSource(freshSource);
        setMatchKey((key) => key + 1);
      })
      .finally(() => {
        resettingRef.current = false;
      });
  }, []);

  return (
    <App
      key={matchKey}
      source={source}
      onSeatChange={botsEnabled ? undefined : (id) => source.switchSeat(id)}
      botsEnabled={hasScenario ? undefined : botsEnabled}
      onBotStep={botsEnabled ? handleBotStep : undefined}
      onToggleBots={hasScenario ? undefined : handleToggleBots}
      onReset={hasScenario ? undefined : handleReset}
    />
  );
}

createRoot(document.getElementById("root")!).render(<DevShell />);
