import { useControlPreview } from "./action-preview";
import { useTableMessages } from "../table-locale";
import { DiePips } from "./die-pips";
import {
  contacts as CONTACTS,
  contactOffsets,
  isStandardDie,
} from "./die-geometry";
import { DieSolid } from "./die-solid";
import type { ActionProps, InteractionKey } from "@dreamboard-games/sdk";
import { useReducedMotion } from "motion/react";
import {
  useContext,
  useId,
  useLayoutEffect,
  useRef,
  useState,
  type ComponentProps,
  type CSSProperties,
  type ReactNode,
} from "react";
import { RuntimeContext, type TableModel } from "../runtime";

export type DieSides = 4 | 6 | 8 | 10 | 12 | 20;

export type DieVariant = "classic" | "tactile";

export type DieFaceState = {
  readonly rolling: boolean;
  readonly locked: boolean;
  readonly sides: number;
};

export type DieDisplay = {
  id: string;
  value: string | number | null;
  label: string;
  sides?: DieSides | number;
  variant?: DieVariant;
  locked?: boolean;
  selected?: boolean;
  /** Marks a die whose roll value has already been spent this turn. */
  spent?: boolean;
  /** Highlights a die whose roll value is currently available to spend. */
  active?: boolean;
  renderFace?: (
    value: string | number | null,
    state: DieFaceState,
  ) => ReactNode;
};

export interface DieProps<G = unknown> extends Omit<
  ComponentProps<"button">,
  "value" | "onClick"
> {
  value: string | number | null;
  label: string;
  sides?: DieSides | number;
  /** Visual style: `"classic"` polyhedral silhouette or `"tactile"` sculpted ivory die. */
  variant?: DieVariant;
  /** Changing this value (e.g. turnCount or rollId) triggers the tumble animation and "dice.roll" cue. */
  rollKey?: string | number;
  /** Optional typed interaction key (when bound via createTable) to roll on click. */
  interaction?: InteractionKey<G>;
  /** Optional manual click handler when not using `interaction`. */
  onRoll?: () => void;
  locked?: boolean;
  selected?: boolean;
  /** Marks a die whose roll value has already been spent this turn. */
  spent?: boolean;
  /** Highlights a die whose roll value is currently available to spend. */
  active?: boolean;
  /** Optional index used to stagger multi-die tumbles. */
  staggerIndex?: number;
  size?: "sm" | "md" | "lg";
  /** Silence the automatic "dice.roll" cue (e.g. when a PresentationBeat already plays it). */
  silent?: boolean;
  /** Disable tactile feedback independently of roll sounds, e.g. for remote rolls. */
  haptics?: boolean;
  renderFace?: (
    value: string | number | null,
    state: DieFaceState,
  ) => ReactNode;
}

export type DiceProps<G = unknown> = Omit<ComponentProps<"ul">, "children"> & {
  dice: readonly DieDisplay[];
  variant?: DieVariant;
  rollKey?: string | number;
  interaction?: InteractionKey<G>;
  onRoll?: () => void;
  onToggleDie?: (id: string) => void;
  size?: "sm" | "md" | "lg";
  silent?: boolean;
  haptics?: boolean;
};

const ROLL_FRAME_OFFSETS_MS = [65, 140, 230, 340] as const;
const ROLL_SETTLE_MS = 460;

function isFace(value: DieDisplay["value"], sides: number): value is number {
  return (
    typeof value === "number" &&
    Number.isInteger(value) &&
    value >= 1 &&
    value <= sides
  );
}

const D6_IDLE_FACES = [5, 3, 6, 2, 4, 1] as const;

function idleFaceFor(sides: number, staggerIndex: number): number {
  if (sides === 6) {
    return D6_IDLE_FACES[staggerIndex % D6_IDLE_FACES.length];
  }
  const max = Math.max(1, Math.floor(sides));
  return ((max - 1 - ((staggerIndex * 3) % max)) % max) + 1;
}

function TactileD6({
  value,
  idleFace = 5,
}: {
  value: DieDisplay["value"];
  idleFace?: number;
}) {
  const resolved = value === null ? idleFace : value;
  return (
    <span className="db-die-bevel-shell" aria-hidden="true">
      <span className="db-die-bevel-face">
        {isFace(resolved, 6) ? (
          <svg
            viewBox="-24 -24 48 48"
            className="db-die-pips-svg"
            data-die-shape="d6"
          >
            <DiePips value={resolved} tactile />
          </svg>
        ) : (
          <span className="db-die-text">{resolved}</span>
        )}
      </span>
    </span>
  );
}

function hashRollSeed(rollKey: string | number, salt: number): number {
  const text = `${rollKey}:${salt}`;
  let hash = 2166136261;
  for (let i = 0; i < text.length; i++) {
    hash ^= text.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return hash >>> 0;
}

// Roll keys make the toss repeatable without coupling its height to the result.
function dieToss(rollKey: string | number, index: number, tactile: boolean) {
  const seed = hashRollSeed(rollKey, index);
  const lift = (seed % 47) / 46;
  // Tip the spin axis 33–43° off horizontal so both side faces pass into view.
  const axisY = (65 + (seed % 29)) / 100;
  const height = tactile ? 0.66 + 0.46 * lift : 0.44 + 0.32 * lift;
  // Height is measured in die widths, gravity in die widths per second².
  // The first flight occupies 36% of db-die-arc, including the ascent.
  const gravity = tactile ? 56 : 80;
  const flight = 2 * Math.sqrt((2 * height) / gravity);
  return { height, axisY, duration: Math.round((flight * 1000) / CONTACTS[0]) };
}

export function DieSilhouette({
  sides,
  value,
}: {
  sides: number;
  value: string | number | null;
}) {
  const resolvedValue =
    value === null && isStandardDie(sides) ? idleFaceFor(sides, 0) : value;
  const labelText =
    resolvedValue === null ? `d${sides}` : String(resolvedValue);

  if (isStandardDie(sides) && sides !== 6)
    return <DieSolid sides={sides} value={labelText} tactile={false} />;
  return (
    <svg
      viewBox="0 0 48 48"
      className="db-die-svg"
      data-die-shape={sides === 6 ? "d6" : "custom"}
      aria-hidden="true"
    >
      <rect className="db-die-body" x="4" y="4" width="40" height="40" rx="8" />
      <path className="db-die-facet" d="M7 35 Q7 41 13 41 H35 Q41 41 41 35" />
      {sides === 6 && isFace(resolvedValue, 6) ? (
        <g transform="translate(24 24)">
          <DiePips value={resolvedValue} tactile={false} />
        </g>
      ) : (
        <text className="db-die-text" x="24" y="29" textAnchor="middle">
          {labelText}
        </text>
      )}
    </svg>
  );
}

function DieInner({
  value,
  label,
  sides = 6,
  variant = "classic",
  rollKey,
  onRoll,
  locked = false,
  selected = false,
  spent = false,
  active = false,
  staggerIndex = 0,
  size = "md",
  silent = false,
  haptics = true,
  renderFace,
  className = "",
  disabled,
  playCue,
  submitProps,
  pendingRoll,
  handedOff,
  ...props
}: Omit<DieProps, "interaction"> & {
  playCue?: TableModel<unknown>["feedback"]["playDiceRoll"];
  submitProps?: ActionProps;
  pendingRoll?: boolean;
  handedOff?: boolean;
}) {
  const reduced = useReducedMotion();
  const standard = !renderFace && isStandardDie(sides);
  const tactile = standard && variant === "tactile";
  const solid = standard && (isFace(value, sides) || (tactile && sides === 6));
  const { height, axisY, duration } =
    solid && rollKey !== undefined
      ? dieToss(rollKey, staggerIndex, tactile)
      : { height: 0.44, axisY: 0, duration: ROLL_SETTLE_MS };
  const delay = Math.min(staggerIndex, 4) * (tactile ? 36 : 18);
  const seed = rollKey === undefined ? 0 : hashRollSeed(rollKey, sides);
  const [tumbleFace, setTumbleFace] = useState<number | null>(null);
  const idleFace = idleFaceFor(sides, staggerIndex);
  const previousValue = useRef(value);
  const lastRollKey = useRef<string | number | undefined>(rollKey);
  const playCueRef = useRef(playCue);
  playCueRef.current = playCue;

  // Capture the launch face before the browser can paint the new result.
  useLayoutEffect(() => {
    const previous = previousValue.current;
    previousValue.current = value;
    const shouldRoll =
      rollKey !== undefined &&
      rollKey !== lastRollKey.current &&
      !handedOff &&
      value !== null &&
      !locked;
    if (rollKey !== undefined) lastRollKey.current = rollKey;
    const cancelSound =
      shouldRoll && !silent
        ? playCueRef.current?.(
            reduced
              ? [0]
              : [
                  delay + duration * CONTACTS[0],
                  delay + duration * CONTACTS[1],
                  delay + duration * CONTACTS[2],
                  delay + duration * CONTACTS[3],
                ],
            haptics,
          )
        : undefined;
    if (!shouldRoll || reduced) {
      setTumbleFace(null);
      return cancelSound;
    }

    const settle = setTimeout(() => setTumbleFace(null), duration + delay);
    const cleanup = () => {
      clearTimeout(settle);
      cancelSound?.();
    };
    if (solid) {
      setTumbleFace(isFace(previous, sides) ? previous : idleFace);
      return cleanup;
    }

    // Authored faces and other polyhedra retain their intermediate values.
    const numericSides = Math.max(2, Math.floor(sides));
    const faceAt = (index: number) =>
      ((seed + staggerIndex + index * 7 + 1) % numericSides) + 1;
    setTumbleFace(faceAt(0));
    const timers = ROLL_FRAME_OFFSETS_MS.map((offset, index) =>
      setTimeout(() => setTumbleFace(faceAt(index + 1)), offset + delay),
    );
    return () => {
      cleanup();
      for (const timer of timers) clearTimeout(timer);
    };
  }, [
    handedOff,
    rollKey,
    value,
    locked,
    sides,
    silent,
    haptics,
    reduced,
    solid,
    duration,
    delay,
    staggerIndex,
    idleFace,
    seed,
  ]);

  const rolling = tumbleFace !== null;
  const restingValue = value === null && standard ? idleFace : value;
  const displayValue = solid ? restingValue : (tumbleFace ?? restingValue);
  const text = useTableMessages();
  const ariaLabel = `${label}: ${value ?? text.dieReady(sides)}`;
  const isInteractive = Boolean(submitProps || onRoll);
  const isDisabled = Boolean(disabled || (submitProps && submitProps.disabled));
  const face = renderFace ? (
    renderFace(displayValue, { rolling, locked, sides })
  ) : tactile && sides === 6 ? (
    <TactileD6 value={restingValue} idleFace={idleFace} />
  ) : tactile ? (
    <DieSolid sides={sides} value={displayValue ?? `d${sides}`} tactile />
  ) : (
    <DieSilhouette sides={sides} value={displayValue} />
  );
  let animatedFace = tactile ? (
    face
  ) : (
    <span className="db-die-motion">{face}</span>
  );
  if (rolling && rollKey !== undefined) {
    const direction = (seed + staggerIndex) % 2 ? 1 : -1;
    const style = {
      ...(solid && sides !== 6
        ? contactOffsets(sides, direction, tactile)
        : {}),
      "--db-die-duration": `${duration}ms`,
      "--db-die-delay": `${delay}ms`,
      "--db-die-direction": direction,
      "--db-die-drift": `${(seed % 2 ? 1 : -1) * (tactile ? 24 : 16)}%`,
      "--db-die-height": `${-100 * height}%`,
    } as CSSProperties;
    animatedFace = (
      <span key={rollKey} className="db-die-cube-stage" style={style}>
        <span className="db-die-shadow" aria-hidden="true" />
        {solid && (
          <span className="db-die-rest" aria-hidden="true">
            {animatedFace}
          </span>
        )}
        <span className="db-die-cube-hop">
          {solid ? (
            <DieSolid
              sides={sides}
              value={isFace(value, sides) ? value : idleFace}
              tactile={tactile}
              roll={{ from: tumbleFace, direction, axisY, duration, delay }}
            />
          ) : (
            <span className="db-die-motion">{face}</span>
          )}
        </span>
      </span>
    );
  }

  const dataAttrs = {
    "data-die-sides": sides,
    "data-die-size": size,
    "data-die-variant": variant,
    "data-ready": value === null || undefined,
    "data-rolling": rolling || undefined,
    "data-pending-roll": pendingRoll || undefined,
    "data-locked": locked || undefined,
    "data-selected": selected || undefined,
    "data-spent": spent || undefined,
    "data-active": active || undefined,
    "data-rollable": (isInteractive && !isDisabled) || undefined,
  };

  if (isInteractive) {
    return (
      <button
        type="button"
        aria-pressed={locked || selected ? true : undefined}
        {...props}
        {...submitProps}
        disabled={isDisabled}
        aria-busy={pendingRoll || props["aria-busy"]}
        aria-label={
          pendingRoll ? text.rolling : (props["aria-label"] ?? ariaLabel)
        }
        onClick={() => {
          submitProps?.onClick();
          onRoll?.();
        }}
        className={`db-die ${className}`.trim()}
        {...dataAttrs}
      >
        {pendingRoll ? (
          <span aria-hidden="true" className="db-pending-die">
            …
          </span>
        ) : (
          animatedFace
        )}
      </button>
    );
  }

  return (
    <span
      role="img"
      aria-label={ariaLabel}
      style={props.style}
      className={`db-die ${className}`.trim()}
      {...dataAttrs}
    >
      {animatedFace}
    </span>
  );
}

function BoundDie<G = unknown>({
  interaction,
  ...props
}: DieProps<G> & {
  hooks: NonNullable<React.ContextType<typeof RuntimeContext>>;
  group?: string;
  leader?: boolean;
}) {
  const { hooks, group, leader = true, ...rest } = props;
  const origin = useId();
  const owner = group ?? origin;
  const preview = useControlPreview(interaction);
  const game = hooks.useGame();
  const action = interaction ? game.interactions.find(interaction) : null;
  const submit = action?.getSubmitProps();
  const pending =
    !rest.locked && preview.active?.origin === owner ? preview.active : null;
  const handedOff = preview.handoff?.origin === owner;
  // Start one cue for a whole dice pool. A result arriving before the first
  // frame keeps the ordinary committed toss and its sound.
  useLayoutEffect(() => {
    if (!pending || !leader) return;
    const frame = requestAnimationFrame(() => {
      pending.markDisplayed();
      if (!rest.silent) game.feedback.playDiceRoll([0], false);
    });
    return () => cancelAnimationFrame(frame);
  }, [pending, leader, rest.silent, game]);
  const tactile = leader && !rest.silent && rest.haptics !== false;
  useLayoutEffect(() => {
    if (handedOff && tactile) game.feedback.playFrame(undefined, "medium");
  }, [handedOff, tactile, game]);
  return (
    <DieInner
      {...rest}
      haptics={tactile}
      disabled={
        rest.disabled ||
        (interaction ? rest.locked || !action?.getIsAvailable() : false)
      }
      pendingRoll={!!pending}
      handedOff={handedOff}
      submitProps={
        action && submit
          ? {
              ...submit,
              onClick: () => {
                if (!rest.silent && rest.haptics !== false)
                  game.feedback.play(undefined, "tick");
                preview.track(action.id, owner, submit.onClick);
              },
            }
          : undefined
      }
      playCue={game.feedback.playDiceRoll}
    />
  );
}

/** Tactile polyhedral die (d4/d6/d8/d10/d12/d20) with rollKey tumble, audio cue, and optional interaction binding. */
export function Die<G = unknown>(props: DieProps<G>) {
  const hooks = useContext(RuntimeContext);
  if (hooks) {
    return <BoundDie {...props} hooks={hooks} />;
  }
  const { interaction, ...rest } = props;
  void interaction;
  return <DieInner {...rest} />;
}

/** Displays one or more polyhedral dice with optional roll animation, interaction binding, and per-die keep/lock toggles. */
export function Dice<G = unknown>({
  dice,
  variant = "classic",
  rollKey,
  interaction,
  onRoll,
  onToggleDie,
  size = "md",
  silent = false,
  haptics,
  className = "",
  ...props
}: DiceProps<G>) {
  const group = useId();
  const leader = dice.findIndex((die) => !die.locked);
  const hooks = useContext(RuntimeContext);
  return (
    <ul
      aria-label={useTableMessages().diceResults}
      {...props}
      className={`db-dice ${className}`.trim()}
    >
      {dice.map((die, index) => {
        const item: DieProps<G> = {
          value: die.value,
          label: die.label,
          sides: die.sides,
          variant: die.variant ?? variant,
          rollKey,
          locked: die.locked,
          selected: die.selected,
          spent: die.spent,
          active: die.active,
          staggerIndex: index,
          size,
          silent,
          haptics,
          renderFace: die.renderFace,
          interaction: onToggleDie ? undefined : interaction,
          onRoll: onToggleDie ? () => onToggleDie(die.id) : onRoll,
        };
        return (
          <li key={die.id}>
            {hooks ? (
              <BoundDie
                {...item}
                hooks={hooks}
                group={group}
                leader={index === leader}
              />
            ) : (
              <Die {...item} />
            )}
          </li>
        );
      })}
    </ul>
  );
}
