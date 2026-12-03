import { copyFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import tailwind from "@tailwindcss/vite";
import { build } from "vite";

const root = fileURLToPath(new URL("..", import.meta.url));
// Scan package-owned controls at publish time. Authoring hosts need only import the plain stylesheet.
await build({
  root,
  configFile: false,
  plugins: [tailwind()],
  build: {
    outDir: "dist",
    emptyOutDir: false,
    rollupOptions: {
      input: "src/styles/styles.css",
      output: { assetFileNames: "styles.css" },
    },
  },
});
await copyFile(
  new URL("../src/free-play.css", import.meta.url),
  new URL("../dist/free-play.css", import.meta.url),
);
await copyFile(
  new URL("../src/styles/table-surface.css", import.meta.url),
  new URL("../dist/surface.css", import.meta.url),
);
