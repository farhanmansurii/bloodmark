#!/usr/bin/env node
/** Runs the native program with the same arguments and gives back its exit code. */

import { spawnSync } from "node:child_process";
import { findProgram } from "../program.mjs";

try {
  const program = spawnSync(findProgram(), process.argv.slice(2), { stdio: "inherit" });
  if (program.error) throw program.error;
  if (program.signal) process.kill(process.pid, program.signal);
  process.exitCode = program.status;
} catch (error) {
  console.error(error.message);
  // The code that a shell uses for a missing command. 1 and 2 belong to the program.
  process.exitCode = 127;
}
