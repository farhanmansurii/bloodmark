#!/usr/bin/env node
/** Fail CI when warm native renders exceed the published budgets. */

import { spawnSync } from "node:child_process";
import { existsSync } from "node:fs";

const bin = process.env.BLOODMARK_BIN || (existsSync("/tmp/render") ? "/tmp/render" : "");
if (!bin) {
  console.error("native renderer missing");
  process.exit(1);
}

function warmMs(file, budget) {
  const result = spawnSync(bin, ["bench", file, "--iters", "8"], { encoding: "utf8" });
  if (result.status !== 0) {
    console.error(result.stderr || result.stdout);
    process.exit(1);
  }
  const text = `${result.stdout}\n${result.stderr}`;
  const match = text.match(/warm_ms=([0-9]+(?:\.[0-9]+)?)/);
  const ms = match ? Number(match[1]) : NaN;
  console.log(file, text.trim());
  if (!Number.isFinite(ms)) {
    console.error("could not read a timing from bench output");
    process.exit(1);
  }
  if (ms > budget) {
    console.error(`${file} warm ${ms} ms exceeds ${budget} ms`);
    process.exit(1);
  }
}

warmMs("examples/invoice.json", 8);
warmMs("examples/proposal.json", 120);
