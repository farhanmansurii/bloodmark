/** Makes a Template out of a Document: parts of its texts become placeholders, and what stood there becomes the Data. */

import type { Box } from "./index.ts";

/** The letters `from` up to `to` of one text become `{{name}}`. A name can be a path, as in `lines[0].amount`. */
export type Blank = { id: string; from: number; to: number; name: string };
export type Words = { id: string; page: number; text: string; x: number; y: number; font: string; font_size: number };
type Element = { type?: string; id?: string; text?: string; elements?: Element[]; [key: string]: unknown };
type Pages = { elements?: Element[] }[];

const elementsOf = (document: object) => ((document as { pages?: Pages }).pages ?? []).map((page) => page.elements ?? []);

/** Every text of a Document, in the order in which people read a page. */
export function textsOf(document: object): Words[] {
  const all: Words[] = [];
  const walk = (list: Element[], page: number) => {
    for (const one of list) {
      if (one.type === "text" && one.id && typeof one.text === "string") all.push({ id: one.id, page, text: one.text, x: Number(one.x) || 0, y: Number(one.y) || 0, font: String(one.font ?? "Helvetica"), font_size: Number(one.font_size) || 12 });
      if (one.elements) walk(one.elements, page);
    }
  };
  elementsOf(document).forEach(walk);
  return all.sort((a, b) => a.page - b.page || (Math.abs(a.y - b.y) > 2 ? a.y - b.y : a.x - b.x));
}

const NAME = /^[A-Za-z_]\w*(?:\[\d+\])?(?:\.[A-Za-z_]\w*(?:\[\d+\])?)*$/;
/** These words mean something else inside `{{ }}`. */
const TAKEN = new Set(["true", "false", "null", "index", "item", "tables", "page", "pages", "__proto__", "constructor", "prototype"]);
const stepsOf = (name: string) => name.split(/[.[\]]+/).filter(Boolean);
export const isName = (name: string) => NAME.test(name) && !stepsOf(name).some((step) => TAKEN.has(step)) && !/\[\d{4,}\]/.test(name);

/** "Invoice No.:" becomes `invoice_no`. */
export function nameFrom(words: string, spare?: string): string {
  const name = words.normalize("NFKD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim().split(" ").slice(0, 4).join("_").replace(/^(?=\d)/, "_");
  return !name || (spare && !/[a-z]/.test(name)) ? spare ?? "value" : TAKEN.has(name) ? `${name}_value` : name;
}

/** Writes a value at a path. False when something else is there already. */
function write(data: Record<string, unknown>, name: string, value: string): boolean {
  const steps = stepsOf(name), last = steps.pop()!;
  let at: any = data;
  for (const [i, step] of steps.entries()) {
    const list = /^\d+$/.test(steps[i + 1] ?? last);
    at[step] ??= list ? [] : {};
    if (typeof at[step] !== "object" || Array.isArray(at[step]) !== list) return false;
    at = at[step];
  }
  if (at[last] !== undefined) return at[last] === value;
  at[last] = value;
  return true;
}
/** A list without a hole: `lines[0]`, `lines[1]` and so on. */
const isWhole = (value: unknown): boolean => {
  if (Array.isArray(value)) return Array.from(value).every((item) => item !== undefined && isWhole(item));
  return !value || typeof value !== "object" || Object.values(value).every(isWhole);
};

/** Text that looks like a placeholder already stays as it was printed. */
const plain = (text: string) => text.replaceAll("{{", `{{"{{"}}`);

/**
 * Filling the Template with the Data gives the Document back. `left` are the blanks that do not fit: a wrong place or name, or two values under one name.
 * With the printed `boxes` of every page, a value whose right edge lines up with others grows to the left, and rows that repeat evenly become a `repeat`.
 */
export function makeTemplate(document: object, blanks: Blank[], boxes: Box[][] = []): { template: Record<string, unknown>; data: Record<string, unknown>; left: Blank[] } {
  const template = structuredClone(document) as Record<string, unknown> & { pages?: Pages };
  template.kind = "template";
  const data: Record<string, unknown> = {}, left: Blank[] = [], byId = new Map<string, Blank[]>();
  const texts = new Map(textsOf(document).map((words) => [words.id, words.text]));
  const order = new Map([...texts.keys()].map((id, i) => [id, i]));
  for (const blank of [...blanks].sort((a, b) => (order.get(a.id) ?? 0) - (order.get(b.id) ?? 0) || a.from - b.from)) {
    const text = texts.get(blank.id), before = byId.get(blank.id)?.at(-1);
    const fits = text !== undefined && isName(blank.name) && blank.from >= 0 && blank.from < blank.to && blank.to <= text.length && (!before || before.to <= blank.from);
    if (!fits || !write(data, blank.name, text.slice(blank.from, blank.to))) { left.push(blank); continue; }
    byId.set(blank.id, [...(byId.get(blank.id) ?? []), blank]);
  }
  if (!isWhole(data)) return makeTemplate(document, blanks.filter((blank) => !left.includes(blank) && !blank.name.includes("[")), boxes);

  const walk = (list: Element[]) => {
    for (const one of list) {
      if (one.elements) walk(one.elements);
      if (one.type !== "text" || typeof one.text !== "string") continue;
      let text = "", at = 0;
      for (const { from, to, name } of byId.get(one.id ?? "") ?? []) { text += `${plain(one.text.slice(at, from))}{{${name}}}`; at = to; }
      one.text = text + plain(one.text.slice(at));
    }
  };
  elementsOf(template).forEach((list, page) => {
    const places = new Map(list.map((el, i) => [el, boxes[page]?.find((box) => box.id === (el.id ?? `p${page}.${i}`))]));
    walk(list);
    if (boxes[page]) { alignRight(list, byId, boxes[page]); repeatRows(list, byId, data, places); }
  });
  return { template, data, left };
}

/** Amounts under each other end at the same place, so a longer one must grow to the left. */
function alignRight(list: Element[], byId: Map<string, Blank[]>, boxes: Box[]) {
  const box = new Map(boxes.map((one) => [one.id, one]));
  const texts = boxes.filter((one) => list.some((el) => el.id === one.id && el.type === "text"));
  for (const el of list) {
    const own = box.get(el.id ?? "");
    if (!own || el.type !== "text" || !byId.has(el.id!) || el.max_width || el.matrix || el.transform || String(el.text).includes("\n")) continue;
    const right = own.x + own.w, near = texts.filter((one) => one !== own && Math.abs(one.x + one.w - right) < 0.6 && Math.abs(one.w - own.w) > 0.6);
    // Two texts of the same width say nothing about their column.
    if (!near.length || texts.some((one) => one !== own && Math.abs(one.x - own.x) < 0.6 && Math.abs(one.w - own.w) > 0.6)) continue;
    // Room up to the text on its left, and never less than now.
    const stop = Math.max(0, ...texts.filter((one) => one !== own && one.y < own.y + own.h && one.y + one.h > own.y && one.x + one.w <= own.x).map((one) => one.x + one.w + 4));
    const room = Math.max(own.w + 1, Math.min(right - stop, own.w + 160));
    Object.assign(el, { x: round(right - room), max_width: round(room), align: "right" });
  }
}
const round = (n: number) => Math.round(n * 1000) / 1000;

/** Rows with the same fields at the same places, one step apart, become one `repeat`, so the Data can have fewer or more. What stands under them moves along. */
function repeatRows(list: Element[], byId: Map<string, Blank[]>, data: Record<string, unknown>, places: Map<Element, Box | undefined>) {
  const names = new Set([...byId.values()].flat().map(({ name }) => /^(\w+)\[\d+\]\.\w+$/.exec(name)?.[1]));
  for (const name of names) {
    const rows = name ? data[name] : null;
    if (!Array.isArray(rows) || rows.length < 2) continue;
    const mine = list.filter((el) => byId.get(el.id ?? "")?.some((blank) => blank.name.startsWith(`${name}[`)));
    const rowOf = (el: Element) => new Set(byId.get(el.id!)!.map((blank) => /^\w+\[(\d+)\]/.exec(blank.name)?.[1]));
    // Every part of every row is on this page, and belongs to one row.
    if (mine.some((el) => rowOf(el).size !== 1) || mine.length % rows.length) continue;
    const byRow = rows.map((_, i) => mine.filter((el) => rowOf(el).has(String(i))));
    const first = byRow[0], step = round(Number(byRow[1][0]?.y) - Number(first[0]?.y));
    const look = (el: Element, i: number) => JSON.stringify({ ...el, id: "", x: 0, y: 0, max_width: 0, letter_spacing: 0, text: String(el.text).replaceAll(`${name}[${i}]`, name) });
    const edge = (el: Element) => Number(el.x) + (el.align === "right" ? Number(el.max_width) : 0);
    const even = step > 0 && byRow.every((row, i) => row.length === first.length && row.every((el, k) =>
      look(el, i) === look(first[k], 0) && Math.abs(edge(el) - edge(first[k])) < 0.6 && Math.abs(Number(el.y) - Number(first[k].y) - i * step) < 0.6));
    if (!even || rows.some((row) => Object.keys(row as object).length !== Object.keys(rows[0] as object).length)) continue;
    const elements = first.map(({ letter_spacing: _, ...el }, k) => ({
      ...el, ...(el.align === "right" ? room(byRow.map((row) => row[k])) : {}), y: `{{${el.y} + index * ${step}}}`, text: String(el.text).replaceAll(`${name}[0]`, "row"),
    }));
    const at = list.indexOf(first[0]);
    list.splice(at, 1, { type: "repeat", each: name, as: "row", elements });
    for (const el of mine) { const i = list.indexOf(el); if (i >= 0) list.splice(i, 1); }
    let end = Math.max(...byRow.at(-1)!.map((el) => { const box = places.get(el); return box ? box.y + box.h : 0; }));
    const under = list.map((el) => ({ el, box: places.get(el) })).filter(({ box }) => box && box.w && box.y >= end - 2).sort((a, b) => a.box!.y - b.box!.y);
    for (const { el, box } of under) {
      // After a wide gap comes the foot of the page. It stays.
      if (box!.y - end > 72 || el.transform) break;
      end = Math.max(end, box!.y + box!.h);
      const more = `(len(${name}) - ${rows.length}) * ${step}`;
      if (typeof el.y === "number" && !el.matrix) el.y = `{{${el.y} + ${more}}}`;
      else el.transform = { translate: [0, `{{${more}}}`] };
    }
  }
}

/** Reads what somebody else found, such as an AI model: which words of which text change. Words that are not on the page are left out. */
export function placeBlanks(document: object, found: { id: string; value: string; name: string }[]): Blank[] {
  const texts = new Map(textsOf(document).map((words) => [words.id, words.text])), out: Blank[] = [];
  for (const { id, value, name } of found) {
    let from = value ? (texts.get(id) ?? "").indexOf(value) : -1;
    while (from >= 0 && out.some((one) => one.id === id && one.from < from + value.length && from < one.to)) from = texts.get(id)!.indexOf(value, from + 1);
    if (from >= 0 && isName(name)) out.push({ id, from, to: from + value.length, name });
  }
  return out;
}

/** The least room that a column has in any row. */
function room(column: Element[]) {
  const { x, max_width } = column.reduce((least, el) => Number(el.x) > Number(least.x) ? el : least);
  return { x, max_width };
}

const MONTH = "(?:jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*";
const DATE = new RegExp(`\\b(?:\\d{4}-\\d\\d-\\d\\d|\\d{1,2}[/.]\\d{1,2}[/.]\\d{2,4}|\\d{1,2}(?:st|nd|rd|th)? ${MONTH}\\.?,? \\d{4}|${MONTH}\\.? \\d{1,2}(?:st|nd|rd|th)? ?,? \\d{4})\\b`, "gi");
const MONEY = /(?:(?:US|A|C)?[$€£¥₹]|\b(?:USD|EUR|GBP|INR|Rs\.?) ?) ?-?\d[\d,. ']*\d|(?<![\w.,/-])\d{1,3}(?:[,.' ]\d{3})*[.,]\d\d(?![\w%.,/-])(?: ?[€£])?/g;
const EMAIL = /[\w.+-]+@[\w-]+(?:\.[\w-]+)+/g;
/** A value with a number in it after "Label:", such as "Invoice number: 2023-17". */
const LABELLED = /^([\p{L}][\p{L} ./#'-]{1,32}?)\s*[:#]\s*(\S+(?: \S+){0,4})$/u;

/** Guesses which parts change from one Document to the next: dates, amounts, addresses, what follows a label, and the rows of a table. */
export function findBlanks(document: object): Blank[] {
  const texts = textsOf(document), found: Blank[] = [], used = new Map<string, string>();
  const add = (words: Words, from: number, to: number, wish: string) => {
    if (found.some((one) => one.id === words.id && one.from < to && from < one.to)) return;
    const value = words.text.slice(from, to);
    let name = wish;
    for (let n = 2; used.has(name) && used.get(name) !== value; n += 1) name = `${wish}_${n}`;
    used.set(name, value);
    found.push({ id: words.id, from, to, name });
  };

  for (const [id, from, to, name] of tableRows(texts)) add(texts.find((one) => one.id === id)!, from, to, name);
  for (const words of texts) {
    // Long lines are the wording of a page, not its facts.
    if (words.text.length > 400) continue;
    let start = 0;
    for (const line of words.text.split("\n")) {
      const at = start;
      start += line.length + 1;
      const label = labelOf(words, texts), pair = LABELLED.exec(line);
      if (pair && /\d|@/.test(pair[2])) { add(words, at + line.length - pair[2].length, at + line.length, nameFrom(pair[1])); continue; }
      if (line.length > 90) continue;
      for (const [kind, form] of [["email", EMAIL], ["date", DATE], ["amount", MONEY]] as const) {
        for (const hit of line.matchAll(form)) add(words, at + hit.index, at + hit.index + hit[0].trimEnd().length, line.trim() === hit[0].trim() && label ? nameFrom(label) : nameFrom(line.slice(0, hit.index).replace(/\b(?:on|of|from|to|at)\s*$/i, ""), kind));
      }
      if (label?.trim().endsWith(":") && /\d/.test(line) && line.length <= 60) add(words, at, at + line.length, nameFrom(label));
    }
  }
  const order = new Map(texts.map((words, i) => [words.id, i]));
  return found.sort((a, b) => order.get(a.id)! - order.get(b.id)! || a.from - b.from);
}

/** The words that name a value: on the same line at its left, or right above it. */
function labelOf(words: Words, texts: Words[]): string | undefined {
  const isLabel = (one: Words) => one !== words && one.page === words.page && one.text.length < 40 && !one.text.includes("\n") && /^\p{L}[^\d]*$/u.test(one.text);
  const beside = texts.filter((one) => isLabel(one) && Math.abs(one.y - words.y) < 3 && one.x < words.x).at(-1);
  const above = texts.filter((one) => isLabel(one) && Math.abs(one.x - words.x) < 3 && words.y - one.y > 0 && words.y - one.y < words.font_size * 2.2).at(-1);
  return (above?.text.trim().endsWith(":") ? above : beside ?? above)?.text;
}

/** Finds the line with the names of the columns that has the most rows under it. */
function tableRows(texts: Words[]): [id: string, from: number, to: number, name: string][] {
  const lines: Words[][] = [];
  for (const words of texts) {
    const last = lines.at(-1);
    if (last && last[0].page === words.page && Math.abs(last[0].y - words.y) <= 2) last.push(words);
    else lines.push([words]);
  }
  const isHead = (line: Words[]) => line.length >= 3 && line.every(({ text }) => text.length < 30 && /^\p{L}[^\d]*$/u.test(text.trim()));
  const middle = (words: Words) => words.x + Math.max(...words.text.split("\n").map((line) => line.length)) * words.font_size * 0.25;
  let best: [string, number, number, string][] = [], most = 1;
  lines.forEach((head, at) => {
    const names = head.map(({ text }) => nameFrom(text));
    if (!isHead(head) || new Set(names).size < names.length) return;
    const out: typeof best = [];
    let row = 0, last = head[0].y;
    for (const line of lines.slice(at + 1)) {
      if (line[0].page !== head[0].page || line[0].y - last > head[0].font_size * 8) break;
      // A sum has fewer parts than a row.
      if (line.length < Math.max(3, head.length - 1) || !line.some(({ text }) => /\d/.test(text))) continue;
      const places = line.map((words, i) => i === 0 ? 0 : head.reduce((near, one, k) => Math.abs(middle(one) - middle(words)) < Math.abs(middle(head[near]) - middle(words)) ? k : near, 0));
      if (new Set(places).size < places.length) continue;
      line.forEach((words, i) => out.push([words.id, 0, words.text.length, `lines[${row}].${names[places[i]]}`]));
      row += 1;
      last = line[0].y;
    }
    // One row is a line of labels with their values.
    if (row > most) { best = out; most = row; }
  });
  return best;
}
