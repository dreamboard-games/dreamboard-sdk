import { defineConfig } from "tsup";
export default defineConfig((options) => ({
  entry: ["src/index.tsx"],
  target: "es2022",
  format: ["esm"],
  dts: { compilerOptions: { ignoreDeprecations: "6.0" } },
  clean: !options.watch,
  splitting: true,
}));
