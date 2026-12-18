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

export function DiePips({
  value,
  tactile,
}: {
  value: number;
  tactile: boolean;
}) {
  const one = tactile && value === 1;
  return D6_PIPS[value].map(([x, y], i) => (
    <circle
      key={i}
      className={one ? "db-die-pip db-die-pip-one" : "db-die-pip"}
      cx={x - 24}
      cy={y - 24}
      r={one ? 5.2 : tactile ? 3.9 : 3.4}
    />
  ));
}
