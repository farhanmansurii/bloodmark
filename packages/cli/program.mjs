/** Finds the native program. */

import { accessSync, constants, existsSync, readFileSync } from "node:fs";
import { delimiter, join } from "node:path";

// npm puts the wrapper on PATH as `bloodmark` too. It is a script, the program is not.
function isProgram(file) {
  try {
    accessSync(file, constants.X_OK);
    return !readFileSync(file, "latin1").startsWith("#!");
  } catch {
    return false;
  }
}

/** The file in BLOODMARK_BIN, or else the first `bloodmark` on PATH. */
export function findProgram() {
  const named = process.env.BLOODMARK_BIN;
  if (named && existsSync(named)) return named;
  if (named) throw new Error(`BLOODMARK_BIN is "${named}", but there is no such file.`);
  const folders = (process.env.PATH ?? "").split(delimiter);
  const file = folders.map((folder) => join(folder, "bloodmark")).find(isProgram);
  if (file) return file;
  throw new Error(
    "There is no bloodmark program on PATH. Install it, or set BLOODMARK_BIN to its file.",
  );
}
