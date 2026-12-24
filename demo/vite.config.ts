import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

export default defineConfig({
  plugins: [react()],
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
      },
    },
  },
});
