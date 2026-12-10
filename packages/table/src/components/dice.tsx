import type { ActionProps, InteractionKey } from "@dreamboard-games/sdk";
import { motion, useReducedMotion } from "motion/react";
import {
  useContext,
  useEffect,
  useRef,
  useState,
  type ComponentProps,
  type ReactNode,
} from "react";
import { RuntimeContext } from "../runtime";

export type DieSides = 4 | 6 | 8 | 10 | 12 | 20;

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
  locked?: boolean;
  selected?: boolean;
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
  /** Changing this value (e.g. turnCount or rollId) triggers the tumble animation and "dice.roll" cue. */
  rollKey?: string | number;
  /** Optional typed interaction key (when bound via createTable) to roll on click. */
  interaction?: InteractionKey<G>;
  /** Optional manual click handler when not using `interaction`. */
  onRoll?: () => void;
  locked?: boolean;
  selected?: boolean;
  size?: "sm" | "md" | "lg";
  /** Silence the automatic "dice.roll" cue (e.g. when a PresentationBeat already plays it). */
  silent?: boolean;
  renderFace?: (
    value: string | number | null,
    state: DieFaceState,
  ) => ReactNode;
}

export type DiceProps<G = unknown> = Omit<ComponentProps<"ul">, "children"> & {
  dice: readonly DieDisplay[];
  rollKey?: string | number;
  interaction?: InteractionKey<G>;
  onRoll?: () => void;
  onToggleDie?: (id: string) => void;
  size?: "sm" | "md" | "lg";
  silent?: boolean;
};

const D6_PIPS: Readonly<
  Record<number, readonly (readonly [number, number])[]>
> = {
  1: [[24, 24]],
  2: [
    [15, 15],
    [33, 33],
  ],
  3: [
    [15, 15],
    [24, 24],
    [33, 33],
  ],
  4: [
    [15, 15],
    [33, 15],
    [15, 33],
    [33, 33],
  ],
  5: [
    [15, 15],
    [33, 15],
    [24, 24],
    [15, 33],
    [33, 33],
  ],
  6: [
    [15, 13.5],
    [33, 13.5],
    [15, 24],
    [33, 24],
    [15, 34.5],
    [33, 34.5],
  ],
};

const ROLL_FRAME_OFFSETS_MS = [0, 65, 140, 230, 340] as const;
const ROLL_SETTLE_MS = 460;

function hashRollSeed(rollKey: string | number, sides: number): number {
  const text = `${rollKey}:${sides}`;
  let hash = 2166136261;
  for (let i = 0; i < text.length; i++) {
    hash ^= text.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return hash >>> 0;
}

function DieSilhouette({
  sides,
  value,
}: {
  sides: number;
  value: string | number | null;
}) {
  const numericValue =
    typeof value === "number" && Number.isInteger(value) ? value : null;
  const labelText = value === null ? `d${sides}` : String(value);

  if (sides === 4) {
    return (
      <svg
        viewBox="0 0 48 48"
        className="db-die-svg"
        data-die-shape="d4"
        aria-hidden="true"
      >
        <path className="db-die-body" d="M24 4 L44 40 L4 40 Z" />
        <path
          className="db-die-facet"
          d="M24 4 L24 27 M24 27 L4 40 M24 27 L44 40"
        />
        <text className="db-die-text" x="24" y="33.5" textAnchor="middle">
          {labelText}
        </text>
      </svg>
    );
  }

  if (sides === 8) {
    return (
      <svg
        viewBox="0 0 48 48"
        className="db-die-svg"
        data-die-shape="d8"
        aria-hidden="true"
      >
        <path className="db-die-body" d="M24 3 L44 24 L24 45 L4 24 Z" />
        <path className="db-die-facet" d="M4 24 L44 24" />
        <text className="db-die-text" x="24" y="29" textAnchor="middle">
          {labelText}
        </text>
      </svg>
    );
  }

  if (sides === 10) {
    return (
      <svg
        viewBox="0 0 48 48"
        className="db-die-svg"
        data-die-shape="d10"
        aria-hidden="true"
      >
        <path className="db-die-body" d="M24 3 L43 21 L24 45 L5 21 Z" />
        <path
          className="db-die-facet"
          d="M24 3 L16 24 L24 45 M24 3 L32 24 L24 45 M5 21 L16 24 L32 24 L43 21"
        />
        <text className="db-die-text" x="24" y="28.5" textAnchor="middle">
          {labelText}
        </text>
      </svg>
    );
  }

  if (sides === 12) {
    return (
      <svg
        viewBox="0 0 48 48"
        className="db-die-svg"
        data-die-shape="d12"
        aria-hidden="true"
      >
        <path className="db-die-body" d="M24 4 L43 18 L36 42 L12 42 L5 18 Z" />
        <path
          className="db-die-facet"
          d="M24 10 L37 20 L32 36 L16 36 L11 20 Z"
        />
        <text className="db-die-text" x="24" y="29" textAnchor="middle">
          {labelText}
        </text>
      </svg>
    );
  }

  if (sides === 20) {
    return (
      <svg
        viewBox="0 0 48 48"
        className="db-die-svg"
        data-die-shape="d20"
        aria-hidden="true"
      >
        <path
          className="db-die-body"
          d="M24 3 L42 13.5 L42 34.5 L24 45 L6 34.5 L6 13.5 Z"
        />
        <path
          className="db-die-facet"
          d="M24 10 L36 33 L12 33 Z M24 3 L24 10 M42 13.5 L36 33 M6 13.5 L12 33 M24 45 L36 33 M24 45 L12 33"
        />
        <text className="db-die-text" x="24" y="28.5" textAnchor="middle">
          {labelText}
        </text>
      </svg>
    );
  }

  const pips =
    sides === 6 &&
    numericValue !== null &&
    numericValue >= 1 &&
    numericValue <= 6
      ? D6_PIPS[numericValue]
      : undefined;

  return (
    <svg
      viewBox="0 0 48 48"
      className="db-die-svg"
      data-die-shape={sides === 6 ? "d6" : "custom"}
      aria-hidden="true"
    >
      <rect className="db-die-body" x="4" y="4" width="40" height="40" rx="8" />
      <path className="db-die-facet" d="M10 8.5 H38" />
      {pips ? (
        pips.map(([cx, cy], idx) => (
          <circle key={idx} className="db-die-pip" cx={cx} cy={cy} r="3.4" />
        ))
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
  rollKey,
  onRoll,
  locked = false,
  selected = false,
  size = "md",
  silent = false,
  renderFace,
  className = "",
  disabled,
  playCue,
  submitProps,
  ...props
}: Omit<DieProps, "interaction"> & {
  playCue?: () => void;
  submitProps?: ActionProps;
}) {
  const reduced = useReducedMotion();
  const [rolling, setRolling] = useState(false);
  const [displayValue, setDisplayValue] = useState<string | number | null>(
    value,
  );
  const lastRollKey = useRef<string | number | undefined>(rollKey);
  const playCueRef = useRef(playCue);
  playCueRef.current = playCue;

  useEffect(() => {
    if (!rolling) setDisplayValue(value);
  }, [value, rolling]);

  useEffect(() => {
    if (rollKey === undefined || rollKey === lastRollKey.current) return;
    lastRollKey.current = rollKey;
    if (value === null || locked) {
      setDisplayValue(value);
      return;
    }
    if (!silent) playCueRef.current?.();
    if (reduced) {
      setRolling(false);
      setDisplayValue(value);
      return;
    }
    setRolling(true);
    const seed = hashRollSeed(rollKey, sides);
    const timers: ReturnType<typeof setTimeout>[] = [];
    const numericSides = Math.max(2, Math.floor(sides));
    ROLL_FRAME_OFFSETS_MS.forEach((offset, index) => {
      timers.push(
        setTimeout(() => {
          const nextFace = ((seed + index * 7 + 1) % numericSides) + 1;
          setDisplayValue(nextFace);
        }, offset),
      );
    });
    timers.push(
      setTimeout(() => {
        setDisplayValue(value);
        setRolling(false);
      }, ROLL_SETTLE_MS),
    );
    return () => {
      for (const timer of timers) clearTimeout(timer);
    };
  }, [rollKey, value, locked, sides, silent, reduced]);

  const ariaLabel =
    value === null ? `${label}: ready (d${sides})` : `${label}: ${value}`;
  const isInteractive = Boolean(submitProps || onRoll);
  const isDisabled = Boolean(disabled || (submitProps && submitProps.disabled));
  const face = renderFace ? (
    renderFace(displayValue, { rolling, locked, sides })
  ) : (
    <DieSilhouette sides={sides} value={displayValue} />
  );

  const animatedFace = (
    <motion.span
      className="db-die-motion"
      animate={
        rolling && !reduced
          ? {
              scale: [1, 1.14, 0.94, 1.04, 1],
              rotate: [0, -14, 12, -6, 0],
              y: [0, -8, 2, -2, 0],
            }
          : { scale: 1, rotate: 0, y: 0 }
      }
      transition={
        rolling && !reduced
          ? { duration: ROLL_SETTLE_MS / 1000, ease: "easeOut" }
          : { duration: 0.14 }
      }
    >
      {face}
    </motion.span>
  );

  const dataAttrs = {
    "data-die-sides": sides,
    "data-die-size": size,
    "data-rolling": rolling || undefined,
    "data-locked": locked || undefined,
    "data-selected": selected || undefined,
    "data-rollable": (isInteractive && !isDisabled) || undefined,
  };

  if (isInteractive) {
    return (
      <button
        type="button"
        aria-label={ariaLabel}
        aria-pressed={locked || selected ? true : undefined}
        {...props}
        {...submitProps}
        disabled={isDisabled}
        onClick={() => {
          submitProps?.onClick();
          onRoll?.();
        }}
        className={`db-die ${className}`.trim()}
        {...dataAttrs}
      >
        {animatedFace}
      </button>
    );
  }

  return (
    <span
      role="img"
      aria-label={ariaLabel}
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
}) {
  const { hooks, ...rest } = props;
  const game = hooks.useGame();
  const action = interaction ? game.interactions.find(interaction) : null;
  const submitProps = action ? action.getSubmitProps() : undefined;
  return (
    <DieInner
      {...rest}
      disabled={
        rest.disabled || (interaction ? !action?.getIsAvailable() : false)
      }
      submitProps={submitProps}
      playCue={() => game.feedback.play("dice.roll", "medium")}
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
  rollKey,
  interaction,
  onRoll,
  onToggleDie,
  size = "md",
  silent = false,
  className = "",
  ...props
}: DiceProps<G>) {
  const firstUnpinned = dice.findIndex((die) => !die.locked);
  return (
    <ul
      aria-label="Dice results"
      {...props}
      className={`db-dice ${className}`.trim()}
    >
      {dice.map((die, index) => (
        <li key={die.id}>
          <Die<G>
            value={die.value}
            label={die.label}
            sides={die.sides}
            rollKey={rollKey}
            locked={die.locked}
            selected={die.selected}
            size={size}
            silent={
              silent || index !== (firstUnpinned === -1 ? 0 : firstUnpinned)
            }
            renderFace={die.renderFace}
            interaction={onToggleDie ? undefined : interaction}
            onRoll={onToggleDie ? () => onToggleDie(die.id) : onRoll}
          />
        </li>
      ))}
    </ul>
  );
}
