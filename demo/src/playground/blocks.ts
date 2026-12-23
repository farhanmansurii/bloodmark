/** What "Insert" puts on a page: a text, a table or a graph with the data that is there. And its place, on the page and in the template text. */

import { formatJson, mapJson, type Box } from "@bloodmark/core";
import { isColour, isFileName, isInline, isObject, isPlain, label, type Row } from "./values.ts";

export type Kind = "text" | "table" | "bar" | "hbar" | "line";
/** A list of the data that has entries, with its path such as `boat.days`. */
export type List = { path: string; rows: unknown[] };
export type Place = { x: number; y: number; w: number };

/** For data that has no list yet. */
export const ROWS = [{ name: "First", amount: 12 }, { name: "Second", amount: 8 }, { name: "Third", amount: 15 }];

/** A name that a formula can use. */
const NAME = /^[A-Za-z_]\w*$/;
const under = (path: string, key: string) => (path ? `${path}.${key}` : key);
/** Words that someone can read: not a colour, and not the name of a file. */
const isWords = (value: unknown) => typeof value === "string" && !!value.trim() && !isColour(value) && !isFileName(value) && !isInline(value);
/** Numbers with gaps are numbers too. */
const isNumbers = (values: unknown[]) => values.some((value) => typeof value === "number") && values.every((value) => value === undefined || value === null || typeof value === "number");

/** A list inside a list belongs to its entry, so it is not one of these. */
export function listsIn(data: unknown, path = ""): List[] {
  if (!isObject(data)) return [];
  return Object.entries(data).flatMap(([key, value]) => {
    if (!NAME.test(key)) return [];
    if (!Array.isArray(value)) return listsIn(value, under(path, key));
    return value.length && (value.every(isObject) || value.every(isPlain)) ? [{ path: under(path, key), rows: value }] : [];
  });
}

function firstText(data: unknown, path = ""): { path: string; text: string } | undefined {
  if (!isObject(data)) return;
  for (const [key, value] of Object.entries(data)) {
    if (!NAME.test(key)) continue;
    const found = isWords(value) ? { path: under(path, key), text: value as string } : firstText(value, under(path, key));
    if (found) return found;
  }
}

/** The fields of the first row that fit into a cell. A field that some rows do not have needs a formula, so it needs a name that a formula can use. */
function fieldsOf({ rows }: List) {
  if (!isObject(rows[0])) return [];
  return Object.keys(rows[0]).flatMap((key) => {
    const values = rows.map((row) => (row as Row)[key]);
    const always = !values.includes(undefined);
    if (!values.every((value) => value === undefined || (isPlain(value) && !isInline(value))) || !(always || NAME.test(key))) return [];
    const numbers = isNumbers(values);
    return [{
      key, always, numbers, words: values.some(isWords), named: NAME.test(key), full: values.every((value) => typeof value === "number"),
      // 1, 2, 3 or the years: these numbers name the rows. Nobody adds them up.
      counts: numbers && values.length > 2 && values.every((value, i) => value === (values[0] as number) + i),
    }];
  });
}

/** What a graph draws of each row, and what it calls the row. */
function drawn(list: List) {
  if (isNumbers(list.rows)) return { value: "item" };
  const fields = fieldsOf(list).filter(({ named }) => named);
  const numbers = fields.filter((field) => field.numbers);
  const value = numbers.find((field) => !field.counts) ?? numbers[0];
  const name = fields.find((field) => field.words) ?? numbers.find((field) => field.counts && field !== value);
  if (value) return { value: value.key + (value.always ? "" : " ?? null"), label: name && `{{${name.key}${name.always ? "" : ' ?? ""'}}}` };
}

/** The list for a block: the one that someone chose, else the one that fits best. */
export function listFor(kind: Kind, lists: List[], chosen?: string | null): List | undefined {
  const fit = lists.filter((list) => (kind === "table" ? fieldsOf(list).length : drawn(list)));
  const best = kind === "table" ? fit.toSorted((a, b) => b.rows.length - a.rows.length)[0] : fit[0];
  return fit.find(({ path }) => path === chosen) ?? best;
}

/** The lines that a lying bar needs for the name beside it. A long name takes some room of the rows around it, as in the engine. */
function linesOf(list: List, w: number): number {
  const name = fieldsOf(list).find((field) => field.words)?.key;
  if (!name) return 1;
  const lines = list.rows.map((row) => Math.ceil((String((row as Row)[name] ?? "").length * 4.4) / (w * 0.4)));
  return lines.reduce((most, now, i) => Math.max(most, i ? (lines[i - 1] + now) / 2 : 1), 1);
}
const stepOf = (list: List, w: number) => linesOf(list, w) * 9.6 + 8.4;

/** Why a graph of this list cannot be read on one page. `room` is the height between the margins. */
export function tooLong(kind: Kind, list: List, { w, room }: { w: number; room: number }): string | undefined {
  const most = kind === "bar" ? Math.floor(w / 0.9) : kind === "hbar" ? Math.floor(room / (linesOf(list, w) * 9.6 + 0.4)) : Infinity;
  return list.rows.length > most ? `${list.rows.length} rows are too many for ${kind === "bar" ? "bars" : "lying bars"}` : undefined;
}

/** How much of the page a block takes. A long table or text goes on for as long as it needs, but not on more than one page here. */
export function heightOf(kind: Kind, list: List | undefined, data: unknown, { w, room }: { w: number; room: number }): number {
  if (kind === "text") {
    const lines = (firstText(data)?.text ?? "").split("\n").reduce((sum, line) => sum + Math.max(1, Math.ceil((line.length * 6) / w)), 0);
    return Math.min(room, lines * 17);
  }
  if (kind === "table") return Math.min(room, 22 + 18 * (list!.rows.length + 1));
  return kind === "hbar" ? Math.min(room, Math.ceil(stepOf(list!, w) * list!.rows.length)) : Math.min(room, 180);
}

/** The element for the template, filled with values that the data has. */
export function blockFor(kind: Kind, list: List | undefined, data: unknown, { x, y, w }: Place = { x: 48, y: 48, w: 499 }, h = 180): Row {
  if (kind === "text") {
    const { path, text } = firstText(data) ?? {};
    if (!text) return { type: "text", x, y, max_width: w, font_size: 12, text: "Your words" };
    const long = text.length > 80 || text.includes("\n");
    return { type: "text", x, y, max_width: w, font_size: 12, ...(long ? { line_height: 1.4, markdown: `{{${path}}}` } : { text: `{{${path}}}` }) };
  }
  const rows = `{{${list!.path}}}`;
  if (kind !== "table") {
    const { value, label: name } = drawn(list!)!;
    return { type: "graph", kind, x, y, w, h, rows, label: name, series: [{ value }] };
  }
  const fields = fieldsOf(list!);
  const sum = fields.findLast((field) => field.full && field.named && !field.counts);
  // Numbers need little room, the words get the rest. With many columns, all share the width.
  const slim = fields.reduce((sum, field) => sum + (field.numbers ? 70 : 90), 0) <= w && { width: 70 };
  return {
    type: "table", x, y, w, rows,
    columns: fields.map(({ key, always, numbers }) => ({ ...(always ? { key } : { value: `${key} ?? ""` }), label: label(key), ...(numbers && { ...slim, align: "right" }) })),
    footer: sum && [{ label: "Total", value: `sum(${sum.key})`, bold: true }],
  };
}

/** The value of a new element that people change first, as a path inside it. */
export const firstOf = (block: Row) => (block.type === "table" ? "columns[0].label" : block.type === "graph" ? "series[0].value" : block.markdown ? "markdown" : "text");

/* Its place on the page */

/** A page of the template and its place in it, such as `pages[1]`. */
export type Sheet = { path: string; page: Row };
const MARGIN = 48;
const GAP = 24;
const A4 = { w: 595.28, h: 841.89 };

/** Every page that can take an element. A `repeat` and an `if` hold pages of their own. */
export function sheetsIn(pages: unknown, path = "pages"): Sheet[] {
  if (!Array.isArray(pages)) return [];
  return pages.flatMap((page, i) => (!isObject(page) ? [] : Array.isArray(page.elements) ? [{ path: `${path}[${i}]`, page }] : sheetsIn(page.pages, `${path}[${i}].pages`)));
}

/** The free place on the page in view, under everything that stands there. Without room for a block, it goes to the top of a new page. */
export function placeOn(sheets: Sheet[], sizes: { w: number; h: number }[], boxes: Box[][], view: number) {
  const first = boxes.map((list) => list.find(({ id }) => id.startsWith("pages["))?.id ?? "");
  // One page of the template prints more than one page for a long table, or in a `repeat`. An empty page has no boxes that tell where it comes from.
  let from = -1;
  const sheetOf = first.map((id) => {
    const own = sheets.findIndex(({ path }) => id.startsWith(`${path}.`));
    return (from = own < 0 ? from + 1 : own);
  });
  const at = Math.min(sheetOf[view] ?? 0, sheets.length - 1);
  const { path, page: { margins } } = sheets[at];
  const { w, h } = sizes[view] ?? A4;
  const [top, right, bottom, left] = ["top", "right", "bottom", "left"].map((side) => Number(isObject(margins) ? margins[side] : margins) || MARGIN);
  // What prints at the foot of every page ends the room, or no page would have any.
  const foot = Math.min(h - bottom, ...(boxes[view] ?? []).filter(({ id, y }) => id.startsWith("every_page") && y > h / 2).map(({ y }) => y));
  // What stands in the margin takes no room, such as the number of the page. A frame around the page takes none either.
  const inTheWay = (boxes[view] ?? []).filter((box) => box.y < foot && !(box.y <= top && box.y + box.h >= foot));
  const y = inTheWay.length ? Math.max(top, Math.ceil(Math.max(...inTheWay.map((box) => box.y + box.h)) + GAP)) : top;
  // An element prints on the first page of its sheet. In a `repeat`, the page of each entry starts with the same element.
  const start = sheetOf.indexOf(at);
  const isFirst = !boxes.length || start === view || (path.includes(".pages[") && first[start] === first[view]);
  return { sheet: path, x: left, w: Math.floor(w - left - right), top, y, room: Math.floor(foot - top), hasRoom: (height: number) => isFirst && y + height <= foot };
}

/* Its place in the text */

/** Puts a value into a list, after the item before `nth`. All other letters of the text stay. */
function putItem(text: string, list: string, nth: number, value: unknown): string {
  const spots = mapJson(text);
  const before = spots.get(`${list}[${nth - 1}]`);
  const { start, end } = before ?? spots.get(list)!;
  const lead = text.slice(text.lastIndexOf("\n", start - 1) + 1, start);
  const pad = /^[^\S\n]*/.exec(lead)![0];
  const written = (pad: string, width = 112 - pad.length) => formatJson([value], width).split("\n").slice(1, -1).map((line) => line.slice(2)).join(`\n${pad}`);
  if (!before) return `${text.slice(0, start)}[\n${pad}  ${written(`${pad}  `)}\n${pad}]${text.slice(end)}`;
  return text.slice(0, end) + (lead.trim() ? `, ${written(pad, Infinity)}` : `,\n${pad}${written(pad)}`) + text.slice(end);
}

/** The template text with the element as the last one of the page at `sheet`, or alone on a new page after it. */
export function putElement(template: string, sheet: string, next: boolean, element: Row): { text: string; path: string } {
  let text = template.replace(/\r\n?/g, "\n");
  const read = (path: string) => path.match(/\w+/g)!.reduce((node, step) => node[step], JSON.parse(text));
  if (next) {
    const [, list, nth] = /^(.*)\[(\d+)\]$/.exec(sheet)!;
    const { size, margins, landscape, fill } = read(sheet);
    text = putItem(text, list, Number(nth) + 1, { size, margins, landscape, fill, elements: [] });
    sheet = `${list}[${Number(nth) + 1}]`;
  }
  const list = `${sheet}.elements`;
  const nth = read(list).length;
  return { text: putItem(text, list, nth, element), path: `${list}[${nth}]` };
}
