import { useGame, type GameView, BoardTargets } from "./game";
import {
  Resources,
  OpponentStrip,
  TableSheet,
  Standings,
} from "@dreamboard-games/table";
import { StormtrailInteractionRoutes } from "./interaction-routes";
import "./style.css";

const PLAYER_STYLE: Record<
  string,
  { label: string; color: string; pale: string }
> = {
  "player-1": {
    label: "Northwind",
    color: "#dc2626",
    pale: "#fee2e2",
  },
  "player-2": {
    label: "Riverstone",
    color: "#2563eb",
    pale: "#dbeafe",
  },
  "player-3": {
    label: "Sunmeadow",
    color: "#ca8a04",
    pale: "#fef9c3",
  },
};

const TERRAIN_STYLE = {
  pineForest: { label: "Pine Forest", icon: "🌲", fill: "#bbd4b4" },
  clayFlats: { label: "Clay Flats", icon: "🧱", fill: "#e6b59a" },
  grainFields: { label: "Grain Fields", icon: "🌾", fill: "#eadb8d" },
  barrens: { label: "Barrens", icon: "⛰️", fill: "#c9c3b7" },
} as const;

export function StormtrailBoard({ view }: { view: GameView }) {
  const trails = new Map(Object.entries(view.trailsByEdgeId));
  const camps = new Map(Object.entries(view.campsByIntersectionId));
  return (
    <div className="stormtrail-map" data-stormtrail-board="frontier">
      <BoardTargets
        boardId="frontier"
        hexSize={74}
        className="h-full max-w-none"
        label="Stormtrail frontier"
        renderSpace={(space) => {
          const terrain = TERRAIN_STYLE[space.data.typeId];
          return (
            <g
              data-stormtrail-hex={space.id}
              data-hex-q={space.data.q}
              data-hex-r={space.data.r}
            >
              <polygon
                points={space
                  .points()
                  .map((point) => `${point.x},${point.y}`)
                  .join(" ")}
                fill={terrain.fill}
                stroke={
                  space.getIsSelected()
                    ? "#f59e0b"
                    : space.getIsSelectable()
                      ? "#78350f"
                      : "#44403c"
                }
                strokeWidth={space.getIsSelectable() ? 5 : 2.5}
                strokeLinejoin="round"
              />
              <g transform={space.transform}>
                <text y={-19} textAnchor="middle" fontSize={25}>
                  {terrain.icon}
                </text>
                <text
                  y={15}
                  textAnchor="middle"
                  fontSize={space.data.fields.number === null ? 10 : 20}
                  fontWeight={800}
                  fill="#292524"
                >
                  {space.data.fields.number ?? "BARRENS"}
                </text>
                <text y={34} textAnchor="middle" fontSize={8} fill="#57534e">
                  {terrain.label.toUpperCase()}
                </text>
                {view.banditsHexId === space.id ? (
                  <text
                    y={-42}
                    textAnchor="middle"
                    fontSize={22}
                    aria-label="Bandits"
                  >
                    🥷
                  </text>
                ) : null}
              </g>
            </g>
          );
        }}
        renderEdge={(edge) => {
          const owner = trails.get(edge.id);
          return (
            <line
              x1={edge.line[0].x}
              y1={edge.line[0].y}
              x2={edge.line[1].x}
              y2={edge.line[1].y}
              stroke={
                owner
                  ? PLAYER_STYLE[owner].color
                  : edge.getIsSelected()
                    ? "#f59e0b"
                    : edge.getIsSelectable()
                      ? "#0f766e"
                      : "#78716c"
              }
              strokeWidth={owner || edge.getIsSelectable() ? 10 : 2}
              strokeLinecap="round"
              opacity={owner || edge.getIsSelectable() ? 1 : 0.35}
              data-trail-owner={owner}
            />
          );
        }}
        renderVertex={(vertex) => {
          const owner = camps.get(vertex.id);
          return owner ? (
            <g key={owner} data-camp-owner={owner}>
              <circle
                cx={vertex.center.x}
                cy={vertex.center.y}
                r={13}
                fill={PLAYER_STYLE[owner].pale}
                stroke={PLAYER_STYLE[owner].color}
                strokeWidth={4}
              />
              <text
                x={vertex.center.x}
                y={vertex.center.y + 5}
                textAnchor="middle"
                fontSize={15}
              >
                ⛺
              </text>
            </g>
          ) : (
            <circle
              cx={vertex.center.x}
              cy={vertex.center.y}
              r={vertex.getIsSelectable() ? 14 : 3}
              fill={
                vertex.getIsSelected()
                  ? "#f59e0b"
                  : vertex.getIsSelectable()
                    ? "#fef3c7"
                    : "#78716c"
              }
              stroke={vertex.getIsSelectable() ? "#92400e" : "none"}
              strokeWidth={4}
            />
          );
        }}
      />
    </div>
  );
}

function Supplies({ view }: { view: GameView }) {
  const supply = [
    ["timber", "🌲", "Timber"],
    ["brick", "🧱", "Brick"],
    ["provisions", "🌾", "Provisions"],
  ] as const;
  return (
    <Resources
      aria-label="Your private supplies"
      resources={supply.map(([id, icon, label]) => ({
        id,
        icon,
        label,
        count: view.mySupplies[id],
      }))}
    />
  );
}

function Roster({ view }: { view: GameView }) {
  const players = useGame((game) => game.players.getAll());
  return (
    <OpponentStrip
      seats={players.map((player) => ({
        id: player.id,
        label: PLAYER_STYLE[player.id].label,
        detail: (
          <>
            <span className="sr-only">
              {4 - view.remainingCampsByPlayerId[player.id]} of four camps,{" "}
              {view.supplyCountByPlayerId[player.id]} goods
            </span>
            <b aria-hidden="true">
              {4 - view.remainingCampsByPlayerId[player.id]}/4 ⛺ ·{" "}
              {view.supplyCountByPlayerId[player.id]} goods
            </b>
          </>
        ),
        color: PLAYER_STYLE[player.id].color,
        active: player.id === view.activePlayerId,
      }))}
    />
  );
}

function PhaseSummary({ view }: { view: GameView }) {
  if (view.outcome)
    return view.outcome.reason.message ?? "The expedition is complete.";
  if (view.currentPhase === "discardBarrier") {
    return view.myDiscardRequired > 0
      ? `Return exactly ${view.myDiscardRequired} supplies.`
      : "Overloaded crews are returning supplies.";
  }
  if (view.currentPhase === "pendingTrade")
    return "A bilateral offer awaits one crew's response.";
  if (view.currentPhase === "moveBandits")
    return "The active crew must relocate the Bandits.";
  if (view.currentPhase === "roll")
    return "Roll both dice to begin production.";
  if (view.currentPhase === "main") return "Build, trade, or end the turn.";
  return "Place one camp-and-trail pair in seat order.";
}

function StormtrailGame() {
  const game = useGame();
  const view = game.view;
  if (!view) return <main role="status">Connecting to Stormtrail…</main>;
  const latestHistory = view.history.slice(-8).reverse();
  return (
    <main
      className="stormtrail-stage"
      data-reference-game="hex-network-trading"
    >
      <header className="stormtrail-hud">
        <h1>Stormtrail</h1>
        <span>
          Turn {view.turnNumber}
          {view.lastRoll && ` · ⚄ ${view.lastRoll.total}`}
        </span>
        <TableSheet
          title="Trail log"
          trigger={<button type="button">Trail log</button>}
        >
          <ol className="stormtrail-log" tabIndex={0} aria-label="Trail log">
            {latestHistory.length ? (
              latestHistory.map((entry, index) => (
                <li key={index}>
                  <strong>Turn {entry.turn}</strong> · {entry.summary}
                </li>
              ))
            ) : (
              <li>Setup is beginning.</li>
            )}
          </ol>
        </TableSheet>
      </header>
      <Roster view={view} />
      <div className="stormtrail-play-area">
        <div className="stormtrail-chart">
          <StormtrailBoard view={view} />
        </div>
        <section
          className="stormtrail-console"
          aria-label="Expedition commands"
        >
          <h2 data-reference-phase={view.currentPhase}>
            {PhaseSummary({ view })}
          </h2>
          <Supplies view={view} />
          <div
            className="stormtrail-command-body"
            tabIndex={0}
            role="region"
            aria-label={view.outcome ? "Final standings" : "Action controls"}
          >
            {view.outcome ? (
              <Standings
                caption="Expedition outcome"
                scoreLabel="Result"
                standings={view.outcome.standings.map((row) => ({
                  id: row.playerId,
                  rank: row.rank,
                  name: PLAYER_STYLE[row.playerId].label,
                  score: row.rank === 1 ? "Winner" : "Complete",
                }))}
              />
            ) : (
              <>
                {view.currentTrade && (
                  <section>
                    <h2>Pending offer</h2>
                    <p>
                      {PLAYER_STYLE[view.currentTrade.offerorPlayerId].label}{" "}
                      offers{" "}
                      {Object.entries(view.currentTrade.give)
                        .filter(([, count]) => count)
                        .map(([kind, count]) => `${count} ${kind}`)
                        .join(", ")}{" "}
                      for{" "}
                      {Object.entries(view.currentTrade.want)
                        .filter(([, count]) => count)
                        .map(([kind, count]) => `${count} ${kind}`)
                        .join(", ")}{" "}
                      from{" "}
                      {PLAYER_STYLE[view.currentTrade.targetPlayerId].label}.
                    </p>
                  </section>
                )}
                <StormtrailInteractionRoutes
                  key={`${view.currentPhase}:${view.playerId}`}
                />
              </>
            )}
          </div>
        </section>
      </div>
    </main>
  );
}

export function App() {
  return <StormtrailGame />;
}

export default App;
