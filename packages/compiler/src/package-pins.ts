import { DREAMBOARD_SDK_VERSION } from "@dreamboard-games/sdk";
import { z } from "zod";
import { SourceValidationError } from "./source-validation-error.js";

const dependencies = z.record(z.string(), z.string()).optional();
const manifestSchema = z.object({
  dependencies,
  devDependencies: dependencies,
  optionalDependencies: dependencies,
});
const compilerPackages = [
  "@dreamboard-games/sdk",
  "@dreamboard-games/table",
  "@dreamboard-games/compiler",
];

/** Managed workspaces may omit packages. Explicit pins select one compiler package set. */
export function validateCompilerPackagePins(value: unknown): void {
  const manifest = manifestSchema.safeParse(value);
  if (!manifest.success)
    throw new SourceValidationError(
      "INVALID_PACKAGE",
      `Invalid package.json: ${manifest.error.message}`,
      { path: "package.json" },
    );
  for (const group of Object.values(manifest.data)) {
    for (const name of compilerPackages) {
      const version = group?.[name];
      if (version !== undefined && version !== DREAMBOARD_SDK_VERSION) {
        throw new SourceValidationError(
          "SDK_VERSION_MISMATCH",
          `Project ${name} must be pinned to the compiler version ${DREAMBOARD_SDK_VERSION}; received ${version}.`,
          { path: "package.json" },
        );
      }
    }
  }
}
