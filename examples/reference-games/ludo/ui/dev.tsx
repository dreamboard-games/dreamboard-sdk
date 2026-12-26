import { createRoot } from "react-dom/client";
import { ScenarioControls } from "@dreamboard-games/table";
import { createDevelopmentSource, SCENARIOS } from "./development-source";
import { Inspector, useGame } from "./game";
import { GameShell } from "./shell";
import "./style.css";

const params = new URLSearchParams(location.search);
const showDevtools = params.get("devtools") === "1";
const source = await createDevelopmentSource(params);

function DevelopmentControls() {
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

createRoot(document.getElementById("root")!).render(
  <GameShell source={source} onSeatChange={(id) => source.switchSeat(id)}>
    <DevelopmentControls />
  </GameShell>,
);
