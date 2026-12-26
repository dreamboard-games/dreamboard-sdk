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

const BOT_THINK_DELAY_MS = 450;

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

  useEffect(() => {
    if (!botsEnabled) return;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let cancelled = false;

    const scheduleBotIfNeeded = () => {
      if (cancelled) return;
      if (timer !== undefined) {
        clearTimeout(timer);
        timer = undefined;
      }

      const snapshot = source.store.get().snapshot;
      if (!snapshot) return;
      if (snapshot.frame.flow.currentPhase === "gameOver") return;

      const activeSeat = snapshot.frame.flow.activePlayers[0];
      if (!activeSeat || activeSeat === snapshot.me) return;

      const expectedVersion = snapshot.version;
      timer = setTimeout(() => {
        timer = undefined;
        if (cancelled) return;
        void runBotStepForActiveSeat(source, expectedVersion).catch((error) => {
          if (!cancelled) console.error("Bot step failed:", error);
        });
      }, BOT_THINK_DELAY_MS);
    };

    scheduleBotIfNeeded();
    const subscription = source.store.subscribe(() => {
      scheduleBotIfNeeded();
    });

    return () => {
      cancelled = true;
      if (timer !== undefined) clearTimeout(timer);
      subscription.unsubscribe();
    };
  }, [source, botsEnabled]);

  const handleToggleBots = useCallback(() => {
    setBotsEnabled((previous) => {
      const next = !previous;
      if (next) {
        const snapshot = source.store.get().snapshot;
        if (snapshot && snapshot.me !== "player-1") {
          source.switchSeat("player-1");
        }
      }
      return next;
    });
  }, [source]);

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
      onToggleBots={hasScenario ? undefined : handleToggleBots}
      onReset={hasScenario ? undefined : handleReset}
    />
  );
}

createRoot(document.getElementById("root")!).render(<DevShell />);
