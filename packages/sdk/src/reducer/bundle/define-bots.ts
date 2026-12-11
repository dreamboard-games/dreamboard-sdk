import type { InteractionKey } from "../../headless/model";
import type { BoardSpaceTarget } from "../../shared/board-target";
import type { SeatTileRef } from "../../shared/domain/seat-reference";
import type {
  InteractionDescriptor,
  InteractionInputDescriptor,
} from "../../shared/protocol/frame";
import type { RuntimeJson } from "../../shared/runtime-json";
import type { BotStrategyMetadata } from "../../shared/runtime-types";
import { enumerateCombinations } from "../inputs/combinations";
import {
  validatedReducerDefinition,
  type ClientParamsOfInteractionOfDefinition,
  type InputCollectorOfDefinition,
  type InteractionIdOfDefinitionPhase,
  type InteractionSpecByNameOfDefinitionPhase,
  type PhaseNamesOfDefinition,
  type ViewOfDefinition,
} from "../model/definition";
import type { CardIdOfManifest, ManifestOf } from "../model/extract";
import type {
  BoundedNumberDomainDescriptor,
  ChoiceDomainDescriptor,
  ChoiceListDomainDescriptor,
  ClientCollectorValueOf,
  CollectorValueOf,
} from "../model/spec/inputs";
import type { BotDecision, BotStrategy } from "./bot-strategies";

export const registeredStrategies: unique symbol = Symbol(
  "registeredStrategies",
);

/** A strategy collection registered against one assembled game definition. */
export type DefinedBots<Game> = {
  readonly [registeredStrategies]: readonly BotStrategy<Game>[];
};

type VisibleCard = { readonly id: string };
type VisibleBoardElement = { readonly id: string };
type VisibleBoardSpace =
  | { readonly id: string }
  | { readonly boardId: string; readonly spaceId: string };
type VisibleTile = { readonly ref: SeatTileRef };

type SeatView<Game> = NonNullable<ViewOfDefinition<Game>>;
type Resolver<View, Item> = (view: View) => readonly Item[];
type Scorer<Args> = (args: Args) => number;

type ResolverSlot = "card" | "tile" | "vertex" | "edge" | "space";
type OptionalTargetSlot = Exclude<ResolverSlot, "card">;

type RuntimeResolvers<View> = {
  readonly card?: Resolver<View, VisibleCard>;
  readonly tile?: Resolver<View, VisibleTile>;
  readonly vertex?: Resolver<View, VisibleBoardElement>;
  readonly edge?: Resolver<View, VisibleBoardElement>;
  readonly space?: Resolver<View, VisibleBoardSpace>;
};

declare const unresolved: unique symbol;
type Unresolved = { readonly [unresolved]: true };
type IsResolved<Item> = [Unresolved] extends [Item] ? false : true;
type ResolvedOrNever<Item> = [Unresolved] extends [Item] ? never : Item;

type HasOptional<Tile, Vertex, Edge, Space, HasCard extends boolean> = {
  readonly card: HasCard;
  readonly tile: IsResolved<Tile>;
  readonly vertex: IsResolved<Vertex>;
  readonly edge: IsResolved<Edge>;
  readonly space: IsResolved<Space>;
};

type CardInputAlias<
  Key,
  Suffix extends "Id" | "Ids",
> = Key extends `${infer Name}${Suffix}`
  ? Name extends ""
    ? never
    : Suffix extends "Ids"
      ? `${Name}s`
      : Exclude<Name, "view">
  : never;

type ResolvedTargetAlias<
  Key extends string,
  Multiple extends boolean,
> = Multiple extends true
  ? Key extends `${infer Name}Ids`
    ? Name extends ""
      ? Exclude<Key, "view">
      : `${Name}s`
    : Exclude<Key, "view">
  : Key extends `${infer Name}Id`
    ? Name extends ""
      ? Exclude<Key, "view">
      : Exclude<Name, "view">
    : Exclude<Key, "view">;

type SingleKey<Keys, Key = Keys> = Key extends string
  ? [Keys] extends [Key]
    ? Key
    : never
  : never;

type DistinctManySelection<Collector> = Collector extends {
  readonly selection: {
    readonly mode: "many";
    readonly min: infer Min extends number;
    readonly max: infer Max extends number;
    readonly distinct: true;
  };
}
  ? number extends Min
    ? { readonly fixed: false }
    : [Min, Max] extends [Max, Min]
      ? { readonly fixed: true }
      : { readonly fixed: false }
  : Collector extends {
        readonly selection: {
          readonly mode: "many";
          readonly distinct: true;
        };
      }
    ? { readonly fixed: false }
    : never;

type CardBinding<Key, Collector> = Collector extends { readonly kind: "card" }
  ? CollectorValueOf<Collector> extends readonly unknown[]
    ? [DistinctManySelection<Collector>] extends [never]
      ? never
      : DistinctManySelection<Collector> extends {
            readonly fixed: infer Fixed extends boolean;
          }
        ? [CardInputAlias<Key, "Ids">] extends [never]
          ? never
          : {
              readonly mode: "card";
              readonly alias: CardInputAlias<Key, "Ids">;
              readonly multiple: true;
              readonly fixed: Fixed;
            }
        : never
    : [CardInputAlias<Key, "Id">] extends [never]
      ? never
      : {
          readonly mode: "card";
          readonly alias: CardInputAlias<Key, "Id">;
          readonly multiple: false;
          readonly fixed: false;
        }
  : never;

type DomainReturnOf<Collector> = Collector extends {
  readonly domain: (...args: never[]) => infer Domain;
}
  ? Domain
  : never;

type FormBinding<Key extends string, Collector> = Collector extends {
  readonly kind: "form";
}
  ? [Exclude<Key, "view">] extends [never]
    ? never
    : DomainReturnOf<Collector> extends ChoiceDomainDescriptor
      ? {
          readonly mode: "form-choice";
          readonly alias: Key;
          readonly value: ClientCollectorValueOf<Collector>;
        }
      : DomainReturnOf<Collector> extends ChoiceListDomainDescriptor
        ? ClientCollectorValueOf<Collector> extends readonly (infer Item)[]
          ? {
              readonly mode: "form-choice-list";
              readonly alias: Key;
              readonly item: Item;
            }
          : never
        : DomainReturnOf<Collector> extends BoundedNumberDomainDescriptor
          ? {
              readonly mode: "form-number";
              readonly alias: Key;
            }
          : never
  : never;

type TargetSlotOf<Collector> = Collector extends { readonly kind: "tile" }
  ? "tile"
  : Collector extends { readonly kind: "board-vertex" }
    ? "vertex"
    : Collector extends { readonly kind: "board-edge" }
      ? "edge"
      : Collector extends { readonly kind: "board-space" }
        ? "space"
        : never;

type ElementOf<Value> = Value extends readonly (infer Item)[] ? Item : Value;

type TargetBinding<Key extends string, Collector> =
  TargetSlotOf<Collector> extends infer Slot extends OptionalTargetSlot
    ? [Slot] extends [never]
      ? never
      : [Exclude<Key, "view">] extends [never]
        ? never
        : CollectorValueOf<Collector> extends readonly unknown[]
          ? [DistinctManySelection<Collector>] extends [never]
            ? never
            : DistinctManySelection<Collector> extends {
                  readonly fixed: infer Fixed extends boolean;
                }
              ? {
                  readonly mode: "target";
                  readonly slot: Slot;
                  readonly key: Key;
                  readonly resolvedAlias: ResolvedTargetAlias<Key, true>;
                  readonly rawItem: ElementOf<
                    ClientCollectorValueOf<Collector>
                  >;
                  readonly multiple: true;
                  readonly fixed: Fixed;
                }
              : never
          : {
              readonly mode: "target";
              readonly slot: Slot;
              readonly key: Key;
              readonly resolvedAlias: ResolvedTargetAlias<Key, false>;
              readonly rawItem: ClientCollectorValueOf<Collector>;
              readonly multiple: false;
              readonly fixed: false;
            }
    : never;

type CollectorBinding<Key, Collector> = Key extends string
  ? | CardBinding<Key, Collector>
    | FormBinding<Key, Collector>
    | TargetBinding<Key, Collector>
  : never;

type Binding<
  Game,
  Phase extends PhaseNamesOfDefinition<Game>,
  Id extends InteractionIdOfDefinitionPhase<Game, Phase>,
  Keys = keyof ClientParamsOfInteractionOfDefinition<Game, Phase, Id>,
> =
  InteractionSpecByNameOfDefinitionPhase<Game, Phase, Id> extends {
    readonly steps: unknown;
  }
    ? never
    : [Keys] extends [never]
      ? { readonly mode: "empty" }
      : CollectorBinding<
          SingleKey<Keys>,
          InputCollectorOfDefinition<Game, Phase, Id, SingleKey<Keys>>
        >;

type Bindings<Game> = {
  [
    Key in InteractionKey<Game>
  ]: Key extends `${infer Phase extends PhaseNamesOfDefinition<Game>}.${infer Id}`
    ? Id extends InteractionIdOfDefinitionPhase<Game, Phase>
      ? Binding<Game, Phase, Id>
      : never
    : never;
};

type OptionalSlotMap<Tile, Vertex, Edge, Space> = {
  readonly tile: Tile;
  readonly vertex: Vertex;
  readonly edge: Edge;
  readonly space: Space;
};

type SelectionBounds<Fixed extends boolean> = Fixed extends true
  ? { readonly count: number; readonly min: number; readonly max: number }
  : { readonly min: number; readonly max: number };

type CandidateContextFor<
  Entry,
  Card,
  Tile,
  Vertex,
  Edge,
  Space,
  Has extends HasMap,
  View,
> = Entry extends {
  readonly mode: "card";
  readonly alias: infer Alias extends string;
  readonly multiple: true;
  readonly fixed: infer Fixed extends boolean;
}
  ? {
      view: View;
      eligible: Readonly<Record<Alias, readonly Card[]>>;
      selection: Readonly<Record<Alias, SelectionBounds<Fixed>>>;
    }
  : Entry extends {
        readonly mode: "form-choice-list";
        readonly alias: infer Alias extends string;
        readonly item: infer Item;
      }
    ? {
        view: View;
        eligible: Readonly<Record<Alias, readonly Item[]>>;
        selection: Readonly<Record<Alias, SelectionBounds<false>>>;
      }
    : Entry extends {
          readonly mode: "form-number";
          readonly alias: infer Alias extends string;
        }
      ? {
          view: View;
          range: Readonly<
            Record<
              Alias,
              {
                readonly min: number;
                readonly max: number;
                readonly step: number;
              }
            >
          >;
        }
      : Entry extends {
            readonly mode: "target";
            readonly slot: infer Slot extends OptionalTargetSlot;
            readonly key: infer Key extends string;
            readonly resolvedAlias: infer ResolvedAlias extends string;
            readonly rawItem: infer RawItem;
            readonly multiple: true;
            readonly fixed: infer Fixed extends boolean;
          }
        ? Has[Slot] extends true
          ? {
              view: View;
              eligible: Readonly<
                Record<
                  ResolvedAlias,
                  readonly OptionalSlotMap<Tile, Vertex, Edge, Space>[Slot][]
                >
              >;
              selection: Readonly<
                Record<ResolvedAlias, SelectionBounds<Fixed>>
              >;
            }
          : {
              view: View;
              eligible: Readonly<Record<Key, readonly RawItem[]>>;
              selection: Readonly<Record<Key, SelectionBounds<Fixed>>>;
            }
        : never;

type SupportsCandidates<Entry> = Entry extends
  | { readonly mode: "card"; readonly multiple: true }
  | { readonly mode: "form-choice-list" }
  | { readonly mode: "form-number" }
  | { readonly mode: "target"; readonly multiple: true }
  ? unknown
  : never;

type CandidateHandlerFor<
  Entry,
  Card,
  Tile,
  Vertex,
  Edge,
  Space,
  Has extends HasMap,
  View,
> = {
  candidates: ((
    context: CandidateContextFor<
      Entry,
      Card,
      Tile,
      Vertex,
      Edge,
      Space,
      Has,
      View
    >,
  ) => Iterable<ResolvedArgs<Entry, Card, Tile, Vertex, Edge, Space, Has>>) &
    SupportsCandidates<Entry>;
  score: Scorer<
    { view: View } & ResolvedArgs<Entry, Card, Tile, Vertex, Edge, Space, Has>
  >;
};

type HasMap = Record<ResolverSlot, boolean>;

type RequiredSkips<Game, HasCard extends boolean> = {
  [Key in keyof Bindings<Game>]: [Bindings<Game>[Key]] extends [never]
    ? Key
    : Bindings<Game>[Key] extends { readonly mode: "card" }
      ? HasCard extends true
        ? never
        : Key
      : never;
}[keyof Bindings<Game>];

type ResolvedArgs<
  Entry,
  Card,
  Tile,
  Vertex,
  Edge,
  Space,
  Has extends HasMap,
> = Entry extends { readonly mode: "empty" }
  ? object
  : Entry extends {
        readonly mode: "card";
        readonly alias: infer Alias extends string;
        readonly multiple: infer Multiple extends boolean;
      }
    ? Record<Alias, Multiple extends true ? readonly Card[] : Card>
    : Entry extends {
          readonly mode: "form-choice";
          readonly alias: infer Alias extends string;
          readonly value: infer Value;
        }
      ? Record<Alias, Value>
      : Entry extends {
            readonly mode: "form-choice-list";
            readonly alias: infer Alias extends string;
            readonly item: infer Item;
          }
        ? Record<Alias, readonly Item[]>
        : Entry extends {
              readonly mode: "form-number";
              readonly alias: infer Alias extends string;
            }
          ? Record<Alias, number>
          : Entry extends {
                readonly mode: "target";
                readonly slot: infer Slot extends OptionalTargetSlot;
                readonly key: infer Key extends string;
                readonly resolvedAlias: infer ResolvedAlias extends string;
                readonly rawItem: infer RawItem;
                readonly multiple: infer Multiple extends boolean;
              }
            ? Has[Slot] extends true
              ? Record<
                  ResolvedAlias,
                  Multiple extends true
                    ? readonly OptionalSlotMap<
                        Tile,
                        Vertex,
                        Edge,
                        Space
                      >[Slot][]
                    : OptionalSlotMap<Tile, Vertex, Edge, Space>[Slot]
                >
              : Record<
                  Key,
                  Multiple extends true ? readonly RawItem[] : RawItem
                >
            : object;

type AuthoredStrategy<
  Game,
  Card,
  Tile,
  Vertex,
  Edge,
  Space,
  Has extends HasMap,
  HasCard extends boolean,
  Keys extends keyof Bindings<Game>,
> = BotStrategyMetadata & {
  // Infer the offered keys before applying coverage and skip constraints so
  // contextual typing can use the return types of the shared resolvers.
  score: {
    [Key in Keys]:
      | "skip"
      | CandidateHandlerFor<
          Bindings<Game>[Key],
          Card,
          Tile,
          Vertex,
          Edge,
          Space,
          Has,
          SeatView<Game>
        >
      | Scorer<
          { view: SeatView<Game> } & ResolvedArgs<
            Bindings<Game>[Key],
            Card,
            Tile,
            Vertex,
            Edge,
            Space,
            Has
          >
        >;
  } & Record<keyof Bindings<Game>, unknown> &
    Record<RequiredSkips<Game, HasCard>, "skip">;
};

const diagnosticMessages = {
  unsupported_interaction: "Unsupported interaction for bot scoring.",
  missing_handler: "Missing bot score handler.",
  invalid_binding: "Input name or resolver is incompatible with bot scoring.",
  resolver_failed:
    "Bot target resolver failed. Every eligible target must resolve exactly once.",
  scorer_failed: "Bot scorer failed.",
  invalid_score: "Bot score must be finite.",
  candidate_generator_failed: "Bot candidate generator failed.",
  invalid_candidate:
    "Bot proposal must satisfy the eligible domain and selection constraints.",
} as const;

type BotStrategyErrorCategory = keyof typeof diagnosticMessages;

/** Carries only public strategy metadata and a fixed diagnostic message. */
class BotStrategyError extends Error {
  override readonly name = "BotStrategyError";

  constructor(
    readonly category: BotStrategyErrorCategory,
    readonly interactionKey: string,
  ) {
    super(diagnosticMessages[category]);
  }
}

type ResolvedEntry = {
  readonly lookupKey: string;
  readonly raw: RuntimeJson;
  readonly item: unknown;
};

function boardSpaceKey(target: {
  readonly boardId: string;
  readonly spaceId: string;
}): string {
  return `${target.boardId}\0${target.spaceId}`;
}

function resolveItems<View, Target extends RuntimeJson, Item>(
  resolve: Resolver<View, Item>,
  view: View,
  targets: readonly Target[],
  targetKey: (target: Target) => string,
  itemKey: (item: Item) => string | undefined,
  interactionKey: string,
): readonly ResolvedEntry[] {
  const uniqueTargets = new Map<string, Target>();
  for (const target of targets) {
    const key = targetKey(target);
    if (!uniqueTargets.has(key)) uniqueTargets.set(key, target);
  }
  const byKey = new Map<string, Item>();
  try {
    for (const item of resolve(view)) {
      const key = itemKey(item);
      if (key === undefined || !uniqueTargets.has(key)) continue;
      if (byKey.has(key)) {
        throw new BotStrategyError("resolver_failed", interactionKey);
      }
      byKey.set(key, item);
    }
  } catch {
    throw new BotStrategyError("resolver_failed", interactionKey);
  }
  return Array.from(uniqueTargets.entries(), ([lookupKey, raw]) => {
    const item = byKey.get(lookupKey);
    if (item === undefined) {
      throw new BotStrategyError("resolver_failed", interactionKey);
    }
    return { lookupKey, raw, item };
  });
}

function rawEntries<Target extends RuntimeJson>(
  targets: readonly Target[],
  targetKey: (target: Target) => string,
): readonly ResolvedEntry[] {
  const seen = new Set<string>();
  const entries: ResolvedEntry[] = [];
  for (const target of targets) {
    const lookupKey = targetKey(target);
    if (seen.has(lookupKey)) continue;
    seen.add(lookupKey);
    entries.push({ lookupKey, raw: target, item: target });
  }
  return entries;
}

type Candidate = {
  readonly args: Record<string, unknown>;
  readonly params: Record<string, RuntimeJson>;
};

type Proposal = Record<string, unknown>;

type RuntimeCandidateHandler = {
  candidates(context: object): Iterable<Proposal>;
  score: Scorer<object>;
};

function* generatedProposals(
  handler: RuntimeCandidateHandler,
  context: object,
  interactionKey: string,
): Iterable<Proposal> {
  try {
    yield* handler.candidates(context);
  } catch {
    throw new BotStrategyError("candidate_generator_failed", interactionKey);
  }
}

function* proposedSelections<View>(
  handler: RuntimeCandidateHandler,
  eligible: readonly ResolvedEntry[],
  min: number,
  max: number,
  fixed: boolean,
  alias: string,
  view: View,
  itemKey: (item: unknown) => string | undefined,
  interactionKey: string,
): Iterable<readonly ResolvedEntry[]> {
  const bounds = fixed ? { count: min, min, max } : { min, max };
  const context = {
    view,
    eligible: { [alias]: eligible.map(({ item }) => item) },
    selection: { [alias]: bounds },
  };
  for (const proposal of generatedProposals(handler, context, interactionKey)) {
    let ordered: ResolvedEntry[];
    let proposedCount: number;
    try {
      const items = proposal?.[alias];
      if (!Array.isArray(items) || items.length < min || items.length > max) {
        throw new BotStrategyError("invalid_candidate", interactionKey);
      }
      proposedCount = items.length;
      const proposedKeys = new Set<string>();
      for (const item of items) {
        const key = itemKey(item);
        if (key === undefined || proposedKeys.has(key)) {
          throw new BotStrategyError("invalid_candidate", interactionKey);
        }
        proposedKeys.add(key);
      }
      ordered = eligible.filter(({ lookupKey }) => proposedKeys.has(lookupKey));
    } catch {
      throw new BotStrategyError("invalid_candidate", interactionKey);
    }
    if (ordered.length !== proposedCount) {
      throw new BotStrategyError("invalid_candidate", interactionKey);
    }
    yield ordered;
  }
}

function* enumerateRangeCombinations<Value>(
  values: readonly Value[],
  min: number,
  max: number,
): Iterable<Value[]> {
  if (!Number.isSafeInteger(min) || min < 0) {
    throw new RangeError("Combination count must be a nonnegative integer.");
  }
  if (!Number.isSafeInteger(max) || max < min) {
    throw new RangeError("Combination count must be a nonnegative integer.");
  }
  const limit = Math.min(max, values.length);
  for (let size = min; size <= limit; size += 1) {
    yield* enumerateCombinations(values, size);
  }
}

function isStepAligned(value: number, min: number, step: number): boolean {
  if (
    Number.isInteger(min) &&
    Number.isInteger(step) &&
    Number.isInteger(value)
  ) {
    return (value - min) % step === 0;
  }
  const steps = (value - min) / step;
  return Math.abs(steps - Math.round(steps)) <= 1e-9;
}

function* enumerateNumbers(min: number, max: number, step: number) {
  if (
    !Number.isFinite(min) ||
    !Number.isFinite(max) ||
    !Number.isFinite(step) ||
    step <= 0 ||
    min > max
  ) {
    return;
  }
  const integerMode = Number.isInteger(min) && Number.isInteger(step);
  for (let index = 0; ; index += 1) {
    const value = min + index * step;
    if (integerMode ? value > max : value > max + 1e-9) return;
    yield value > max ? max : value;
  }
}

function* proposedNumbers<View>(
  handler: RuntimeCandidateHandler,
  min: number,
  max: number,
  step: number,
  alias: string,
  view: View,
  interactionKey: string,
): Iterable<number> {
  const context = {
    view,
    range: { [alias]: { min, max, step } },
  };
  for (const proposal of generatedProposals(handler, context, interactionKey)) {
    let value: unknown;
    try {
      value = proposal?.[alias];
    } catch {
      throw new BotStrategyError("invalid_candidate", interactionKey);
    }
    if (
      typeof value !== "number" ||
      !Number.isFinite(value) ||
      value < min ||
      value > max ||
      !isStepAligned(value, min, step)
    ) {
      throw new BotStrategyError("invalid_candidate", interactionKey);
    }
    yield value;
  }
}

function resolvedAliasFor(
  key: string,
  multiple: boolean,
  strictSuffix: boolean,
): string | null {
  const suffix = multiple ? "Ids" : "Id";
  if (key.endsWith(suffix) && key.length > suffix.length) {
    const base = key.slice(0, -suffix.length);
    const alias = multiple ? base + "s" : base;
    return alias === "view" ? null : alias;
  }
  if (strictSuffix) return null;
  return key === "view" ? null : key;
}

function extractResolvedTargetKey(
  item: unknown,
  kind: "id" | "ref" | "space",
): string | undefined {
  if (typeof item !== "object" || item === null) return undefined;
  if (kind === "ref") {
    const ref = (item as { ref?: unknown }).ref;
    return typeof ref === "string" ? ref : undefined;
  }
  if (kind === "space") {
    const boardId = (item as { boardId?: unknown }).boardId;
    const spaceId = (item as { spaceId?: unknown }).spaceId;
    return typeof boardId === "string" && typeof spaceId === "string"
      ? boardSpaceKey({ boardId, spaceId })
      : undefined;
  }
  const id = (item as { id?: unknown }).id;
  return typeof id === "string" ? id : undefined;
}

function* emitTargetCandidates<View>(
  input: InteractionInputDescriptor,
  eligible: readonly ResolvedEntry[],
  alias: string,
  multiple: boolean,
  min: number,
  max: number,
  fixed: boolean,
  itemKey: (item: unknown) => string | undefined,
  view: View,
  handler: Scorer<object> | RuntimeCandidateHandler,
  interactionKey: string,
): Iterable<Candidate> {
  const generate = typeof handler !== "function";
  if (!multiple) {
    if (generate) {
      throw new BotStrategyError("unsupported_interaction", interactionKey);
    }
    for (const { item, raw } of eligible) {
      yield { args: { [alias]: item }, params: { [input.key]: raw } };
    }
    return;
  }
  const selections = generate
    ? proposedSelections(
        handler,
        eligible,
        min,
        max,
        fixed,
        alias,
        view,
        itemKey,
        interactionKey,
      )
    : enumerateRangeCombinations(eligible, min, max);
  for (const entries of selections) {
    yield {
      args: { [alias]: entries.map(({ item }) => item) },
      params: { [input.key]: entries.map(({ raw }) => raw) },
    };
  }
}

function* candidates<View>(
  offer: InteractionDescriptor,
  view: View,
  resolvers: RuntimeResolvers<View>,
  handler: Scorer<object> | RuntimeCandidateHandler,
): Iterable<Candidate> {
  if (offer.step || offer.inputs.length > 1) {
    throw new BotStrategyError("unsupported_interaction", offer.interactionKey);
  }
  const [input] = offer.inputs;
  const generate = typeof handler !== "function";
  if (!input) {
    if (generate) {
      throw new BotStrategyError(
        "unsupported_interaction",
        offer.interactionKey,
      );
    }
    yield { args: {}, params: {} };
    return;
  }

  const { key, kind, domain } = input;
  const selection = domain.selection;
  const multiple = selection?.mode === "many";

  if (kind === "form") {
    if (key === "view") {
      throw new BotStrategyError("invalid_binding", offer.interactionKey);
    }
    if (domain.type === "choice") {
      if (generate || multiple) {
        throw new BotStrategyError(
          "unsupported_interaction",
          offer.interactionKey,
        );
      }
      for (const option of domain.choices) {
        if (option.disabled) continue;
        yield {
          args: { [key]: option.value },
          params: { [key]: option.value },
        };
      }
      return;
    }
    if (domain.type === "choiceList") {
      const enabled = domain.choices
        .filter((option) => !option.disabled)
        .map((option) => option.value);
      const eligible = rawEntries(enabled, (value) => value);
      const min = domain.min ?? 0;
      const max = domain.max ?? eligible.length;
      yield* emitTargetCandidates(
        input,
        eligible,
        key,
        true,
        min,
        max,
        false,
        (item) => (typeof item === "string" ? item : undefined),
        view,
        handler,
        offer.interactionKey,
      );
      return;
    }
    if (domain.type === "boundedNumber") {
      if (multiple) {
        throw new BotStrategyError(
          "unsupported_interaction",
          offer.interactionKey,
        );
      }
      const step = domain.step ?? 1;
      const values = generate
        ? proposedNumbers(
            handler,
            domain.min,
            domain.max,
            step,
            key,
            view,
            offer.interactionKey,
          )
        : enumerateNumbers(domain.min, domain.max, step);
      for (const value of values) {
        yield { args: { [key]: value }, params: { [key]: value } };
      }
      return;
    }
    throw new BotStrategyError("invalid_binding", offer.interactionKey);
  }

  if (multiple && !selection.distinct) {
    throw new BotStrategyError("unsupported_interaction", offer.interactionKey);
  }

  if (kind === "card") {
    if (domain.type !== "cardTarget" || !resolvers.card) {
      throw new BotStrategyError("invalid_binding", offer.interactionKey);
    }
    const alias = resolvedAliasFor(key, multiple, true);
    if (!alias) {
      throw new BotStrategyError("invalid_binding", offer.interactionKey);
    }
    const eligible = resolveItems(
      resolvers.card,
      view,
      domain.eligibleTargets,
      (id) => id,
      (item) => extractResolvedTargetKey(item, "id"),
      offer.interactionKey,
    );
    const min = multiple ? selection.min : 1;
    const max = multiple ? (selection.max ?? eligible.length) : 1;
    const fixed = multiple && selection.max !== undefined && min === max;
    yield* emitTargetCandidates(
      input,
      eligible,
      alias,
      multiple,
      min,
      max,
      fixed,
      (item) => extractResolvedTargetKey(item, "id"),
      view,
      handler,
      offer.interactionKey,
    );
    return;
  }

  if (kind === "tile") {
    if (domain.type !== "tileTarget") {
      throw new BotStrategyError("invalid_binding", offer.interactionKey);
    }
    const resolver = resolvers.tile;
    const alias = resolver
      ? resolvedAliasFor(key, multiple, false)
      : key === "view"
        ? null
        : key;
    if (!alias) {
      throw new BotStrategyError("invalid_binding", offer.interactionKey);
    }
    const eligible = resolver
      ? resolveItems(
          resolver,
          view,
          domain.eligibleTargets,
          (ref) => ref,
          (item) => extractResolvedTargetKey(item, "ref"),
          offer.interactionKey,
        )
      : rawEntries(domain.eligibleTargets, (ref) => ref);
    const min = multiple ? selection.min : 1;
    const max = multiple ? (selection.max ?? eligible.length) : 1;
    const fixed = multiple && selection.max !== undefined && min === max;
    yield* emitTargetCandidates(
      input,
      eligible,
      alias,
      multiple,
      min,
      max,
      fixed,
      resolver
        ? (item) => extractResolvedTargetKey(item, "ref")
        : (item) => (typeof item === "string" ? item : undefined),
      view,
      handler,
      offer.interactionKey,
    );
    return;
  }

  if (
    (kind === "board-vertex" ||
      kind === "board-edge" ||
      kind === "board-space") &&
    domain.type === "boardTarget"
  ) {
    const slot =
      kind === "board-vertex"
        ? "vertex"
        : kind === "board-edge"
          ? "edge"
          : "space";
    const resolver = resolvers[slot];
    const alias = resolver
      ? resolvedAliasFor(key, multiple, false)
      : key === "view"
        ? null
        : key;
    if (!alias) {
      throw new BotStrategyError("invalid_binding", offer.interactionKey);
    }
    const isSpaceObj = domain.valueKind === "board-space";
    const eligible = isSpaceObj
      ? resolver
        ? resolveItems(
            resolver as Resolver<View, BoardSpaceTarget>,
            view,
            domain.eligibleTargets,
            boardSpaceKey,
            (item) => extractResolvedTargetKey(item, "space"),
            offer.interactionKey,
          )
        : rawEntries(domain.eligibleTargets, boardSpaceKey)
      : resolver
        ? resolveItems(
            resolver as Resolver<View, VisibleBoardElement>,
            view,
            domain.eligibleTargets,
            (id) => id,
            (item) => extractResolvedTargetKey(item, "id"),
            offer.interactionKey,
          )
        : rawEntries(domain.eligibleTargets, (id) => id);
    const min = multiple ? selection.min : 1;
    const max = multiple ? (selection.max ?? eligible.length) : 1;
    const fixed = multiple && selection.max !== undefined && min === max;
    const itemKey = isSpaceObj
      ? (item: unknown) => extractResolvedTargetKey(item, "space")
      : resolver
        ? (item: unknown) => extractResolvedTargetKey(item, "id")
        : (item: unknown) => (typeof item === "string" ? item : undefined);
    yield* emitTargetCandidates(
      input,
      eligible,
      alias,
      multiple,
      min,
      max,
      fixed,
      itemKey,
      view,
      handler,
      offer.interactionKey,
    );
    return;
  }

  throw new BotStrategyError("invalid_binding", offer.interactionKey);
}

function scoredStrategy<Game>(
  strategy: BotStrategyMetadata & { score: object },
  resolvers: RuntimeResolvers<SeatView<Game>>,
): BotStrategy<Game> {
  // The descriptor supplies the same input keys and target domains as the game
  // definition that typed the scorer. Each key is paired with its scorer here.
  const score = new Map(
    Object.entries(
      strategy.score as Record<
        string,
        "skip" | Scorer<object> | RuntimeCandidateHandler
      >,
    ),
  );
  return {
    id: strategy.id,
    name: strategy.name,
    description: strategy.description,
    decide(frame) {
      const { view } = frame;
      if (view == null) return null;
      let bestScore = -Infinity;
      let decision: BotDecision<Game> = null;
      for (const offer of frame.availableInteractions) {
        if (offer.availability.status !== "available") continue;
        const handler = score.get(offer.interactionKey);
        if (handler === "skip") continue;
        if (!handler) {
          throw new BotStrategyError("missing_handler", offer.interactionKey);
        }
        for (const { args, params } of candidates(
          offer,
          view,
          resolvers,
          handler,
        )) {
          let value: number;
          try {
            const context = { ...args, view };
            value =
              typeof handler === "function"
                ? handler(context)
                : handler.score(context);
          } catch {
            throw new BotStrategyError("scorer_failed", offer.interactionKey);
          }
          if (!Number.isFinite(value)) {
            throw new BotStrategyError("invalid_score", offer.interactionKey);
          }
          if (value > bestScore) {
            bestScore = value;
            decision = {
              interactionId: offer.interactionId,
              params,
            } as BotDecision<Game>;
          }
        }
      }
      return decision;
    },
  };
}

type AssembledGame = { readonly [validatedReducerDefinition]: true };
type GameCard<Game> = {
  readonly id: CardIdOfManifest<ManifestOf<Game>>;
};

type CardOnlyHas = {
  readonly card: true;
  readonly tile: false;
  readonly vertex: false;
  readonly edge: false;
  readonly space: false;
};

type AtLeastOneTargetResolver<Game, Tile, Vertex, Edge, Space> =
  | {
      readonly tile: Resolver<SeatView<Game>, Tile>;
      readonly vertex?: Resolver<SeatView<Game>, Vertex>;
      readonly edge?: Resolver<SeatView<Game>, Edge>;
      readonly space?: Resolver<SeatView<Game>, Space>;
    }
  | {
      readonly tile?: Resolver<SeatView<Game>, Tile>;
      readonly vertex: Resolver<SeatView<Game>, Vertex>;
      readonly edge?: Resolver<SeatView<Game>, Edge>;
      readonly space?: Resolver<SeatView<Game>, Space>;
    }
  | {
      readonly tile?: Resolver<SeatView<Game>, Tile>;
      readonly vertex?: Resolver<SeatView<Game>, Vertex>;
      readonly edge: Resolver<SeatView<Game>, Edge>;
      readonly space?: Resolver<SeatView<Game>, Space>;
    }
  | {
      readonly tile?: Resolver<SeatView<Game>, Tile>;
      readonly vertex?: Resolver<SeatView<Game>, Vertex>;
      readonly edge?: Resolver<SeatView<Game>, Edge>;
      readonly space: Resolver<SeatView<Game>, Space>;
    };

/** Register seat-view resolvers and strategies for every player interaction. */
export function defineBots<
  Game extends AssembledGame,
  Card extends GameCard<Game>,
  Keys extends keyof Bindings<Game>,
>(
  game: Game,
  config: {
    resolve: {
      readonly card: Resolver<SeatView<Game>, Card>;
      readonly tile?: never;
      readonly vertex?: never;
      readonly edge?: never;
      readonly space?: never;
    };
    strategies: readonly AuthoredStrategy<
      Game,
      Card,
      never,
      never,
      never,
      never,
      CardOnlyHas,
      true,
      Keys
    >[];
  },
): DefinedBots<Game>;
export function defineBots<
  Game extends AssembledGame,
  Card extends GameCard<Game>,
  Keys extends keyof Bindings<Game>,
  Tile extends VisibleTile | Unresolved,
  Vertex extends VisibleBoardElement | Unresolved,
  Edge extends VisibleBoardElement | Unresolved,
  Space extends VisibleBoardSpace | Unresolved,
>(
  game: Game,
  config: {
    resolve: {
      readonly card: Resolver<SeatView<Game>, Card>;
    } & AtLeastOneTargetResolver<Game, Tile, Vertex, Edge, Space>;
    strategies: readonly AuthoredStrategy<
      Game,
      Card,
      ResolvedOrNever<Tile>,
      ResolvedOrNever<Vertex>,
      ResolvedOrNever<Edge>,
      ResolvedOrNever<Space>,
      HasOptional<Tile, Vertex, Edge, Space, true>,
      true,
      Keys
    >[];
  },
): DefinedBots<Game>;
export function defineBots<
  Game extends AssembledGame,
  Keys extends keyof Bindings<Game>,
  Tile extends VisibleTile | Unresolved,
  Vertex extends VisibleBoardElement | Unresolved,
  Edge extends VisibleBoardElement | Unresolved,
  Space extends VisibleBoardSpace | Unresolved,
>(
  game: Game,
  config: {
    resolve?: {
      readonly card?: never;
      readonly tile?: Resolver<SeatView<Game>, Tile>;
      readonly vertex?: Resolver<SeatView<Game>, Vertex>;
      readonly edge?: Resolver<SeatView<Game>, Edge>;
      readonly space?: Resolver<SeatView<Game>, Space>;
    };
    strategies: readonly AuthoredStrategy<
      Game,
      never,
      ResolvedOrNever<Tile>,
      ResolvedOrNever<Vertex>,
      ResolvedOrNever<Edge>,
      ResolvedOrNever<Space>,
      HasOptional<Tile, Vertex, Edge, Space, false>,
      false,
      Keys
    >[];
  },
): DefinedBots<Game>;
export function defineBots<Game extends AssembledGame>(
  _game: Game,
  config: {
    resolve?: RuntimeResolvers<SeatView<Game>>;
    strategies: readonly (BotStrategyMetadata & { score: object })[];
  },
): DefinedBots<Game> {
  const resolvers = config.resolve ?? {};
  return {
    [registeredStrategies]: config.strategies.map((strategy) =>
      scoredStrategy<Game>(strategy, resolvers),
    ),
  };
}
