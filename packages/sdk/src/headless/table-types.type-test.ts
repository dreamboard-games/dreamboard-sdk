import {
  isCardTargetInput,
  isMultiCardTargetInput,
  isPositionDropTarget,
} from "./table-types.js";
import type { ActionProps } from "./model.js";
import type { DropTarget } from "./targets.js";

declare const input: {
  readonly domainType: "cardTarget" | "choice";
  readonly selectionMode: "single" | "many";
  getEligibleTargets(): readonly ("queen" | "ace")[];
  getSelectHandler(id: "queen" | "ace"): () => void;
  getTargetProps(id: "queen" | "ace"): ActionProps;
  getIsReady(): boolean;
  setValue(value: ("queen" | "ace")[]): void;
};
if (isCardTargetInput(input)) {
  input.getSelectHandler("queen");
  // @ts-expect-error A checked card input still has this game's literal ids.
  input.getTargetProps("bishop");
}
if (isMultiCardTargetInput(input)) {
  input.setValue(["ace"]);
  // @ts-expect-error Multi-select retains its own card ids.
  input.setValue(["bishop"]);
}
// @ts-expect-error Only SDK inputs expose the methods guaranteed by the guard.
isCardTargetInput({ domainType: "cardTarget", selectionMode: "single" });
// @ts-expect-error A matching tag alone cannot manufacture setValue.
isMultiCardTargetInput({ domainType: "cardTarget", selectionMode: "many" });
declare const target: DropTarget<unknown> | null;
if (isPositionDropTarget(target)) {
  target.value.index satisfies number;
}
// @ts-expect-error A position tag alone cannot manufacture a location.
isPositionDropTarget({ kind: "position" });
