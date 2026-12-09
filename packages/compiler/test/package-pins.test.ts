import { DREAMBOARD_SDK_VERSION } from "@dreamboard-games/sdk";
import { expect, test } from "vitest";
import {
  compileErrorDiagnostic,
  validateCompilerPackagePins,
} from "../src/index.js";

const packages = [
  "@dreamboard-games/sdk",
  "@dreamboard-games/table",
  "@dreamboard-games/compiler",
];
test("accepts managed dependencies and exact package-set pins", () => {
  expect(() => validateCompilerPackagePins({})).not.toThrow();
  expect(() =>
    validateCompilerPackagePins({
      dependencies: Object.fromEntries(
        packages.map((name) => [name, DREAMBOARD_SDK_VERSION]),
      ),
      devDependencies: { vitest: "*" },
    }),
  ).not.toThrow();
});
test.each(["dependencies", "devDependencies", "optionalDependencies"])(
  "checks every authored compiler package in %s",
  (group) => {
    for (const name of packages) {
      const check = () =>
        validateCompilerPackagePins({
          [group]: { [name]: "^" + DREAMBOARD_SDK_VERSION },
        });
      expect(check).toThrow(
        expect.objectContaining({
          code: "SDK_VERSION_MISMATCH",
          details: { path: "package.json" },
        }),
      );
      try {
        check();
      } catch (error) {
        expect(compileErrorDiagnostic(error)).toMatchObject({
          category: "source_validation",
          context: { file: "package.json" },
          message: expect.stringContaining(name),
        });
      }
    }
  },
);
