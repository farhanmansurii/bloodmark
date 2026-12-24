#!/usr/bin/env node
/** The command, with the engine of this package. It takes the same words as the native program and says the same. */

import { readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { loadEngine, pdfToJson } from "./node.mjs";

const USAGE = `usage:
  bloodmark check  <template.json> [--data data.json] [--json] [--strict]
  bloodmark render <template.json> [--data data.json] -o out.pdf [--embed-source] [--json] [--strict]
  bloodmark fill   <template.json> --data data.json [-o document.json]
  bloodmark pdf2json <file.pdf>`;

/** Ends the command: 1 for a problem in the files, 2 for a wrong command. */
class Exit extends Error {
  constructor(code, message = "") { super(message); this.code = code; }
}

function readArgs(words) {
  const args = { file: "", data: "", out: "", json: false, strict: false, embed: false };
  for (let i = 0; i < words.length; i++) {
    const word = words[i], flag = { "--json": "json", "--strict": "strict", "--embed-source": "embed" }[word], value = { "--data": "data", "-o": "out" }[word];
    if (flag) args[flag] = true;
    else if (value) {
      if (++i === words.length) throw new Exit(2, `Write a value after ${word}.`);
      args[value] = words[i];
    } else if (word.startsWith("-") || args.file) throw new Exit(2, `"${word}" is not expected here.\n${USAGE}`);
    else args.file = word;
  }
  if (!args.file) throw new Exit(2, USAGE);
  return args;
}
function read(file) {
  try { return readFileSync(file); } catch { throw new Exit(1, `The file "${file}" cannot be read.`); }
}
function write(file, bytes) {
  try { writeFileSync(file, bytes); } catch { throw new Exit(1, `The file "${file}" cannot be written.`); }
}

/** The engine cannot see the folder. It names the files that it misses, and refuses the ones outside the folder of the template. */
function checkWithFiles(engine, template, data, folder) {
  const files = {};
  for (;;) {
    const report = engine.check(template, data, files);
    let found = false;
    for (const { code, message } of report.problems) {
      const name = code === "missing_file" ? /^There is no file "(.+)"\.$/s.exec(message)?.[1] : undefined;
      if (name === undefined || name in files) continue;
      try { files[name] = `data:application/octet-stream;base64,${readFileSync(join(folder, name)).toString("base64")}`; found = true; } catch { /* It stays a problem. */ }
    }
    if (!found) return { report, files };
  }
}

async function run([command, ...words]) {
  if (["-h", "--help", "help"].includes(command)) return console.log(USAGE);
  if (!["check", "render", "fill", "pdf2json"].includes(command)) throw new Exit(2, command ? `There is no command "${command}".\n${USAGE}` : USAGE);
  const args = readArgs(words), input = read(args.file);
  if (command === "pdf2json") {
    try { return console.log(JSON.stringify(await pdfToJson(new Uint8Array(input)))); } catch { throw new Exit(1, `"${args.file}" has no document inside. Make it with "bloodmark render --embed-source".`); }
  }
  if (command === "render" && !args.out) throw new Exit(2, "Write where the PDF goes: -o out.pdf");
  const template = input.toString(), data = args.data ? read(args.data).toString() : undefined, start = performance.now();
  const engine = await loadEngine(), { report, files } = checkWithFiles(engine, template, data, dirname(args.file));
  if (args.json && command !== "fill") console.log(JSON.stringify(report));
  else for (const { level, in: where, path, line, column, message, hint } of report.problems) {
    console.error(`${where === "data" ? args.data : args.file}${line ? `:${line}:${column}` : ""}  ${level}  ${message}${hint ? ` ${hint}` : ""}${path ? `\n    ${path}` : ""}`);
  }
  if (report.problems.length && !(args.json && command !== "fill")) console.error();
  if (!report.ok || (args.strict && report.problems.length)) throw new Exit(1);
  const pages = report.pages;
  if (command === "check") return args.json || console.log(`${args.file} is good: ${pages} ${pages === 1 ? "page" : "pages"}.`);
  const document = report.kind === "document" ? template : engine.fill(template, data, files).document;
  if (command === "fill") {
    const json = typeof document === "string" ? document : JSON.stringify(document);
    return args.out ? write(args.out, json) : console.log(json);
  }
  write(args.out, engine.pdf(document, { files, embedSource: args.embed }));
  if (!args.json) console.log(`wrote ${args.out}  pages=${pages}  total=${(performance.now() - start).toFixed(1)} ms`);
}

try {
  await run(process.argv.slice(2));
} catch (error) {
  if (error.message) console.error(error instanceof Exit ? error.message : error);
  // Not `process.exit`: a long answer into a pipe would be cut.
  process.exitCode = error instanceof Exit ? error.code : 1;
}
