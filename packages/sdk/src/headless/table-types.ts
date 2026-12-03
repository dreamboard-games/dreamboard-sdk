import type { ActionProps, Card, GameSnapshot, InputBase } from "./model.js";
import type { DropTarget, RuntimePositionDropTarget } from "./targets.js";
import type { ReducerGameContractLike } from "../reducer/model/definition.js";

/** The structural part of an assembled definition shared by all authored games. */
export interface AnyGameDefinition {
  readonly contract: ReducerGameContractLike;
  readonly phases: object;
  readonly view: object;
}
export type AnyGameSnapshot = Pick<
  GameSnapshot<unknown>,
  "connection" | "snapshot" | "version"
>;
export type AnyCard = Pick<
  Card<unknown, Record<never, never>>,
  "id" | "index" | "zone" | "hostId" | "hidden" | "view"
>;

type InputDescriptor = Pick<
  InputBase<unknown, string, string>,
  "domainType" | "selectionMode" | "getIsReady"
> & {
  getEligibleTargets(): readonly unknown[];
  getSelectHandler(value: never): () => void;
  getTargetProps(value: never): ActionProps;
  setValue(value: never): void;
};
type CardIdOfInput<I extends InputDescriptor> = Extract<
  ReturnType<I["getEligibleTargets"]>[number],
  string
>;

/** A card-target input retains the ids its owning game admits. */
export interface CardTargetInput<CardId extends string = string> {
  readonly domainType: "cardTarget";
  readonly selectionMode: "single" | "many";
  getIsReady(): boolean;
  getSelectHandler(cardId: CardId): () => void;
  getTargetProps(cardId: CardId): ActionProps;
}
export function isCardTargetInput<I extends InputDescriptor>(
  input: I,
): input is I & CardTargetInput<CardIdOfInput<I>> {
  return input.domainType === "cardTarget";
}
export function isMultiCardTargetInput<I extends InputDescriptor>(
  input: I,
): input is I &
  CardTargetInput<CardIdOfInput<I>> & {
    readonly selectionMode: "many";
    setValue(value: CardIdOfInput<I>[]): void;
  } {
  return isCardTargetInput(input) && input.selectionMode === "many";
}
export function isPositionDropTarget<T extends DropTarget<unknown>>(
  target: T | null | undefined,
): target is T & RuntimePositionDropTarget {
  return target?.kind === "position";
}
