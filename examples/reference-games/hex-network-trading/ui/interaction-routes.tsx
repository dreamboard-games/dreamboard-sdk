import { useState, type ComponentProps } from "react";
import { useGame, InteractionForm } from "./game";

export function Form(props: ComponentProps<typeof InteractionForm>) {
  const board = useGame((game) => game.boards.find("frontier"));
  return (
    <InteractionForm
      {...props}
      className="stormtrail-form"
      renderSelected={(input, value) => {
        if (input !== "hexId" || typeof value !== "string") return undefined;
        const space = board?.spaces.getAll().find((cell) => cell.id === value);
        const tile = board?.data.tiles.find(
          (tile) => tile.ref === space?.data.tileRef,
        );
        if (tile?.disclosure !== "visible") return "District selected";
        const words = tile.name
          .replace(/([a-z0-9])([A-Z])/g, "$1 $2")
          .toLowerCase();
        return words.charAt(0).toUpperCase() + words.slice(1);
      }}
      renderInput={(input) => {
        const domain = input.getDomain();
        if (domain.type !== "boardTarget") return undefined;
        return (
          <p key={input.key}>
            Choose a highlighted {String(domain.targetKind)} on the frontier.
            {input.getValue() !== undefined && <span> Selected.</span>}
          </p>
        );
      }}
    />
  );
}

export function StormtrailInteractionRoutes() {
  const game = useGame();
  const routes = game.interactions.list();
  const [choice, setChoice] = useState<string>();
  const active = routes.find((route) => route.key === choice) ?? routes[0];
  return (
    <div data-stormtrail-actions="">
      {game.connection !== "ready" && (
        <p role="status">
          Connection: {game.connection}. Actions resume after reconnection.
        </p>
      )}
      {!active ? (
        <p>Waiting for the other crews.</p>
      ) : (
        <>
          {routes.length > 1 && (
            <nav aria-label="Available actions" className="stormtrail-commands">
              {routes.map((route) => (
                <button
                  type="button"
                  key={route.key}
                  aria-pressed={route.key === active.key}
                  onClick={() => setChoice(route.key)}
                >
                  {route.label}
                </button>
              ))}
            </nav>
          )}
          {active.key === "setupCamp.placeStartingCamp" ||
          active.key === "setupTrail.placeStartingTrail" ? (
            <p className="stormtrail-map-prompt">
              {active.key === "setupCamp.placeStartingCamp"
                ? "Tap a highlighted intersection to establish your camp."
                : "Tap an adjoining route to lay your first trail."}
            </p>
          ) : (
            <Form interaction={active.key} />
          )}
        </>
      )}
    </div>
  );
}
