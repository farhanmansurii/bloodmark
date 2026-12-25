/** Reads a spreadsheet, Excel or CSV, as one name for each column and the cells of each line. */

import { BUILT_IN, isDate, tidy, whenOf, writeDate, writeNumber, type When } from "./cells.ts";
import { unzip } from "./unzip.ts";

/** `text` is what people see in the cell. `number` and `when` are there when the file says that it is one. */
export type Cell = { text: string; number?: number; percent?: boolean; when?: When; /** Why the cell cannot be used. */ wrong?: string };
/** `line` counts from 1, as beside the lines in Excel. */
export type SheetLine = { line: number; cells: Cell[] };
export type Sheet = { name: string; /** All sheets of the file. */ names: string[]; columns: string[]; lines: SheetLine[]; notes: string[] };

/** A file that cannot be read. The message says what to do. */
export class SheetError extends Error {}

const EMPTY: Cell = { text: "" };
const isEmpty = (cell?: Cell) => !cell || (!cell.text && !cell.wrong);

/* XML, as far as Excel writes it */

const ENTITIES: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'" };
const plain = (text: string) => text.replace(/&(?:#x([\da-f]+)|#(\d+)|(\w+));/gi, (all, hex, dec, name) => (hex ? String.fromCodePoint(parseInt(hex, 16)) : dec ? String.fromCodePoint(Number(dec)) : ENTITIES[name] ?? all));
/** Excel writes some letters as `_x000D_`. */
const words = (text: string) => plain(text).replace(/_x([\dA-F]{4})_/gi, (_, hex) => String.fromCharCode(parseInt(hex, 16))).replace(/\r\n?/g, "\n");
type Attributes = Record<string, string>;
function walk(xml: string, open: (name: string, attributes: Attributes) => void, close: (name: string, text: string) => void) {
  const TAG = /<!--[\s\S]*?-->|<!\[CDATA\[([\s\S]*?)\]\]>|<\?[\s\S]*?\?>|<(\/?)(?:[\w.-]+:)?([\w.-]+)((?:\s+[\w:.-]+\s*=\s*(?:"[^"]*"|'[^']*'))*)\s*(\/?)>/g;
  let text = "", from = 0;
  for (let found = TAG.exec(xml); found; found = TAG.exec(xml)) {
    const [, data, ends, name, inside, alone] = found;
    text += xml.slice(from, found.index);
    from = TAG.lastIndex;
    if (data !== undefined) text += data.replace(/&/g, "&amp;");
    if (!name) continue;
    if (!ends) {
      const attributes: Attributes = {};
      for (const [, key, one, two] of inside.matchAll(/([\w:.-]+)\s*=\s*(?:"([^"]*)"|'([^']*)')/g)) attributes[key.replace(/^(?!r:|xml).*:/, "")] = plain(one ?? two);
      text = "";
      open(name, attributes);
    }
    if (ends || alone) { close(name, text); text = ""; }
  }
}

/* Excel */

const MARK_OLD = [0xd0, 0xcf, 0x11, 0xe0];
const letters = (ref: string) => { let n = 0; for (const c of ref) { const code = c.charCodeAt(0) - 64; if (code < 1 || code > 26) break; n = n * 26 + code; } return n - 1; };

async function readExcel(bytes: Uint8Array, wanted?: string): Promise<{ name: string; names: string[]; lines: SheetLine[]; notes: string[] }> {
  const files = unzip(bytes);
  const read = async (name: string) => { const file = files?.get(name); return file ? new TextDecoder().decode(await file()) : undefined; };
  const folder = (path: string) => path.replace(/[^/]*$/, "");
  const follow = async (path: string) => {
    const all = new Map<string, { type: string; to: string }>();
    const xml = await read(`${folder(path)}_rels/${path.slice(folder(path).length)}.rels`);
    if (xml) walk(xml, (name, one) => {
      if (name !== "Relationship") return;
      const to = one.Target.startsWith("/") ? one.Target.slice(1) : new URL(one.Target, `file:///${folder(path)}`).pathname.slice(1);
      all.set(one.Id, { type: one.Type.replace(/.*\//, ""), to: decodeURIComponent(to) });
    }, () => {});
    return all;
  };
  const book = [...(await follow("")).values()].find((one) => one.type === "officeDocument")?.to ?? "xl/workbook.xml";
  const bookXml = book.endsWith(".xml") ? await read(book) : undefined;
  if (!bookXml) throw new SheetError(`This file is no Excel file that Bloodmark can read. Save it as "Excel Workbook (.xlsx)" or as "CSV UTF-8".`);

  const sheets: { name: string; id: string; hidden: boolean }[] = [];
  let from1904 = false;
  walk(bookXml, (name, one) => {
    if (name === "workbookPr") from1904 = one.date1904 === "1" || one.date1904 === "true";
    if (name === "sheet") sheets.push({ name: one.name, id: one["r:id"] ?? Object.entries(one).find(([key]) => /:?id$/.test(key))?.[1] ?? "", hidden: Boolean(one.state && one.state !== "visible") });
  }, () => {});
  const links = await follow(book), linked = (type: string) => [...links.values()].find((one) => one.type === type)?.to;
  const names = sheets.map((one) => one.name), notes: string[] = [];
  const chosen = wanted === undefined ? sheets.find((one) => !one.hidden) ?? sheets[0] : sheets.find((one) => one.name === wanted) ?? sheets.find((one) => one.name.trim().toLowerCase() === wanted.trim().toLowerCase());
  if (!chosen) throw new SheetError(`There is no sheet "${wanted}". The file has: ${names.join(", ")}.`);
  if (wanted === undefined && sheets.filter((one) => !one.hidden).length > 1) notes.push(`The file has more than one sheet. This is "${chosen.name}". The others are ${names.filter((one) => one !== chosen.name).map((one) => `"${one}"`).join(", ")}.`);

  const strings: string[] = [];
  let sound = false, text = "";
  walk((await read(linked("sharedStrings") ?? "")) ?? "", (name) => { if (name === "si") text = ""; if (name === "rPh") sound = true; }, (name, inside) => {
    // The sounds of Japanese signs are not a part of the words.
    if (name === "rPh") sound = false;
    if (name === "t" && !sound) text += words(inside);
    if (name === "si") strings.push(text);
  });
  const formats: Record<number, string> = {}, styles: string[] = [];
  let inCells = false;
  walk((await read(linked("styles") ?? "")) ?? "", (name, one) => {
    if (name === "numFmt") formats[Number(one.numFmtId)] = one.formatCode;
    if (name === "cellXfs") inCells = true;
    if (name === "xf" && inCells) styles.push(one.numFmtId ?? "0");
  }, (name) => { if (name === "cellXfs") inCells = false; });
  const formatOf = (style?: string) => { const id = Number(styles[Number(style ?? 0)] ?? 0); return formats[id] ?? BUILT_IN[id] ?? ""; };

  const lines: SheetLine[] = [];
  let line = 0, column = -1, hidden = 0, now: Attributes = {}, value: string | undefined, formula = false, words_ = "";
  const make = (): Cell => {
    if (now.t === "inlineStr") return { text: words_.trim() };
    if (value === undefined || value === "") return formula && now.t !== "str" ? { text: "", wrong: "has a formula without a result. Open the file in Excel and save it there" } : EMPTY;
    if (now.t === "s") return { text: (strings[Number(value)] ?? "").trim() };
    if (now.t === "str") return { text: words(value).trim() };
    if (now.t === "e") return { text: plain(value), wrong: `has the error ${plain(value)}` };
    if (now.t === "b") return { text: value === "1" ? "TRUE" : "FALSE" };
    if (now.t === "d") {
      const [year, month, day, hour = 0, minute = 0, second = 0] = value.split(/[-T:Z.]/).map(Number);
      const when = { year, month, day, hour, minute, second };
      return { text: writeDate(when, 0, hour || minute ? "date h:mm" : "date"), when };
    }
    const number = tidy(Number(value)), format = formatOf(now.s);
    if (!Number.isFinite(number)) return { text: value, wrong: "has a number that cannot be read" };
    if (!isDate(format)) return { text: writeNumber(number, format), number, ...(/%/.test(format.replace(/"[^"]*"|\\./g, "")) && { percent: true }) };
    if (/\[[hms]+\]/i.test(format) || number < 1) return { text: writeDate(whenOf(Math.max(0, number), false), number, format) };
    const when = whenOf(number, from1904);
    return { text: writeDate(when, number, format), when };
  };
  const path = links.get(chosen.id)?.to, xml = path && (await read(path));
  if (!xml) throw new SheetError(`The sheet "${chosen.name}" has no cells.`);
  walk(xml, (name, one) => {
    if (name === "row") {
      line = one.r ? Number(one.r) : line + 1;
      column = -1;
      lines.push({ line, cells: [] });
      if (one.hidden === "1" || one.hidden === "true") hidden += 1;
    } else if (name === "c") {
      now = one; value = undefined; formula = false; words_ = "";
      column = one.r ? letters(one.r) : column + 1;
    } else if (name === "f") formula = true;
    else if (name === "rPh") sound = true;
  }, (name, inside) => {
    if (name === "v") value = plain(inside);
    else if (name === "rPh") sound = false;
    else if (name === "t" && !sound) words_ += words(inside);
    else if (name === "c") lines.at(-1)!.cells[column] = make();
  });
  if (hidden) notes.push(`${hidden} hidden ${hidden === 1 ? "line is" : "lines are"} used too, such as lines that a filter hides. Delete them in the file when they should make no PDF.`);
  return { name: chosen.name, names, lines, notes };
}

/* CSV */

function readCsv(bytes: Uint8Array): { lines: SheetLine[]; notes: string[] } {
  const notes: string[] = [];
  let text: string;
  if (bytes[0] === 0xff && bytes[1] === 0xfe) text = new TextDecoder("utf-16le").decode(bytes);
  else if (bytes[0] === 0xfe && bytes[1] === 0xff) text = new TextDecoder("utf-16be").decode(bytes);
  else try { text = new TextDecoder("utf-8", { fatal: true }).decode(bytes); } catch {
    text = new TextDecoder("windows-1252").decode(bytes);
    notes.push(`The file is not in UTF-8, so its letters are read as those of Western Europe. Look at the names. When they are wrong, save it as "CSV UTF-8".`);
  }
  if (text.includes("\0")) throw new SheetError("This is no spreadsheet. Bloodmark reads .xlsx and .csv.");
  const said = /^sep=(.)\r?\n/i.exec(text);
  if (said) text = text.slice(said[0].length);
  // The sign between the cells stands equally often in most lines. A comma is also a part of numbers, so it comes last.
  const some = text.slice(0, 20000).replace(/"(?:[^"]|"")*"/g, "").split(/\r\n?|\n/).filter((line) => line.trim()).slice(0, 20);
  const score = (sign: string) => {
    const counts = some.map((line) => line.split(sign).length - 1).filter(Boolean);
    return Math.max(0, ...counts.map((count) => counts.filter((one) => one === count).length));
  };
  const between = said?.[1] ?? [";", "\t", "|", ","].map((sign) => [sign, score(sign)] as const).reduce((best, one) => (one[1] > best[1] ? one : best))[0];

  const lines: SheetLine[] = [];
  let cells: Cell[] = [], cell = "", quoted = false, was = false, line = 1, started = 1;
  const endCell = () => { cells.push({ text: (was ? cell : cell.trim()).replace(/\r\n?/g, "\n").trim() }); cell = ""; was = false; };
  const endLine = () => { endCell(); lines.push({ line: started, cells }); cells = []; started = line; };
  for (let i = 0; i < text.length; i += 1) {
    const c = text[i];
    if (c === "\n") line += 1;
    if (quoted) {
      if (c !== '"') cell += c;
      else if (text[i + 1] === '"') { cell += c; i += 1; } else quoted = false;
    } else if (c === '"' && !cell.trim() && !was) { quoted = true; was = true; cell = ""; }
    else if (c === between) endCell();
    else if (c === "\n" || (c === "\r" && text[i + 1] !== "\n")) { if (c === "\r") line += 1; endLine(); }
    else if (c !== "\r") cell += c;
  }
  if (quoted) throw new SheetError(`The quote that opens in line ${started} never ends.`);
  if (cell || cells.length) endLine();
  return { lines, notes };
}

/** `sheet` names one of several sheets. Without it, the first visible one is read. */
export async function readSheet(bytes: Uint8Array, { sheet }: { sheet?: string } = {}): Promise<Sheet> {
  if (MARK_OLD.every((byte, i) => bytes[i] === byte)) throw new SheetError(`This is an Excel file of the old kind (.xls), or it is locked with a password. Save it as "Excel Workbook (.xlsx)" without a password.`);
  const excel = bytes[0] === 0x50 && bytes[1] === 0x4b;
  let found: Awaited<ReturnType<typeof readExcel>>;
  try { found = excel ? await readExcel(bytes, sheet) : { name: "", names: [], ...readCsv(bytes) }; } catch (error) {
    if (error instanceof SheetError) throw error;
    throw new SheetError("This Excel file is damaged, or this program is too old to read it. Save it again, or save it as CSV UTF-8.", { cause: error });
  }
  const { name, names, notes } = found;
  const full = found.lines.filter((one) => one.cells.some((cell) => !isEmpty(cell)));
  // A title can stand above the names of the columns. It fills fewer cells than they do.
  const count = ({ cells }: SheetLine) => cells.filter((cell) => !isEmpty(cell)).length;
  const most = Math.max(0, ...full.slice(0, 10).map(count));
  const at = full.findIndex((one) => count(one) * 2 > most);
  if (at < 0) throw new SheetError(name ? `The sheet "${name}" is empty.` : "The file is empty.");
  if (at > 0) notes.push(`The names of the columns are taken from line ${full[at].line}. What is above them is not used.`);
  const lines = full.slice(at + 1), wide = Math.max(...full.slice(at).map(({ cells }) => cells.length));
  const columns = Array.from({ length: wide }, (_, i) => full[at].cells[i]?.text.replace(/\s+/g, " ") ?? "");
  for (const [i, column] of columns.entries()) if (!column && lines.some(({ cells }) => !isEmpty(cells[i]))) notes.push(`Column ${letterOf(i)} has cells but no name, so it is not used.`);
  if (!lines.length) throw new SheetError("There are only the names of the columns, and no lines below them.");
  return { name, names, columns, lines: lines.map(({ line, cells }) => ({ line, cells: columns.map((_, i) => cells[i] ?? EMPTY) })), notes };
}
/** 0 is A and 26 is AA. */
export const letterOf = (index: number): string => (index < 26 ? "" : letterOf(Math.floor(index / 26) - 1)) + String.fromCharCode(65 + (index % 26));
