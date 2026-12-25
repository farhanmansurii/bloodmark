#!/usr/bin/env node
/** The command, with the engine of this package. It takes the same words as the native program and says the same. */

import { readFileSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";
import { readFiles } from "./files.mjs";
import { loadEngine, pdfToJson } from "./node.mjs";

const USAGE = `usage:
  bloodmark check  <template.json> [--data data.json] [--json] [--strict]
  bloodmark render <template.json> [--data data.json] -o out.pdf [--embed-source] [--json] [--strict]
  bloodmark fill   <template.json> --data data.json [-o document.json]
  bloodmark each   <template.json> <people.xlsx|.csv> --data data.json [-o folder|out.zip|out.pdf]
                   [--match "Column=place"] [--skip-rest] [--sheet name] [--strict]
                                     one PDF for each line of a spreadsheet
  bloodmark html   <page.html> -o out.pdf [--data data.json] [--template out.json] [--json] [--strict]
                                     a simple web page as a PDF, and a list of what does not print
  bloodmark pdf2json <file.pdf>
  bloodmark import <file.pdf> -o document.json
  bloodmark pages <file.pdf> [more.pdf ...] [--pick 3,1-2] -o out.pdf
  bloodmark tools                    the PDF tools in your browser, on this computer
  bloodmark guide                    how to write a template, for people and AI agents
  bloodmark mcp                      a connection for AI agents`;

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

const badPdf = (file, { message, hint }) => new Exit(1, `${file}: ${message} ${hint}`);

/** Reads "3,1-2" as pages, where 1 is the first of `count`. */
function readPicks(text, count) {
  return text.split(",").flatMap((part) => {
    const [, from, to = from] = /^\s*(\d+)(?:-(\d+))?\s*$/.exec(part) ?? [];
    if (!(from >= 1 && +to >= +from && to <= count)) throw new Exit(2, `"${text}" does not name pages from 1 to ${count}. Write it like 3,1-2.`);
    return Array.from({ length: to - from + 1 }, (_, i) => +from - 1 + i);
  });
}
/** Puts PDFs behind each other. `--pick` takes some of all those pages, in its order. */
async function takePages(words) {
  const names = [], given = { "-o": "", "--pick": "" };
  for (let i = 0; i < words.length; i++) {
    if (words[i] in given) { given[words[i]] = words[i + 1] ?? ""; i++; if (!words[i]) throw new Exit(2, `Write a value after ${words[i - 1]}.`); }
    else if (words[i].startsWith("-")) throw new Exit(2, `"${words[i]}" is not expected here.\n${USAGE}`);
    else names.push(words[i]);
  }
  if (!names.length || !given["-o"]) throw new Exit(2, USAGE);
  const engine = await loadEngine(), files = names.map((name) => new Uint8Array(read(name)));
  const all = files.flatMap((file, i) => { const info = engine.pdfInfo(file); if (!info.ok) throw badPdf(names[i], info); return info.pages.map((_, page) => ({ file: i, page })); });
  const picks = given["--pick"] ? readPicks(given["--pick"], all.length).map((i) => all[i]) : all;
  write(given["-o"], engine.pdfPages(files, picks));
  console.log(`wrote ${given["-o"]}  pages=${picks.length}`);
}

async function run([command, ...words]) {
  if (["-h", "--help", "help"].includes(command)) return console.log(USAGE);
  if (command === "pages") return takePages(words);
  if (command === "each") return (await import("./each.mjs")).makeEach(words, { Exit, USAGE, read, write });
  if (command === "html") return (await import("./html.mjs")).printHtml(words, { Exit, USAGE, read, write });
  if (command === "guide") return console.log(read(new URL("./dist/guide.md", import.meta.url)).toString());
  if (command === "mcp") return (await import("./mcp.mjs")).serveAgents();
  if (command === "tools") {
    const { serveTools, openInBrowser } = await import("./tools.mjs"), { url } = await serveTools();
    console.log(`The PDF tools are at ${url}\nThey run on this computer only. Press Ctrl+C to stop.`);
    return words.includes("--no-open") || openInBrowser(url);
  }
  if (!["check", "render", "fill", "pdf2json", "import"].includes(command)) throw new Exit(2, command ? `There is no command "${command}".\n${USAGE}` : USAGE);
  const args = readArgs(words), input = read(args.file);
  if (command === "pdf2json") {
    try { return console.log(JSON.stringify(await pdfToJson(new Uint8Array(input)))); } catch { throw new Exit(1, `"${args.file}" has no document inside. Make it with "bloodmark render --embed-source".`); }
  }
  if (command === "import") {
    if (!args.out) throw new Exit(2, "Write where the document goes: -o document.json");
    const made = (await loadEngine()).importPdf(new Uint8Array(input));
    if (!made.ok) throw badPdf(args.file, made);
    for (const { message } of made.notes) console.error(`${args.file}: ${message}`);
    return write(args.out, JSON.stringify(made.document));
  }
  if (command === "render" && !args.out) throw new Exit(2, "Write where the PDF goes: -o out.pdf");
  const template = input.toString(), data = args.data ? read(args.data).toString() : undefined, start = performance.now();
  const engine = await loadEngine(), { report, files } = readFiles(engine, template, data, dirname(args.file));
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
