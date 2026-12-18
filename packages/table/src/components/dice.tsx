import type { ActionProps, InteractionKey } from "@dreamboard-games/sdk";
import { useReducedMotion } from "motion/react";
import {
  useContext,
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
// Contact keyframes of db-die-arc, in fractions of the full animation.
const CONTACTS = [0.36, 0.576, 0.7056, 0.78336] as const;

function isD6Face(value: DieDisplay["value"]): value is number {
  return (
    typeof value === "number" &&
    Number.isInteger(value) &&
    value >= 1 &&
    value <= 6
  );
}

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

function D6Face({
  value,
  variant,
}: {
  value: DieDisplay["value"];
  variant: DieVariant;
}) {
  if (variant === "classic") return <DieSilhouette sides={6} value={value} />;
  return (
    <span className="db-die-bevel-shell" aria-hidden="true">
      <span className="db-die-bevel-face">
        {isD6Face(value) ? (
          <TactileD6Pips value={value} />
        ) : (
          <span className="db-die-text">{value ?? "d6"}</span>
        )}
      </span>
    </span>
  );
}

// Put the result in front and the previous face at the launch angle.
// Opposite faces sum to seven. A full turn keeps a repeated result rolling.
function RollingD6({
  from,
  to,
  variant,
  direction,
}: {
  from: number;
  to: number;
  variant: DieVariant;
  direction: number;
}) {
  const adjacent = from !== to && from !== 7 - to;
  const leading = adjacent ? from : to === 1 || to === 6 ? 2 : 1;
  const top = direction === 1 ? leading : 7 - leading;
  // Each opposite pair contributes one of 1, 2, 3. Use the remaining pair.
  const side = 6 - Math.min(to, 7 - to) - Math.min(top, 7 - top);
  const degrees = adjacent ? 450 : from === to ? 360 : 540;
  const faces = [to, 7 - to, top, 7 - top, side, 7 - side];
  const style = {
    "--db-die-start": `${-direction * degrees}deg`,
  } as CSSProperties;
  // Keep the rounded core in its own 3D context. WebKit can otherwise
  // paint an intersecting inner plane over the pips during a turn.
  return (
    <>
      <span className="db-die-core" aria-hidden="true" style={style}>
        {faces.map((_, index) => (
          <span key={index} />
        ))}
      </span>
      <span className="db-die-cube" aria-hidden="true" style={style}>
        {faces.map((face, index) => (
          <span key={index} className="db-die-face">
            <D6Face value={face} variant={variant} />
          </span>
        ))}
      </span>
    </>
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
function d6Toss(rollKey: string | number, index: number, tactile: boolean) {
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
      <path className="db-die-facet" d="M7 35 Q7 41 13 41 H35 Q41 41 41 35" />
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
  playCue?: TableModel<unknown>["feedback"]["playDiceRoll"];
  submitProps?: ActionProps;
}) {
  const reduced = useReducedMotion();
  const d6 = sides === 6 && !renderFace;
  const tactile = d6 && variant === "tactile";
  const cube = tactile || (d6 && isD6Face(value));
  const { height, axisY, duration } =
    cube && rollKey !== undefined
      ? d6Toss(rollKey, staggerIndex, tactile)
      : { height: 0.44, axisY: 0, duration: ROLL_SETTLE_MS };
  const delay = Math.min(staggerIndex, 4) * (tactile ? 36 : 18);
  const seed = rollKey === undefined ? 0 : hashRollSeed(rollKey, sides);
  const [tumbleFace, setTumbleFace] = useState<number | null>(null);
  const idleFace = (staggerIndex % 6) + 1;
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
    if (cube) {
      setTumbleFace(isD6Face(previous) ? previous : idleFace);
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
    rollKey,
    value,
    locked,
    sides,
    silent,
    reduced,
    cube,
    duration,
    delay,
    staggerIndex,
    idleFace,
    seed,
  ]);

  const rolling = tumbleFace !== null;
  const displayValue = cube ? value : (tumbleFace ?? value);
  const ariaLabel =
    value === null ? `${label}: ready (d${sides})` : `${label}: ${value}`;
  const isInteractive = Boolean(submitProps || onRoll);
  const isDisabled = Boolean(disabled || (submitProps && submitProps.disabled));
  const face = renderFace ? (
    renderFace(displayValue, { rolling, locked, sides })
  ) : tactile ? (
    <D6Face value={value} variant={variant} />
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
      "--db-die-duration": `${duration}ms`,
      "--db-die-delay": `${delay}ms`,
      "--db-die-direction": direction,
      "--db-die-axis-y": axisY,
      "--db-die-drift": `${(seed % 2 ? 1 : -1) * (tactile ? 24 : 16)}%`,
      "--db-die-height": `${-100 * height}%`,
    } as CSSProperties;
    animatedFace = (
      <span key={rollKey} className="db-die-cube-stage" style={style}>
        <span className="db-die-shadow" aria-hidden="true" />
        {cube && (
          <span className="db-die-rest" aria-hidden="true">
            {animatedFace}
          </span>
        )}
        <span className="db-die-cube-hop">
          {cube ? (
            <RollingD6
              from={tumbleFace}
              to={isD6Face(value) ? value : idleFace}
              variant={variant}
              direction={direction}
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
  className = "",
  ...props
}: DiceProps<G>) {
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
            silent={silent}
            renderFace={die.renderFace}
            interaction={onToggleDie ? undefined : interaction}
            onRoll={onToggleDie ? () => onToggleDie(die.id) : onRoll}
          />
        </li>
      ))}
    </ul>
  );
}
