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

describe("runtime mutable module state diagnostics", () => {
  test.each([
    [
      "module counter increment",
      "let count = 0;\nexport function dispatch() { count++; return count; }",
      2,
    ],
    [
      "module variable reassignment",
      "let lastPlayer = '';\nexport function dispatch(p: string) { lastPlayer = p; }",
      2,
    ],
    [
      "module destructuring assignment",
      "let a = 0;\nexport function f() { ({ a } = { a: 1 }); }",
      2,
    ],
    [
      "module Map.set",
      "const cache = new Map<string, number>();\nexport function f(k: string) { cache.set(k, 1); }",
      2,
    ],
    [
      "module Set.add",
      "const seen = new Set<string>();\nexport function f(k: string) { seen.add(k); }",
      2,
    ],
    [
      "module Array.push",
      "const history: number[] = [];\nexport function f(x: number) { history.push(x); }",
      2,
    ],
    [
      "module Array.sort",
      "const order = [3, 1, 2];\nexport function f() { return order.sort(); }",
      2,
    ],
    [
      "module object property write",
      "const cache: Record<string, number> = {};\nexport function f() { cache.x = 1; }",
      2,
    ],
    [
      "module object property delete",
      "const cache: Record<string, number> = { x: 1 };\nexport function f() { delete cache.x; }",
      2,
    ],
    [
      "nested module container mutation",
      "const cfg = { items: [] as number[] };\nexport function f() { cfg.items.push(1); }",
      2,
    ],
    [
      "module Map.get().push()",
      "const m = new Map<string, number[]>();\nexport function f() { m.get('a')?.push(1); }",
      2,
    ],
    [
      "imported container mutation",
      "import { cache } from './state';\nexport function f() { cache.set('a', 1); }",
      2,
    ],
    [
      "local alias of module Map",
      "const m = new Map<string, number>();\nexport function f() { const ref = m; ref.set('a', 1); }",
      2,
    ],
    [
      "destructured alias of module array",
      "const cfg = { list: [] as number[] };\nexport function f() { const { list } = cfg; list.push(1); }",
      2,
    ],
    [
      "Object.assign onto module object",
      "const obj = { a: 1 };\nexport function f() { Object.assign(obj, { a: 2 }); }",
      2,
    ],
    [
      "Reflect.set onto module object",
      "const obj = { a: 1 };\nexport function f() { Reflect.set(obj, 'a', 2); }",
      2,
    ],
    [
      "globalThis mutation",
      "export function f() {\n  (globalThis as Record<string, unknown>).leak = 1;\n}",
      2,
    ],
    [
      "class static property mutation",
      "class Counter { static n = 0; }\nexport function f() { Counter.n++; }",
      2,
    ],
    [
      "escaping factory closure counter",
      "export function make() { let n = 0;\n  return { dispatch() { return ++n; } }; }",
      2,
    ],
    [
      "escaping factory closure Map",
      "export function make() { const m = new Map<string, number>();\n  return { dispatch(k: string) { m.set(k, 1); } }; }",
      2,
    ],
    [
      "local helper called by an escaping closure",
      "export function make() { let n = 0;\n  function inc() { return ++n; }\n  return { dispatch() { return inc(); } }; }",
      2,
    ],
    [
      "chained local helpers called by an escaping closure",
      "export function make() { let n = 0;\n  const inc = () => ++n;\n  const step = () => inc();\n  return { dispatch() { return step(); } }; }",
      2,
    ],
  ])("rejects %s", (_label, source, expectedLine) => {
    const diagnostics = lintRuntimeDeterminism([file(source)]);
    expect(diagnostics).toEqual([
      expect.objectContaining({
        type: "file",
        file: "app/index.ts",
        line: expectedLine,
        severity: "error",
        code: "runtime_mutable_state",
      }),
    ]);
  });

  test("cannot be disabled by inline eslint comments", () => {
    const diagnostics = lintRuntimeDeterminism([
      file(
        "/* eslint-disable */\nlet count = 0;\nexport function f() { count++; }",
      ),
    ]);
    expect(diagnostics).toEqual([
      expect.objectContaining({
        code: "runtime_mutable_state",
        line: 3,
      }),
    ]);
  });

  test("allows immutable module lookup tables, top-level initialization, local helpers, and per-call state", () => {
    const diagnostics = lintRuntimeDeterminism([
      file(`
        export const suits = ["Hearts", "Diamonds", "Clubs", "Spades"] as const;
        const baseConfig = { a: 1, b: 2 };
        const categories = new Map<string, string>([["a", "Alpha"]]);
        const lookup = new Map<string, number>();
        for (const s of suits) lookup.set(s, s.length);

        export function make(fixedZones: string[]) {
          const fixed = new Set(fixedZones);
          return {
            isFixed(id: string) {
              return fixed.has(id);
            },
          };
        }

        export function evaluate(state: { count: number; items: string[] }, key: string) {
          state.count++;
          state.items.push(key);
          const category = categories.get(key);
          const filtered = suits.filter((s) => s.length > 5).sort();
          const copy = [...suits];
          copy.push("Hearts");
          const [...restCopy] = suits;
          restCopy.sort();
          const { ...objCopy } = baseConfig;
          objCopy.a = 99;
          const merged = Object.assign({}, { category }, { count: filtered.length });
          let sum = 0;
          const seen = new Set<string>();
          copy.forEach((s) => {
            sum += lookup.get(s) ?? 0;
            seen.add(s);
          });
          const actions: string[] = [];
          const add = (label: string) => {
            actions.push(label);
          };
          add(String(sum + seen.size + merged.count));
          return actions;
        }
      `),
    ]);
    expect(diagnostics).toEqual([]);
  });
});
