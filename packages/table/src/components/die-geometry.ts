// Orthographic projection keeps incident faces on exactly the same edge, even
// when the die is a 30px drag preview inside a transformed table.
type Point = [number, number, number];
const front: Point = [0, 0, 1];
const right: Point = [1, 0, 0];
const down: Point = [0, 1, 0];
const radians = Math.PI / 180;

function dot(a: Point, b: Point) {
  return a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
}
function unit([x, y, z]: Point): Point {
  const length = Math.hypot(x, y, z);
  return [x / length, y / length, z / length];
}
function rotate([x, y, z]: Point, degrees: number) {
  const c = Math.cos(degrees * radians);
  const s = Math.sin(degrees * radians);
  return (p: Point): Point => {
    const d = (1 - c) * (p[0] * x + p[1] * y + p[2] * z);
    return [
      p[0] * c + d * x + s * (y * p[2] - z * p[1]),
      p[1] * c + d * y + s * (z * p[0] - x * p[2]),
      p[2] * c + d * z + s * (x * p[1] - y * p[0]),
    ];
  };
}

function center(vertices: Point[]): Point {
  return vertices.reduce<Point>(
    (a, p) => [
      a[0] + p[0] / vertices.length,
      a[1] + p[1] / vertices.length,
      a[2] + p[2] / vertices.length,
    ],
    [0, 0, 0],
  );
}

function ring(count: number, z: number, offset = 0): Point[] {
  return Array.from({ length: count }, (_, i) => {
    const a = ((i + offset) * 2 * Math.PI) / count;
    return [Math.sin(a), -Math.cos(a), z];
  });
}

// The two five-point rings of an icosahedron also give its dual, the d12.
function icosahedron() {
  const points: Point[] = [
    [0, 0, Math.sqrt(1.25)],
    ...ring(5, 0.5),
    ...ring(5, -0.5, 0.5),
    [0, 0, -Math.sqrt(1.25)],
  ];
  const faces: number[][] = [];
  for (let i = 0; i < 5; i++) {
    const a = 1 + i,
      b = 1 + ((i + 1) % 5);
    faces.push([0, a, b], [a, b, a + 5], [b, a + 5, b + 5], [11, a + 5, b + 5]);
  }
  return { points, faces };
}

function mesh(sides: number): { points: Point[]; faces: number[][] } {
  switch (sides) {
    case 4:
      return {
        points: [...ring(3, Math.sqrt(1 / 8)), [0, 0, -Math.sqrt(9 / 8)]],
        faces: [
          [0, 1, 2],
          [0, 1, 3],
          [1, 2, 3],
          [2, 0, 3],
        ],
      };
    case 6:
      return {
        points: [
          [-1, -1, 1],
          [1, -1, 1],
          [1, 1, 1],
          [-1, 1, 1],
          [-1, -1, -1],
          [1, -1, -1],
          [1, 1, -1],
          [-1, 1, -1],
        ],
        faces: [
          [0, 1, 2, 3],
          [4, 5, 6, 7],
          [0, 1, 5, 4],
          [2, 3, 7, 6],
          [1, 2, 6, 5],
          [0, 3, 7, 4],
        ],
      };
    case 8: {
      const points: Point[] = [[0, 0, 1], ...ring(4, 0), [0, 0, -1]];
      const faces = points.slice(1, 5).flatMap((_, i) => [
        [0, i + 1, ((i + 1) % 4) + 1],
        [5, i + 1, ((i + 1) % 4) + 1],
      ]);
      return { points, faces };
    }
    case 10: {
      // A pentagonal trapezohedron. The ring heights keep all four
      // vertices of each kite in the same plane.
      const h = 1.22;
      const dz = h * Math.tan(Math.PI / 10) ** 2;
      const points = ring(10, 0);
      const faces = points.map((p, i) => {
        p[2] = i % 2 ? dz : -dz;
        return [i % 2 ? 11 : 10, (i + 9) % 10, i, (i + 1) % 10];
      });
      points.push([0, 0, h], [0, 0, -h]);
      return { points, faces };
    }
    case 12: {
      const ico = icosahedron();
      const points = ico.faces.map((f) => center(f.map((i) => ico.points[i])));
      const faces = [
        [0, 4, 8, 12, 16],
        [3, 7, 11, 15, 19],
      ];
      for (let i = 0; i < 20; i += 4) {
        const prev = (i + 16) % 20;
        faces.push(
          [i, i + 1, prev + 2, prev + 1, prev],
          [i + 1, i + 2, i + 3, prev + 3, prev + 2],
        );
      }
      return { points, faces };
    }
    default:
      return icosahedron();
  }
}

export function isStandardDie(sides: number) {
  return [4, 6, 8, 10, 12, 20].includes(sides);
}

function faceNormal([a, b, c]: Point[]): Point {
  const x = b[0] - a[0],
    y = b[1] - a[1],
    z = b[2] - a[2];
  const u = c[0] - a[0],
    v = c[1] - a[1],
    w = c[2] - a[2];
  const n = unit([y * w - z * v, z * u - x * w, x * v - y * u]);
  return dot(n, a) > 0 ? n : [-n[0], -n[1], -n[2]];
}

function shape(sides: number) {
  const { points, faces } = mesh(sides);
  // Align the result with the viewer and point its first vertex up.
  const first = faces[0].map((i) => points[i]);
  const n = faceNormal(first);
  const [x, y, z] = first[0],
    dist = dot(first[0], n);
  const d = unit([dist * n[0] - x, dist * n[1] - y, dist * n[2] - z]);
  const r: Point = [
    d[1] * n[2] - d[2] * n[1],
    d[2] * n[0] - d[0] * n[2],
    d[0] * n[1] - d[1] * n[0],
  ];
  const scale =
    sides === 6
      ? 20.5
      : (sides === 4 ? 25.5 : 22) /
        Math.max(...points.map((p) => Math.hypot(...p)));
  const vertices = points.map((p): Point =>
    sides === 6
      ? [scale * p[0], scale * p[1], scale * p[2]]
      : [scale * dot(p, r), scale * dot(p, d), scale * dot(p, n)],
  );
  const planes = faces.map((indices) => {
    const corners = indices.map((i) => vertices[i]);
    const origin = center(corners);
    const [x, y, z] = faceNormal(corners);
    const normal: Point = [x, y, z];
    const axis: Point = Math.abs(z) > 0.99999 ? right : unit([-y, x, 0]);
    const angle = Math.acos(Math.min(1, Math.max(-1, z))) / radians;
    // Put a vertex at twelve o'clock on each numbered face. For a d10
    // only the long tip of a kite can point up. The d6 uses square pips.
    const [px, py] = rotate(axis, -angle)(corners[0]);
    const step = sides === 10 ? 360 : 360 / indices.length;
    const bearing = Math.atan2(px, -py) / radians;
    const twist = sides === 6 ? 0 : bearing - step * Math.round(bearing / step);
    const orient = rotate(axis, angle),
      inPlane = rotate(front, twist);
    return {
      indices,
      origin,
      normal,
      axis,
      angle,
      twist,
      u: orient(inPlane(right)),
      v: orient(inPlane(down)),
    };
  });
  // Keep opposite pairs together so their labels always sum to sides + 1.
  const ordered: typeof planes = [];
  while (planes.length) {
    const a = planes.shift()!;
    ordered.push(a);
    const opposite = planes.findIndex(
      (b) => dot(a.normal, b.normal) < -0.99999,
    );
    if (opposite >= 0) ordered.push(...planes.splice(opposite, 1));
  }
  // Inset by the inradius before rounding. The entire curved outline
  // then lies inside the shaded faces, including along grazing edges.
  const inradius = dot(ordered[0].normal, ordered[0].origin);
  const radius = sides === 6 ? 6.5 : sides === 4 ? 1.25 : 1.8;
  const size = sides === 8 || sides === 10 ? 1.14 : 1;
  return {
    vertices,
    planes: ordered,
    inset: 1 - radius / inradius,
    radius,
    size,
  };
}

const shapes = new Map<number, ReturnType<typeof shape>>();
function dieShape(sides: number) {
  if (!shapes.has(sides)) shapes.set(sides, shape(sides));
  return shapes.get(sides)!;
}

export function faceValues(
  sides: number,
  from: number,
  to: number,
  direction: number,
) {
  if (sides === 4) return [to, ...[1, 2, 3, 4].filter((v) => v !== to)];
  const values = [to, sides + 1 - to];
  if (!values.includes(from)) {
    const leading = direction === 1 ? from : sides + 1 - from;
    values.push(leading, sides + 1 - leading);
  }
  for (let i = 1; i <= sides / 2; i++)
    if (!values.includes(i)) values.push(i, sides + 1 - i);
  return values;
}

export const contacts = [0.36, 0.576, 0.7056, 0.78336] as const;

// Pitch, yaw and roll change velocity on each contact. The final three
// reversals are a rock on the table, not additional airborne impacts.
const turns = [
  [0, 0, 0, 0],
  [contacts[0], -145, -10, -7],
  [contacts[1], -34, 32, 9],
  [contacts[2], 8, -13, -6],
  [contacts[3], -5, 7, 3.8],
  [0.855, 2, -3, -1.8],
  [0.91, -0.7, 1, 0.6],
  [0.97, 0, 0, 0],
];

function orientation(
  time: number,
  launch: ReturnType<typeof shape>["planes"][number],
  direction: number,
  axisY: number,
) {
  const t = Math.min(time, 0.97);
  const i = turns.findIndex(([end], index) => index > 0 && t <= end);
  const a = turns[i - 1],
    b = turns[i];
  const f = (t - a[0]) / (b[0] - a[0]);
  const k = i <= 4 ? f : i === 6 ? f * f * (3 - 2 * f) : 1 - (1 - f) ** 2;
  const angle = (index: number) =>
    direction * (a[index] + (b[index] - a[index]) * k);
  const remaining = Math.max(0, 1 - t / contacts[0]);
  const start = rotate(
    launch.axis,
    -launch.angle * remaining * (launch.angle === 180 ? direction : 1),
  );
  const upright = rotate(front, -launch.twist * remaining);
  const pitch = rotate(right, angle(1)),
    yaw = rotate(down, angle(2)),
    roll = rotate(front, angle(3));
  const spin = rotate(unit([1, axisY, 0]), -360 * direction * remaining);
  return (p: Point) => spin(roll(yaw(pitch(upright(start(p))))));
}

// After the first flight, orientation depends only on the impact and
// direction. Put the lowest corner of a pointed die on its resting plane
// at each hit. The round bevel adds the same radius in both positions.
export function contactOffsets(
  sides: number,
  direction: number,
  tactile: boolean,
) {
  const { vertices, planes, inset, size } = dieShape(sides);
  const rest = Math.max(...vertices.map((p) => p[1]));
  const scale = (inset * size * (tactile ? 1.14 : 1) * 100) / 48;
  const [a, b, c, d] = contacts.map((time) => {
    const pose = orientation(time, planes[0], direction, 0);
    const bottom = Math.max(...vertices.map((p) => pose(p)[1]));
    return (rest - bottom) * scale;
  });
  return {
    "--db-hit-1": a + "%",
    "--db-hit-2": b + "%",
    "--db-hit-3": c + "%",
    "--db-hit-4": d + "%",
  };
}

// Round the *outside* of the projected solid once. A radius swept around
// the convex hull gives a continuous bevel even as a face turns edge-on.
function outline(vertices: Point[], scale: number, radius: number) {
  const sorted = [...vertices].sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  const chain = () => {
    const result: Point[] = [];
    for (const p of sorted) {
      while (result.length > 1) {
        const a = result[result.length - 2],
          b = result[result.length - 1];
        if (
          (b[0] - a[0]) * (p[1] - a[1]) - (b[1] - a[1]) * (p[0] - a[0]) >
          1e-6
        )
          break;
        result.pop();
      }
      result.push(p);
    }
    result.pop();
    return result;
  };
  const hull = chain();
  sorted.reverse();
  hull.push(...chain());
  const edges = hull.map(([x, y], i) => {
    const [x2, y2] = hull[(i + 1) % hull.length];
    const k = radius / Math.hypot(x2 - x, y2 - y);
    const offset = (u: number, v: number) =>
      pair(u * scale + (y2 - y) * k, v * scale - (x2 - x) * k);
    return [offset(x, y), offset(x2, y2)];
  });
  const arc = "A" + radius + " " + radius + " 0 0 1 ";
  return (
    "M" + edges.map((e) => e.join("L")).join(arc) + arc + edges[0][0] + "Z"
  );
}

function pair(x: number, y: number) {
  return x.toFixed(3) + " " + y.toFixed(3);
}

const numberSizes: Readonly<Record<number, number>> = {
  4: 1.12,
  8: 0.91,
  10: 0.64,
  12: 0.72,
  20: 0.49,
};

export function projectDie(
  sides: number,
  launchIndex: number,
  direction: number,
  axisY: number,
  time: number,
  tactile: boolean,
) {
  const { vertices, planes, inset, radius, size } = dieShape(sides);
  const transform = orientation(time, planes[launchIndex], direction, axisY);
  const points = vertices.map(transform);
  const path = outline(points, inset, radius);
  const flight = Math.min(1, time / 0.095, Math.max(0, (0.75 - time) / 0.19));
  // Keep small numbers within the triangular and kite faces in flight.
  // At rest the result expands into the space freed by the other labels.
  const flightSize = numberSizes[sides] ?? 1;
  const restingSize = sides === 4 ? 1.18 : sides === 10 ? 0.94 : 1;
  const labelScale =
    sides === 6
      ? tactile
        ? 0.76
        : 1
      : restingSize + (flightSize - restingSize) * flight;
  const faces = planes.map(({ indices, origin, normal, u, v }, i) => {
    const [nx, ny, nz] = transform(normal);
    if (nz <= 0.0001) return null;
    const [x, y] = transform(origin);
    const a = transform(u),
      b = transform(v);
    const labelOpacity =
      sides === 6 || i === (time < contacts[0] ? launchIndex : 0) ? 1 : flight;
    const matrix =
      "matrix(" +
      pair(a[0] * labelScale, a[1] * labelScale) +
      " " +
      pair(b[0] * labelScale, b[1] * labelScale) +
      " " +
      pair(x, y) +
      ")";
    return {
      path:
        "M" +
        indices.map((j) => pair(points[j][0], points[j][1])).join("L") +
        "Z",
      shade: Math.max(0, (1 - nz) * 0.31 + nx * 0.066 + ny * 0.115),
      matrix,
      labelOpacity: labelOpacity * Math.min(1, nz * 4),
    };
  });
  return { path, faces, size: tactile ? size * 1.14 : size };
}
