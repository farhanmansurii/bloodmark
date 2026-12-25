#!/usr/bin/env node
/**
 * Fails when Bloodmark is slower or larger than its budgets. What is not on this computer is skipped.
 * `BLOODMARK_BIN` is the native program and `BLOODMARK_WASM` the engine, when it is not `demo/public/engine.wasm`.
 * Before Node 22.18, run it with `node --experimental-strip-types`.
 */

import { spawnSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { gzipSync } from "node:zlib";

const at = (path) => fileURLToPath(new URL(`../${path}`, import.meta.url));
let checked = 0, over = 0;

function budget(name, value, limit, unit = "ms") {
  const good = value <= limit;
  checked += 1;
  if (!good) over += 1;
  console.log(`${good ? "ok  " : "OVER"} ${name}: ${value.toFixed(1)} ${unit}, budget ${limit} ${unit}`);
}
const skip = (name, why) => console.log(`skip ${name}: ${why}`);
const median = (list) => list.sort((a, b) => a - b)[list.length >> 1];

/** Runs `work` a number of times and gives the time in the middle. `ready` makes what it needs, outside the time. */
async function time(times, work, ready = () => {}) {
  const took = [];
  for (let i = 0; i < times; i += 1) {
    const given = await ready(), from = performance.now();
    await work(given);
    took.push(performance.now() - from);
  }
  return median(took);
}

/* The native program */

const bin = process.env.BLOODMARK_BIN || (existsSync("/tmp/render") ? "/tmp/render" : "");

function warmMs(file, limit) {
  const { status, stdout, stderr, error } = spawnSync(bin, ["bench", at(file), "--iters", "8"], { encoding: "utf8" });
  const ms = Number(/warm_ms=([0-9]+(?:\.[0-9]+)?)/.exec(`${stdout}\n${stderr}`)?.[1] ?? NaN);
  if (status !== 0 || !Number.isFinite(ms)) throw new Error(`${bin} gave no time for ${file}. ${error?.message ?? (stderr || stdout)}`);
  budget(`native, ${file}`, ms, limit);
}

if (bin) {
  warmMs("examples/invoice.json", 8);
  warmMs("examples/proposal.json", 120);
} else skip("native program", "set BLOODMARK_BIN to measure it");

/* The engine for the browser. The time limits are about 3 times what a computer needs, because a CI machine is slow. */

const wasm = process.env.BLOODMARK_WASM || at("demo/public/engine.wasm");
const read = (file) => readFileSync(at(`examples/${file}`));
const example = (name) => ({ template: read(`${name}.template.json`).toString(), data: read(`${name}.data.json`).toString() });
const TYPES = { ttf: "font/ttf", jpg: "image/jpeg", png: "image/png", svg: "image/svg+xml" };
const uris = (...names) => Object.fromEntries(names.map((name) => [name, `data:${TYPES[name.split(".").pop()]};base64,${read(name).toString("base64")}`]));
const inter = uris("fonts/Inter-Regular.ttf"), files = { ...inter, ...uris("fonts/NotoSansDevanagari-Regular.ttf") };

async function pdfs(bytes) {
  const { loadEngine } = await import("../packages/core/src/index.ts");
  const upi = example("upi"), photos = uris("mark.svg", "roof.jpg", "yard.jpg", "photo.jpg", "logo.png"), engine = await loadEngine(bytes);
  const filled = engine.fill(upi.template, upi.data, files);
  if (!filled.ok) throw new Error(`upi: ${filled.problems[0].message}`);
  for (const [name, document, own, first, again] of [["upi", filled.document, files, LIMITS.upiFirst, LIMITS.upi], ["proposal", read("proposal.json").toString(), photos, LIMITS.proposalFirst, LIMITS.proposal]]) {
    const pdf = (live) => live.pdf(document, { files: own });
    budget(`PDF of ${name}, first`, await time(3, pdf, () => loadEngine(bytes)), first);
    pdf(engine);
    budget(`PDF of ${name}, repeated`, await time(9, () => pdf(engine)), again);
  }
}

/** Uses the worker of the playground itself, so the budget follows its code. */
async function redraws(bytes) {
  let answer;
  globalThis.self = { postMessage: (value) => { answer = value; } };
  try {
    await import("../demo/src/playground/engine.worker.ts");
  } catch (error) {
    if (error.code !== "ERR_MODULE_NOT_FOUND" || !error.message.includes("@bloodmark/core")) throw error;
    return skip("redraw in the playground", "run npm ci first");
  }
  await self.onmessage({ data: { do: "start", source: bytes } });
  for (const [name, own, limit] of [["upi", files, LIMITS.upiRedraw], ["rent", inter, LIMITS.rentRedraw]]) {
    const work = example(name);
    const draw = async () => {
      await self.onmessage({ data: { do: "draw", id: 1, work, files: own } });
      if (!answer.drawn?.sheet) throw new Error(`${name}: ${answer.failed ?? answer.drawn.problems[0]?.message}`);
    };
    await draw();
    budget(`redraw of ${name}`, await time(9, draw), limit);
  }
}

/* The text box. Its times are in packages/text/browser/speed.spec.ts, because they need a browser. */

const box = at("npm/dist/text.js");
if (existsSync(box)) budget("text box, gzip", gzipSync(readFileSync(box), { level: 9 }).length / 1e3, 15, "KB");
else skip("text box", "run npm pack in npm first");

const LIMITS = { upiFirst: 30, upi: 18, proposalFirst: 320, proposal: 300, upiRedraw: 70, rentRedraw: 130, size: 1.9 };
if (existsSync(wasm)) {
  const bytes = readFileSync(wasm);
  budget("engine.wasm, gzip", gzipSync(bytes, { level: 9 }).length / 1e6, LIMITS.size, "MB");
  await pdfs(bytes);
  await redraws(bytes);
} else skip("engine for the browser", "run npm run build:engine first");

if (!checked) console.error("Nothing could be checked.");
if (over || !checked) process.exit(1);
