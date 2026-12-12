import { createStore } from "@tanstack/store";
import { immutableCopy } from "../../shared/immutable.js";
import type { ReadonlyRuntimeData } from "../../shared/runtime-json.js";
import { TableFrameSchema } from "../../shared/runtime-schema.js";
import type { TableFrame } from "../../shared/runtime-types.js";
import type { TableViewOf } from "../model.js";

/** The view is authored by the same game that produced the frame. */
export type TableSnapshot<Game> = ReadonlyRuntimeData<{
  basis: TableFrame["basis"];
  view: TableViewOf<Game>;
}>;

/** A host supplies full public frames. A display can connect at any version. */
export function tableSource<Game>(sessionId: string) {
  const frames = createStore<TableSnapshot<Game> | null>(null);
  return {
    store: {
      get: () => frames.get(),
      subscribe: (listener: () => void) => frames.subscribe(listener),
    },
    receive(input: unknown) {
      const frame = TableFrameSchema.parse(input);
      if (frame.basis.sessionId !== sessionId)
        throw new Error("Table frame belongs to a different session.");
      const previous = frames.get();
      if (previous && frame.basis.version <= previous.basis.version) return;
      // The protocol admits JSON. The game paired with this display owns its view fields.
      const next = immutableCopy(frame) as TableSnapshot<Game>;
      frames.setState(() => next);
    },
  };
}
