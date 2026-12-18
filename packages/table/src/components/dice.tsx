import type { ActionProps, InteractionKey } from "@dreamboard-games/sdk";
import { motion, useReducedMotion } from "motion/react";
import {
  useContext,
  useEffect,
  useRef,
  useState,
  type ComponentProps,
  type CSSProperties,
  type ReactNode,
} from "react";
import { RuntimeContext } from "../runtime";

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
  /** Visual style: `"classic"` polyhedral silhouette or `"tactile"` sculpted 3D-tumble tabletop d6. */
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

const ROLL_FRAME_OFFSETS_MS = [65, 140, 230, 340] as const;
const ROLL_SETTLE_MS = 460;
const TACTILE_ROLL_SETTLE_MS = 740;

const TACTILE_FACE_ROTATIONS: Readonly<Record<number, string>> = {
  1: "rotateX(0deg) rotateY(0deg)",
  2: "rotateX(-90deg) rotateY(0deg)",
  3: "rotateX(0deg) rotateY(-90deg)",
  4: "rotateX(0deg) rotateY(90deg)",
  5: "rotateX(90deg) rotateY(0deg)",
  6: "rotateX(0deg) rotateY(180deg)",
};

const TACTILE_CUBE_FACES = [
  { face: 1, className: "db-die-f1" },
  { face: 2, className: "db-die-f2" },
  { face: 3, className: "db-die-f3" },
  { face: 4, className: "db-die-f4" },
  { face: 5, className: "db-die-f5" },
  { face: 6, className: "db-die-f6" },
] as const;

function TactileD6Pips({ value }: { value: number }) {
  const pips = D6_PIPS[value] ?? D6_PIPS[1];
  return (
    <svg
      viewBox="0 0 48 48"
      className="db-die-pips-svg"
      data-die-shape="d6"
      aria-hidden="true"
    >
      {pips.map(([cx, cy], idx) => (
        <circle
          key={idx}
          className={value === 1 ? "db-die-pip db-die-pip-one" : "db-die-pip"}
          cx={cx}
          cy={cy}
          r={value === 1 ? 5.2 : 3.9}
        />
      ))}
    </svg>
  );
}

function TactileD6Face({
  value,
  rolling,
  spinVariant,
  staggerIndex,
}: {
  value: string | number | null;
  rolling: boolean;
  spinVariant: "a" | "b";
  staggerIndex: number;
}) {
  const numericValue =
    typeof value === "number" &&
    Number.isInteger(value) &&
    value >= 1 &&
    value <= 6
      ? value
      : null;

  if (rolling) {
    const displayFace = numericValue ?? (staggerIndex % 6) + 1;
    const endRotation =
      TACTILE_FACE_ROTATIONS[displayFace] ?? TACTILE_FACE_ROTATIONS[1];
    const cubeStyle = {
      "--db-die-end": endRotation,
      "--db-die-delay": `${staggerIndex * 55}ms`,
    } as CSSProperties;
    return (
      <span
        className="db-die-cube-stage"
        data-spin={spinVariant}
        style={cubeStyle}
        aria-hidden="true"
      >
        <span className="db-die-shadow" />
        <span className="db-die-cube-hop">
          <span className="db-die-cube">
            {TACTILE_CUBE_FACES.map(({ face, className }) => (
              <span key={face} className={`db-die-face ${className}`}>
                <TactileD6Pips value={face} />
              </span>
            ))}
          </span>
        </span>
      </span>
    );
  }

  return (
    <span className="db-die-bevel-shell" aria-hidden="true">
      <span className="db-die-bevel-face">
        {numericValue !== null ? (
          <TactileD6Pips value={numericValue} />
        ) : (
          <span className="db-die-text">{value ?? "d6"}</span>
        )}
      </span>
    </span>
  );
}

function hashRollSeed(rollKey: string | number, sides: number): number {
  const text = `${rollKey}:${sides}`;
  let hash = 2166136261;
  for (let i = 0; i < text.length; i++) {
    hash ^= text.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return hash >>> 0;
}

export function DieSilhouette({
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
  const useTactileCube = variant === "tactile" && sides === 6 && !renderFace;
  const [tumbleFace, setTumbleFace] = useState<number | null>(null);
  const [tactileRolling, setTactileRolling] = useState(false);
  const [spinVariant, setSpinVariant] = useState<"a" | "b">(
    staggerIndex % 2 === 0 ? "a" : "b",
  );
  const lastRollKey = useRef<string | number | undefined>(rollKey);
  const playCueRef = useRef(playCue);
  playCueRef.current = playCue;

  useEffect(() => {
    const shouldRoll =
      rollKey !== undefined &&
      rollKey !== lastRollKey.current &&
      value !== null &&
      !locked;
    if (rollKey !== undefined) lastRollKey.current = rollKey;
    if (shouldRoll && !silent) playCueRef.current?.();
    if (!shouldRoll || reduced) {
      setTumbleFace(null);
      setTactileRolling(false);
      return;
    }

    if (useTactileCube) {
      setTumbleFace(null);
      setSpinVariant((prev) => (prev === "a" ? "b" : "a"));
      setTactileRolling(true);
      const timer = setTimeout(
        () => setTactileRolling(false),
        TACTILE_ROLL_SETTLE_MS + staggerIndex * 55,
      );
      return () => clearTimeout(timer);
    }

    const seed = hashRollSeed(rollKey, sides);
    const numericSides = Math.max(2, Math.floor(sides));
    const faceAt = (index: number) =>
      ((seed + index * 7 + 1) % numericSides) + 1;
    setTumbleFace(faceAt(0));
    const timers = ROLL_FRAME_OFFSETS_MS.map((offset, index) =>
      setTimeout(() => setTumbleFace(faceAt(index + 1)), offset),
    );
    timers.push(setTimeout(() => setTumbleFace(null), ROLL_SETTLE_MS));
    return () => {
      for (const timer of timers) clearTimeout(timer);
    };
  }, [
    rollKey,
    value,
    locked,
    sides,
    silent,
    reduced,
    useTactileCube,
    staggerIndex,
  ]);

  const rolling = useTactileCube ? tactileRolling : tumbleFace !== null;
  const displayValue = tumbleFace ?? value;
  const ariaLabel =
    value === null ? `${label}: ready (d${sides})` : `${label}: ${value}`;
  const isInteractive = Boolean(submitProps || onRoll);
  const isDisabled = Boolean(disabled || (submitProps && submitProps.disabled));
  const face = renderFace ? (
    renderFace(displayValue, { rolling, locked, sides })
  ) : useTactileCube ? (
    <TactileD6Face
      value={value}
      rolling={rolling}
      spinVariant={spinVariant}
      staggerIndex={staggerIndex}
    />
  ) : (
    <DieSilhouette sides={sides} value={displayValue} />
  );

  const animatedFace = useTactileCube ? (
    face
  ) : (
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
    "data-die-variant": variant,
    "data-rolling": rolling || undefined,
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
  variant = "classic",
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
            variant={die.variant ?? variant}
            rollKey={rollKey}
            locked={die.locked}
            selected={die.selected}
            spent={die.spent}
            active={die.active}
            staggerIndex={index}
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
