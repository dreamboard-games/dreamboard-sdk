import { useTableMessages } from "../table-locale";
import { useInteractionPresentation } from "../interaction-presentation";
import { Button } from "../ui/button";
import { Label } from "../ui/label";
import { Minus, Plus } from "lucide-react";
import type { InputControl, RuntimeJson } from "@dreamboard-games/sdk";
import { useGame } from "../runtime";
import { useId, useRef, type ReactNode } from "react";
import { Actions } from "./actions";
export interface InteractionFormProps<G = unknown> {
  interaction: import("@dreamboard-games/sdk").InteractionKey<G>;
  className?: string;
  /** Field labels by input key. A key reads as words otherwise: `targetPlayerId` is "Target player". */
  labels?: Readonly<Record<string, string>>;
  /** Game-owned presentation for a saved selection; undefined uses the default. */
  renderSelected?(input: string, value: RuntimeJson): ReactNode | undefined;
  renderInput?(
    input: ReturnType<import("../types").TableAction<G>["getInputs"]>[number],
  ): ReactNode | undefined;
}
/** Descriptor-driven current-step fields. Saved server selections are never replayed. */
export function InteractionForm({
  interaction: key,
  className = "",
  labels,
  renderInput,
  renderSelected,
}: InteractionFormProps) {
  const text = useTableMessages();
  const { actionLabel, choiceLabel } = useInteractionPresentation();
  const interaction = useGame((game) => game.interactions.find(key));
  if (!interaction) return null;
  const interactionLabel = actionLabel(interaction);
  const step = interaction.getStep();
  const label = (input: string) => labels?.[input] ?? readable(input);
  return (
    <section
      className={`db-interaction-form grid gap-3 ${className}`}
      aria-label={interactionLabel}
    >
      <h3>{interactionLabel}</h3>
      {interaction.help && <p>{interaction.help}</p>}
      {step && (
        <>
          <p>{text.stepOf(step.index + 1, step.total)}</p>
          <dl aria-label={text.savedChoices}>
            {Object.entries(step.selected).map(([input, value]) => (
              <div key={input} className="flex gap-2">
                <dt>{label(input)}:</dt>
                <dd className="m-0 min-w-0 break-words">
                  {renderSelected?.(input, value) ?? describe(value, text)}
                </dd>
              </div>
            ))}
          </dl>
        </>
      )}
      {interaction.getInputs().map((input) => {
        const custom = renderInput?.(input);
        if (custom !== undefined) return <div key={input.key}>{custom}</div>;
        return (
          <Control
            key={input.key}
            control={input.getControl()}
            label={label(input.key)}
            choiceLabel={(option) =>
              choiceLabel(interaction.game, key, input.key, option)
            }
          />
        );
      })}
      <Actions interaction={key} />
    </section>
  );
}

/** `targetPlayerId` reads "Target player". */
function readable(key: string) {
  const words = key
    .replace(/Ids?$/, "")
    .replace(/([a-z0-9])([A-Z])/g, "$1 $2")
    .replace(/[-_]+/g, " ")
    .trim()
    .toLowerCase();
  return words.charAt(0).toUpperCase() + words.slice(1);
}
function describe(
  value: RuntimeJson,
  text: ReturnType<typeof useTableMessages>,
): string {
  if (value === null) return text.none;
  if (typeof value === "boolean") return value ? text.yes : text.no;
  if (Array.isArray(value))
    return value.map((entry) => describe(entry, text)).join(", ");
  if (typeof value === "object")
    return (
      Object.entries(value)
        .filter(([, amount]) => amount !== 0)
        .map(
          ([key, amount]) =>
            `${describe(amount, text)} ${readable(key).toLowerCase()}`,
        )
        .join(", ") || text.none
    );
  return String(value);
}

const removable =
  "min-h-11 data-[selected=true]:bg-accent data-[selected=true]:text-accent-foreground";
function Control({
  control,
  label,
  choiceLabel,
}: {
  control: InputControl;
  label: string;
  choiceLabel(option: { value: RuntimeJson; label: string }): string;
}) {
  const text = useTableMessages();
  if (control.type === "boundedNumber") {
    const { min, max, step = 1 } = control.domain;
    if (control.mode === "single")
      return (
        <Stepper
          label={label}
          value={control.value}
          bounds={{ min, max, step }}
          disabled={control.disabled}
          inputProps={control.props}
          onChange={control.setValue}
        />
      );
    return (
      <fieldset className="grid gap-2" disabled={control.disabled}>
        <legend>{label}</legend>
        {control.value.map((value, index) => (
          <div key={index} className="flex flex-wrap items-end gap-2">
            <Stepper
              label={`${label} ${index + 1}`}
              value={value}
              bounds={{ min, max, step }}
              disabled={control.disabled}
              inputProps={control.props}
              onChange={(next) =>
                control.setValue(
                  next === undefined
                    ? control.value.filter((_, row) => row !== index)
                    : control.value.map((previous, row) =>
                        row === index ? next : previous,
                      ),
                )
              }
            />
            <Button
              variant="outline"
              className={removable}
              type="button"
              onClick={() =>
                control.setValue(
                  control.value.filter((_, row) => row !== index),
                )
              }
            >
              {text.removeValue(index + 1)}
            </Button>
          </div>
        ))}
        <Button
          variant="outline"
          className={`${removable} justify-self-start`}
          type="button"
          disabled={control.value.length >= manyLimit(control.domain)}
          onClick={() => control.setValue([...control.value, min])}
        >
          {text.addValue}
        </Button>
      </fieldset>
    );
  }
  if (control.type === "resourceMap") {
    const empty = Object.fromEntries(
      control.domain.resources.map((resource) => [resource.resourceId, 0]),
    );
    const row = (
      value: Record<string, number>,
      change: (value: Record<string, number>) => void,
    ) => (
      <div className="flex flex-wrap gap-3">
        {control.domain.resources.map((resource) => (
          <Stepper
            key={resource.resourceId}
            label={`${resource.icon ? `${resource.icon} ` : ""}${resource.label ?? readable(resource.resourceId)}`}
            value={value[resource.resourceId] ?? 0}
            bounds={{ min: resource.min, max: resource.max, step: 1 }}
            disabled={control.disabled}
            inputProps={{
              ...control.props,
              "data-resource": resource.resourceId,
            }}
            onChange={(amount) =>
              change({ ...value, [resource.resourceId]: amount ?? 0 })
            }
          />
        ))}
      </div>
    );
    if (control.mode === "single")
      return (
        <fieldset className="grid gap-2" disabled={control.disabled}>
          <legend>{label}</legend>
          {row(control.value ?? empty, control.setValue)}
        </fieldset>
      );
    return (
      <fieldset className="grid gap-2" disabled={control.disabled}>
        <legend>{label}</legend>
        {control.value.map((value, index) => (
          <fieldset className="grid gap-2" key={index}>
            <legend>{text.allocation(index + 1)}</legend>
            {row(value, (next) =>
              control.setValue(
                control.value.map((previous, row) =>
                  row === index ? next : previous,
                ),
              ),
            )}
            <Button
              variant="outline"
              className={`${removable} justify-self-start`}
              type="button"
              onClick={() =>
                control.setValue(
                  control.value.filter((_, row) => row !== index),
                )
              }
            >
              {text.removeAllocation(index + 1)}
            </Button>
          </fieldset>
        ))}
        <Button
          variant="outline"
          className={`${removable} justify-self-start`}
          type="button"
          disabled={control.value.length >= manyLimit(control.domain)}
          onClick={() => control.setValue([...control.value, empty])}
        >
          {text.addAllocation}
        </Button>
      </fieldset>
    );
  }
  return (
    <fieldset className="grid min-w-0 gap-2" disabled={control.disabled}>
      <legend>{label}</legend>
      <div className="flex min-w-0 flex-wrap gap-2">
        {control.options.map((option, index) => (
          <Button
            variant="outline"
            className="h-auto min-h-11 max-w-full px-4 py-2 break-all whitespace-normal aria-pressed:border-primary aria-pressed:bg-primary aria-pressed:text-primary-foreground"
            key={index}
            {...option.props}
            aria-pressed={option.selected}
          >
            {choiceLabel(option)}
          </Button>
        ))}
      </div>
      {control.options.length === 0 && <p>{text.noChoices}</p>}
    </fieldset>
  );
}
function manyLimit(domain: {
  selection?: { mode: string; max?: number } | undefined;
}) {
  return domain.selection?.mode === "many"
    ? (domain.selection.max ?? Infinity)
    : Infinity;
}

/** − and + around the number, which can also be typed. */
export function Stepper({
  label,
  value,
  bounds: { min, max, step },
  disabled,
  inputProps,
  onChange,
}: {
  label: string;
  value: number | undefined;
  bounds: { min: number; max: number; step: number };
  disabled: boolean;
  inputProps?: InputControl["props"];
  onChange(value: number | undefined): void;
}) {
  const text = useTableMessages();
  const id = useId();
  const input = useRef<HTMLInputElement>(null);
  const changeStep = (direction: number) => {
    const field = input.current!;
    field.stepUp(direction);
    onChange(field.valueAsNumber);
  };
  const stepButton =
    "grid size-9 shrink-0 place-items-center rounded-lg text-muted-foreground transition-colors outline-none hover:bg-muted hover:text-foreground focus-visible:bg-muted focus-visible:text-foreground disabled:pointer-events-none disabled:opacity-40 pointer-coarse:size-11";
  return (
    <div className="db-stepper grid gap-1.5">
      <Label htmlFor={id}>{label}</Label>
      <div className="flex w-fit items-center rounded-lg border border-input bg-background transition-colors focus-within:border-ring focus-within:ring-3 focus-within:ring-ring/50">
        <button
          type="button"
          className={stepButton}
          aria-label={text.decrease(label)}
          disabled={disabled || (value ?? min) <= min}
          onClick={() => changeStep(-1)}
        >
          <Minus className="size-4" />
        </button>
        <input
          ref={input}
          id={id}
          className="h-9 w-10 min-w-0 border-0 bg-transparent p-0 text-center text-sm font-semibold tabular-nums outline-none [appearance:textfield] disabled:opacity-50 pointer-coarse:h-11 [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none"
          {...inputProps}
          disabled={disabled}
          type="number"
          inputMode="numeric"
          min={min}
          max={max}
          step={step}
          value={value ?? ""}
          onChange={(event) =>
            onChange(
              event.currentTarget.value === ""
                ? undefined
                : event.currentTarget.valueAsNumber,
            )
          }
        />
        <button
          type="button"
          className={stepButton}
          aria-label={text.increase(label)}
          disabled={disabled || (value !== undefined && value >= max)}
          onClick={() => (value === undefined ? onChange(min) : changeStep(1))}
        >
          <Plus className="size-4" />
        </button>
      </div>
    </div>
  );
}
