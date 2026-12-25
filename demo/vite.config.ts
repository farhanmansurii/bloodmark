import { createHash } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { defineConfig, type Plugin } from "vite";
import react from "@vitejs/plugin-react";
import { formats, inputs } from "./formats";

/**
 * Puts the engine into `assets/` too, with a hash in its name, so a browser keeps it and a page can never get the engine of another release.
 * Pages find it through `VITE_ENGINE`. The npm package (`--mode npm`) has its own engine and keeps the plain name.
 */
function engine(): Plugin {
  const file = fileURLToPath(new URL("public/engine.wasm", import.meta.url));
  let bytes: Buffer | undefined, name = "engine.wasm";
  return {
    name: "engine",
    config(_, { command, mode }) {
      if (command === "build" && mode !== "npm" && existsSync(file)) {
        bytes = readFileSync(file);
        name = `assets/engine-${createHash("sha256").update(bytes).digest("hex").slice(0, 12)}.wasm`;
      }
      return { define: { "import.meta.env.VITE_ENGINE": JSON.stringify(name) } };
    },
    generateBundle() {
      if (bytes) this.emitFile({ type: "asset", fileName: name, source: bytes });
    },
  };
}

export default defineConfig({
  plugins: [react(), formats(), engine()],
  base: "./",
  build: {
    outDir: "dist",
    // The editor waits for its document at the top level of a module.
    target: "es2022",
    assetsInlineLimit: 0,
    rollupOptions: {
      input: {
        landing: "index.html",
        playground: "playground.html",
        editor: "editor.html",
        docs: "docs.html",
        tools: "tools.html",
        ...inputs,
      },
    },
  },
});
