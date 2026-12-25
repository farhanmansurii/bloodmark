/** Puts the columns of a spreadsheet into Data: which column goes where, and the Data of each line. */

import { readNumber, tidy, writeDate } from "./cells.ts";
import type { Cell, Sheet, SheetLine } from "./sheet.ts";

/** One value in the Data, such as `lines[0].amount`. `sample` is what stands there in the example. */
export type Place = { path: string; sample: string | number | boolean | null };
/** Where a column goes. Without a `path` it is not used, and `could` are the places that its name fits. */
export type Match = { column: string; index: number; path?: string; could: string[] };
export type RowProblem = { level: "error" | "warning"; line: number; column: string; message: string };

export function placesOf(data: unknown, path = ""): Place[] {
  if (Array.isArray(data)) return data.flatMap((one, i) => placesOf(one, `${path}[${i}]`));
  if (data && typeof data === "object") return Object.entries(data).flatMap(([key, one]) => placesOf(one, path ? `${path}.${key}` : key));
  return path ? [{ path, sample: data as Place["sample"] }] : [];
}

const same = (text: string) => text.normalize("NFKC").toLowerCase().replace(/[^\p{L}\p{M}\p{N}]/gu, "");
const steps = (path: string) => path.split(/[.[\]]+/).filter(Boolean);
/** Many things have one of these. Only the whole path says which one is meant. */
const VAGUE = new Set(["name", "number", "no", "date", "amount", "address", "id", "title", "phone", "email", "total", "value", "type", "note", "role", "code", "place", "text"]);

/** Finds the place of each column by its name. When a name could mean two places, it means none: a wrong guess would be a wrong PDF. */
export function matchColumns(columns: string[], data: unknown): Match[] {
  const places = placesOf(data);
  const byAll = new Map<string, Set<string>>(), byEnd = new Map<string, Set<string>>();
  const add = (map: typeof byAll, key: string, path: string) => { if (key) map.set(key, (map.get(key) ?? new Set()).add(path)); };
  for (const { path, sample } of places) {
    const all = steps(path);
    add(byAll, same(path), path);
    for (let i = 1; i < all.length; i += 1) if (/\D/.test(all[i])) add(byEnd, same(all.slice(i).join("")), path);
    // In `{ "name": "Basic pay", "amount": 42000 }` the column "Basic pay" is the amount.
    const list = /^(.*\[\d+\])\.[^.[]+$/.exec(path)?.[1];
    if (list && typeof sample === "number") {
      const near = places.filter((one) => one.path.startsWith(`${list}.`));
      const names = near.filter((one) => /\.(?:name|label|title|item)$/.test(one.path) && typeof one.sample === "string");
      if (names.length === 1 && near.filter((one) => typeof one.sample === "number").length === 1) add(byAll, same(String(names[0].sample)), path);
    }
  }
  const found = columns.flatMap((column, index): Match[] => {
    const key = same(column);
    if (!column) return [];
    const whole = [...(byAll.get(key) ?? [])], end = [...(byEnd.get(key) ?? [])];
    const path = whole.length === 1 ? whole[0] : !whole.length && end.length === 1 && !VAGUE.has(key) ? end[0] : undefined;
    return [{ column, index, path, could: path ? [] : [...new Set([...whole, ...end])].slice(0, 6) }];
  });
  const times = new Map<string, number>();
  for (const { path } of found) if (path) times.set(path, (times.get(path) ?? 0) + 1);
  return found.map((one) => (one.path && times.get(one.path)! > 1 ? { ...one, path: undefined, could: [one.path] } : one));
}

/** Writes a date in the way of the example, so "30 November 2026" does not become "11/30/26". */
function dateLike(cell: Cell, sample: string): string {
  if (!cell.when) return cell.text;
  const format = [[/^\d{4}-\d\d-\d\d$/, "yyyy-mm-dd"], [/^\d\d [A-Z][a-z]{3,} \d{4}$/, "dd mmmm yyyy"], [/^\d{1,2} (?:[A-Z][a-z]{3,}|May) \d{4}$/, "d mmmm yyyy"], [/^\d{1,2} [A-Z][a-z]{2} \d{4}$/, "d mmm yyyy"], [/^[A-Z][a-z]{3,} \d{1,2}, \d{4}$/, "mmmm d, yyyy"], [/^[A-Z][a-z]+ \d{4}$/, "mmmm yyyy"]]
    .find(([like]) => (like as RegExp).test(sample.trim()))?.[1] as string | undefined;
  return format ? writeDate(cell.when, 0, format) : cell.text;
}

/** The Data of one line: a copy of the example with the cells of the line in it. */
export function dataOf<T>(line: SheetLine, matches: Match[], data: T): { data: T; problems: RowProblem[] } {
  const next = structuredClone(data), problems: RowProblem[] = [];
  for (const { column, index, path } of matches) {
    if (!path) continue;
    const cell = line.cells[index] ?? { text: "" }, all = steps(path), last = all.pop()!;
    let at = next as any;
    for (const step of all) at = at[step];
    const sample = at[last];
    const say = (level: RowProblem["level"], message: string) => problems.push({ level, line: line.line, column, message });
    if (cell.wrong) { say("error", `The cell ${cell.wrong}.`); continue; }
    if (typeof sample === "number") {
      const read = cell.number !== undefined ? { number: cell.number, percent: !!cell.percent } : cell.when ? null : readNumber(cell.text);
      if (!read) say("error", cell.text ? `"${cell.text}" is not a clear number, and ${path} needs one.` : `The cell is empty, and ${path} needs a number.`);
      // 18% is 0.18 in the file. An example of 18 means that the template writes the sign itself.
      else at[last] = read.percent && Math.abs(sample) > 1 ? tidy(read.number * 100) : read.number;
    } else if (typeof sample === "boolean") {
      const said = /^(?:(true|yes|y|1)|(false|no|n|0))$/i.exec(cell.text);
      if (said) at[last] = !!said[1]; else say("error", `"${cell.text}" is neither yes nor no, and ${path} needs one of them.`);
    } else {
      at[last] = dateLike(cell, String(sample ?? ""));
      if (!cell.text && sample) say("warning", `The cell is empty, so ${path} is empty in this PDF.`);
    }
  }
  return { data: next, problems };
}

/** What stays the same in every PDF, because no column goes there. */
export const sharedPlaces = (data: unknown, matches: Match[]) => { const used = new Set(matches.map((one) => one.path)); return placesOf(data).filter((one) => !used.has(one.path)); };

/** A name for each PDF that every computer takes, such as "007 Asha Verma.pdf". The first column that is used gives the words. */
export function fileNames(sheet: Sheet, matches: Match[]): string[] {
  const used = matches.filter((one) => one.path), long = String(sheet.lines.length).length;
  // A number says little, so words go first.
  const from = used.find(({ index }) => sheet.lines.every(({ cells }) => cells[index].number === undefined && !cells[index].when && /\p{L}/u.test(cells[index].text))) ?? used[0];
  return sheet.lines.map(({ cells }, i) => {
    const words = [...(from ? cells[from.index].text : "").normalize("NFC").replace(/[\p{C}<>:"/\\|?*]+/gu, " ").replace(/\s+/g, " ").trim()].slice(0, 60).join("").replace(/[. ]+$/, "");
    return `${String(i + 1).padStart(Math.max(long, 2), "0")}${words ? ` ${words}` : ""}.pdf`;
  });
}
