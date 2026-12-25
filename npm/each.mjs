/** `bloodmark each`: one PDF for each line of a spreadsheet. All lines are checked first, and one wrong line stops them all. */

import { mkdirSync, statSync } from "node:fs";
import { dirname, join } from "node:path";
import { readFiles } from "./files.mjs";
import { dataOf, fileNames, loadEngine, matchColumns, placesOf, readSheet, sharedPlaces, SheetError, zip } from "./node.mjs";

const short = (value) => { const text = JSON.stringify(value); return text.length > 48 ? `${text.slice(0, 45)}..."` : text; };
const quoted = (text) => `"${text.replace(/(["\\$`])/g, "\\$1")}"`;
const SHOWN = 20;

function readWords(words, { Exit, USAGE }) {
  const files = [], picks = [], args = { data: "", out: "", sheet: undefined, strict: false, rest: false };
  for (let i = 0; i < words.length; i += 1) {
    const word = words[i], flag = { "--strict": "strict", "--skip-rest": "rest" }[word], value = { "--data": "data", "-o": "out", "--sheet": "sheet", "--match": "match" }[word];
    if (flag) args[flag] = true;
    else if (value) {
      if (++i === words.length) throw new Exit(2, `Write a value after ${word}.`);
      if (value === "match") picks.push(words[i]); else args[value] = words[i];
    } else if (word.startsWith("-") || files.length === 2) throw new Exit(2, `"${word}" is not expected here.\n${USAGE}`);
    else files.push(word);
  }
  if (files.length < 2) throw new Exit(2, USAGE);
  if (!args.data) throw new Exit(2, "Give the data of one PDF as an example: --data data.json. It says which values the template takes, and those that no column has stay the same in every PDF.");
  return { ...args, template: files[0], table: files[1], picks };
}

export async function makeEach(words, tools) {
  const { Exit, read, write } = tools, args = readWords(words, tools), start = performance.now();
  const template = read(args.template).toString();
  let example, sheet;
  try { example = JSON.parse(read(args.data).toString()); } catch (error) { throw error instanceof Exit ? error : new Exit(1, `${args.data} is not correct JSON. ${error.message}`); }
  try { sheet = await readSheet(new Uint8Array(read(args.table)), { sheet: args.sheet }); } catch (error) { throw error instanceof SheetError ? new Exit(1, `${args.table}: ${error.message}`) : error; }

  /* Which column goes where */

  const matches = matchColumns(sheet.columns, example), places = new Map(placesOf(example).map((one) => [one.path, one]));
  const skipped = new Set();
  for (const pick of args.picks) {
    // A column can have a "=" in its name, and a place cannot.
    const at = pick.lastIndexOf("="), name = pick.slice(0, at).trim(), path = pick.slice(at + 1).trim();
    const found = matches.filter((one) => one.column === name), near = found.length ? found : matches.filter((one) => one.column.toLowerCase() === name.toLowerCase());
    if (at < 0) throw new Exit(2, `Write --match like "Column=place", not "${pick}".`);
    if (near.length !== 1) throw new Exit(1, `${near.length ? "More than one column" : "No column"} of ${args.table} is called "${name}". The columns are: ${matches.map((one) => one.column).join(", ")}.`);
    if (path && !places.has(path)) throw new Exit(1, `${args.data} has no value at "${path}". The places are: ${[...places.keys()].slice(0, 40).join(", ")}${places.size > 40 ? " and more" : ""}.`);
    if (path) for (const one of matches) if (one.path === path) one.path = undefined;
    near[0].path = path || undefined;
    if (path) skipped.delete(near[0]); else skipped.add(near[0]);
  }
  const lines = sheet.lines.length, wide = Math.min(32, Math.max(...matches.map((one) => one.column.length)));
  const say = (text) => console.error(text);
  say(`${args.table}${sheet.name ? `, sheet "${sheet.name}"` : ""}: ${lines} ${lines === 1 ? "line" : "lines"}`);
  for (const { column, path } of matches) say(`  ${column.padEnd(wide)}  ${path ? `goes to ${path}, as in ${short(places.get(path).sample)}` : "is not used"}`);
  const shared = sharedPlaces(example, matches);
  if (shared.length) say(`The same in every PDF:\n${shared.slice(0, SHOWN).map((one) => `  ${one.path}: ${short(one.sample)}`).join("\n")}${shared.length > SHOWN ? `\n  and ${shared.length - SHOWN} more` : ""}`);
  for (const note of sheet.notes) say(`note: ${note}`);
  say("");

  const open = matches.filter((one) => !one.path && !skipped.has(one));
  if (!matches.some((one) => one.path) || (open.length && !args.rest)) {
    const help = open.slice(0, SHOWN).map((one) => `  --match ${quoted(`${one.column}=${one.could[0] ?? "place"}`)}${one.could.length > 1 ? `   or ${one.could.slice(1).join(", ")}` : ""}`).join("\n");
    throw new Exit(1, `${open.length === 1 ? "One column has" : `${open.length} columns have`} no place, so no PDF was made. Say where ${open.length === 1 ? "it goes" : "they go"}:\n${help}\nWrite nothing behind the "=" to leave a column out, or add --skip-rest to leave out all of these.${open.some((one) => !one.could.length) ? `\nThe places are: ${[...places.keys()].slice(0, 40).join(", ")}${places.size > 40 ? " and more" : ""}.` : ""}`);
  }

  /* Every line is checked before the first PDF is made */

  const engine = await loadEngine(), folder = dirname(args.template), files = {}, documents = [];
  let wrong = 0, warnings = 0, told = 0;
  const tell = (level, text) => { if (level === "error") wrong += 1; else warnings += 1; if (++told <= SHOWN) say(`${level}  ${text}`); };
  /** One mistake in the template is the same in every line, so it is told once. */
  const found = new Map();
  for (const line of sheet.lines) {
    const { data, problems } = dataOf(line, matches, example);
    for (const one of problems) tell(one.level, `${args.table}, line ${line.line}, ${one.column}: ${one.message}`);
    if (problems.some((one) => one.level === "error")) continue;
    let filled = engine.fill(template, data, files);
    if (filled.problems.some((one) => one.code === "missing_file")) { readFiles(engine, template, JSON.stringify(data), folder, files); filled = engine.fill(template, data, files); }
    for (const { level, code, message, hint } of filled.problems) {
      // Without its letters, a name is a wrong name.
      const text = `${message}${hint ? ` ${hint}` : ""}`, one = found.get(text) ?? { level: code === "missing_character" ? "error" : level, lines: [] };
      one.lines.push(line.line);
      found.set(text, one);
    }
    if (filled.ok) documents.push(filled.document);
  }
  for (const [text, { level, lines }] of found) tell(level, `${args.table}, line ${lines.slice(0, 5).join(", ")}${lines.length > 5 ? ` and ${lines.length - 5} more` : ""}: ${text}`);
  if (told > SHOWN) say(`and ${told - SHOWN} more`);
  if (wrong || (args.strict && warnings)) throw new Exit(1, `No PDF was made. Correct the ${wrong ? "errors" : "warnings"} above and run it again.`);
  if (!args.out) return console.log(`All ${lines} lines are good. Add -o with a folder, a .zip or a .pdf to make the PDFs.`);

  const names = fileNames(sheet, matches), kind = /\.(zip|pdf)$/i.exec(args.out)?.[1].toLowerCase(), all = [];
  if (!kind) {
    try { mkdirSync(args.out, { recursive: true }); if (!statSync(args.out).isDirectory()) throw 0; } catch { throw new Exit(1, `The folder "${args.out}" cannot be made.`); }
  }
  for (const [i, document] of documents.entries()) {
    const bytes = engine.pdf(document, { files });
    if (kind) all.push({ name: names[i], bytes }); else write(join(args.out, names[i]), bytes);
  }
  if (kind === "zip") write(args.out, zip(all));
  if (kind === "pdf") {
    const pages = all.map(({ bytes }) => engine.pdfInfo(bytes));
    write(args.out, engine.pdfPages(all.map((one) => one.bytes), pages.flatMap((one, file) => one.pages.map((_, page) => ({ file, page })))));
  }
  console.log(`wrote ${args.out}  PDFs=${documents.length}  total=${((performance.now() - start) / 1000).toFixed(1)} s`);
}
