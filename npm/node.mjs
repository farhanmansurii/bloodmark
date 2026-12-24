/** The same as in the browser, and `loadEngine()` without a source finds the engine in this package. */

import { readFile } from "node:fs/promises";
import { loadEngine as load } from "./dist/index.js";

export * from "./dist/index.js";
export const loadEngine = async (source) => {
  const file = source ?? new URL("./dist/engine.wasm", import.meta.url);
  return load(file instanceof URL && file.protocol === "file:" ? await readFile(file) : file);
};
