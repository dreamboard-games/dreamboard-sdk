import { describe, expect, test } from "vitest";
import { lintRuntimeDeterminism } from "../src/runtime-determinism.js";
import type { FileInfo } from "../src/source-types.js";

function file(content: string, path = "app/index.ts"): FileInfo {
  return {
    path,
    content,
    size: Buffer.byteLength(content),
  };
}

describe("runtime determinism diagnostics", () => {
  test.each([
    "Math.random()",
    "Date.now()",
    "performance.now()",
    "crypto.randomUUID()",
    "crypto.getRandomValues(new Uint8Array(8))",
    "new Date()",
    "Date()",
    "Math['random']()",
    "Date(123)",
  ])("reports actionable source locations for %s", (expression) => {
    expect(
      lintRuntimeDeterminism([
        file(`export const previous = 1;\n${expression};`),
      ]),
    ).toEqual([
      expect.objectContaining({
        type: "file",
        file: "app/index.ts",
        line: 2,
        column: 1,
        severity: "error",
        code: "runtime_nondeterminism",
        message: expect.stringContaining("seeded game state"),
      }),
    ]);
  });

  test("allows seeded state, explicit dates and TypeScript/TSX syntax", () => {
    expect(
      lintRuntimeDeterminism([
        file(
          `
      type State = { seed: number; timestamp: number };
      export const next = (state: State) => ({ seed: (state.seed * 1664525 + 1013904223) >>> 0, date: new Date(state.timestamp) });
      export const literal = <span>Math.random() is text</span>;
      // Date.now() is only a comment.
    `,
          "app/index.tsx",
        ),
      ]),
    ).toEqual([]);
  });

  test("does not scan UI, tests, declarations or non-TypeScript support files", () => {
    expect(
      lintRuntimeDeterminism(
        [
          "ui/index.tsx",
          "test/game.test.ts",
          "vitest.config.ts",
          "app/types.d.ts",
          "README.md",
        ].map((path) => file("Math.random()", path)),
      ),
    ).toEqual([]);
  });

  test("authored inline directives cannot disable checks", () => {
    const diagnostics = lintRuntimeDeterminism([
      file("/* eslint-disable */\nMath.random();"),
    ]);
    expect(diagnostics).toHaveLength(1);
    expect(diagnostics[0]).toMatchObject({
      code: "runtime_nondeterminism",
      line: 2,
    });
  });
});
