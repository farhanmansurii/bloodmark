/** `bloodmark html`: a simple web page as a PDF, and a list of everything that does not print. */

import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { readFiles } from "./files.mjs";
import { htmlToTemplate, loadEngine, pictureSize } from "./node.mjs";

export async function printHtml(words, { Exit, USAGE, read, write }) {
  const args = { page: "", data: "", out: "", template: "", json: false, strict: false };
  for (let i = 0; i < words.length; i += 1) {
    const word = words[i], flag = { "--json": "json", "--strict": "strict" }[word], value = { "--data": "data", "-o": "out", "--template": "template" }[word];
    if (flag) args[flag] = true;
    else if (value) { if (++i === words.length) throw new Exit(2, `Write a value after ${word}.`); args[value] = words[i]; }
    else if (word.startsWith("-") || args.page) throw new Exit(2, `"${word}" is not expected here.\n${USAGE}`);
    else args.page = word;
  }
  if (!args.page || !(args.out || args.template || args.json)) throw new Exit(2, args.page ? "Write where the PDF goes: -o out.pdf" : USAGE);
  const start = performance.now(), folder = dirname(args.page), data = args.data ? read(args.data).toString() : undefined;
  const sizeOf = (src) => {
    try { return pictureSize(new Uint8Array(src.startsWith("data:") ? Buffer.from(src.slice(src.indexOf(",") + 1), "base64") : readFileSync(join(folder, src)))); } catch { return undefined; }
  };
  const { template, notes } = htmlToTemplate(read(args.page).toString(), { placeholders: data !== undefined, sizeOf });
  const engine = await loadEngine(), { report, files } = readFiles(engine, JSON.stringify(template), data, folder);
  // A place in the template says nothing about the page, and a word without its letters is a wrong word.
  const problems = [...notes.map(({ line, message }) => ({ level: "warning", line, message })), ...report.problems.map(({ level, code, message, hint, in: where, line }) => ({ level: code === "missing_character" ? "error" : level, code, ...(where === "data" && { in: "data", line }), message, hint }))]
    .filter((one, i, all) => all.findIndex((other) => other.message === one.message) === i);
  const stops = problems.some((one) => one.level === "error") || (args.strict && problems.length > 0);
  if (args.json) console.log(JSON.stringify({ ok: !stops, pages: report.pages, problems }));
  else for (const { level, line, message, hint, in: where } of problems) console.error(`${where ? args.data : args.page}${line ? `:${line}` : ""}  ${level}  ${message}${hint ? ` ${hint}` : ""}`);
  if (args.template) write(args.template, JSON.stringify(template, null, 2));
  if (stops) throw new Exit(1, args.json ? "" : "No PDF was made.");
  if (!args.out) return;
  write(args.out, engine.pdf(engine.fill(template, data, files).document, { files }));
  if (!args.json) console.log(`wrote ${args.out}  pages=${report.pages}  total=${(performance.now() - start).toFixed(1)} ms`);
}
