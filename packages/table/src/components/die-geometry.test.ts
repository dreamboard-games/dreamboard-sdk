import { expect, test } from "vitest";
import { faceValues, projectDie, contacts } from "./die-geometry";

test.each([4, 6, 8, 10, 12, 20])(
  "d%i starts and ends face-on with a single closed silhouette throughout the toss",
  (sides) => {
    for (const direction of [-1, 1]) {
      const rest = projectDie(sides, 0, direction, 0.8, 1, false);
      const launches = new Set<number>();
      for (let from = 1; from <= sides; from++) {
        for (let to = 1; to <= sides; to++) {
          const faces = faceValues(sides, from, to, direction);
          expect(faces[0]).toBe(to);
          expect(new Set(faces).size).toBe(sides);
          launches.add(faces.indexOf(from));
        }
      }
      for (const index of launches) {
        const pose = (t: number) =>
          projectDie(sides, index, direction, 0.8, t, false);
        expect(pose(0).faces[index]?.labelOpacity).toBe(1);
        expect(pose(1)).toEqual(rest);
        for (const t of [0, 0.09, 0.18, 0.27, ...contacts, 0.91, 1]) {
          const frame = pose(t);
          expect(frame.path).toMatch(/^M[^M]+Z$/);
          expect(JSON.stringify(frame)).not.toMatch(/NaN|Infinity/);
          expect(frame.faces.some(Boolean)).toBe(true);
        }
      }
    }
  },
);
