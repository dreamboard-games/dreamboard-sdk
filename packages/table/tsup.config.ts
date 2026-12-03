import { defineConfig } from "tsup";

export default defineConfig((options) => ({
  // Separate entries keep the manual reducer usable in a runtime without React.
  entry: [
    "src/index.tsx",
    "src/free-play.ts",
    "src/free-play-ui.tsx",
    "src/free-play-tools.ts",
  ],
  target: "es2022",
  format: ["esm"],
  dts: { compilerOptions: { ignoreDeprecations: "6.0" } },
  clean: !options.watch,
  splitting: true,
}));
