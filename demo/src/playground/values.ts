/** How the form reads a value: its name in words, the field it needs, and the number or the rows in typed text. */

export type Step = string | number;
export type Row = Record<string, unknown>;
/** `json` is a value that only the JSON view can show, such as a list inside a list. */
export type Kind = "text" | "number" | "switch" | "date" | "group" | "list" | "json";

export const isObject = (value: unknown): value is Row => !!value && typeof value === "object" && !Array.isArray(value);
export const isPlain = (value: unknown) => value === null || typeof value !== "object";

export const pathOf = (steps: Step[]) =>
  steps.reduce<string>((path, step) => (typeof step === "number" ? `${path}[${step}]` : path ? `${path}.${step}` : step), "");

/** The same path without row numbers: `lines[2].rate` gives `lines[].rate`. */
export const bare = (path: string) => path.replace(/\[\d+\]/g, "[]");
export const isIn = (path: string, parent: string) => path === parent || path.startsWith(`${parent}.`) || path.startsWith(`${parent}[`);
/** True when one path is a part of the other. `lines[]` stands for every line. */
export function touches(a: string, b: string): boolean {
  if (a.includes("[]") || b.includes("[]")) [a, b] = [bare(a), bare(b)];
  return isIn(a, b) || isIn(b, a);
}

const SPELLED = "ID URL PO SKU VAT PAN UPI IFSC IBAN BIC SWIFT EAN GTIN ISBN API kg km cm mm ml kW kWh kWp kVA MW Nr Dr Mr Mrs Pcs";
const SHORT = new Map(SPELLED.split(" ").map((word) => [word.toLowerCase(), word]));
/** Nobody can say `hsn` or `hdmi`, so they are short forms too. */
const UNSAYABLE = /^(?:[^aeiouy\P{Ll}]{2,5}|(?!s[ct]r|sp[lrh]|sch|[cpst]hr)[^aeiouy\P{Ll}]{3}\p{Ll}*)$/u;

/** `site_name` and `siteName` become "Site name". Short forms keep their spelling. */
export function label(key: string): string {
  const words = key.replace(/([\p{Ll}\d])(\p{Lu})/gu, "$1 $2").split(/[\s_.-]+/).filter(Boolean);
  if (!words.length) return "No name";
  return words
    .map((word, i) => {
      const spelled = SHORT.get(word.toLowerCase()) ?? (/^\p{Lu}{2,}\d*$/u.test(word) || (UNSAYABLE.test(word) && /^[\x00-\x7f]+$/.test(word)) ? word.toUpperCase() : null);
      if (spelled) return spelled;
      return i ? word.toLowerCase() : word.charAt(0).toUpperCase() + word.slice(1).toLowerCase();
    })
    .join(" ");
}

/** Short forms such as SKU and kWh keep their letters. */
const isSpelled = (name: string) => /\p{Lu}/u.test(name.split(" ")[0].slice(1));
/** A name inside a sentence, and at the start of one. */
export const within = (name: string) => (isSpelled(name) ? name : name.charAt(0).toLowerCase() + name.slice(1));
export const capital = (name: string) => (isSpelled(name) ? name : name.charAt(0).toUpperCase() + name.slice(1));

/** What one entry of a list is called: `lines` gives "line". A name such as `signed` has no plural, then it is `other`. */
export function singular(key: string, other?: string): string {
  const word = within(label(key));
  if (/ies$/.test(word)) return `${word.slice(0, -3)}y`;
  if (/(ch|sh|x|ss|us)es$/.test(word)) return word.slice(0, -2);
  return /[^su]s$/.test(word) ? word.slice(0, -1) : word === "people" ? "person" : other ?? word;
}

export const isColour = (value: unknown) => typeof value === "string" && /^#(?:[\da-f]{3}|[\da-f]{6})$/i.test(value);
/** A picture or a font that lies in the text itself. */
export const isInline = (value: unknown): value is string => typeof value === "string" && value.length > 200 && value.startsWith("data:");
export const isFileName = (value: unknown) => typeof value === "string" && /^[^\n/]+\.(?:png|jpe?g|gif|webp|svg|ttf|otf|woff2?)$/i.test(value);

/** True for a day that exists, written like 2026-12-23. */
export function isDate(value: unknown): boolean {
  if (typeof value !== "string" || !/^\d{4}-\d\d-\d\d$/.test(value)) return false;
  const day = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(day.getTime()) && day.toISOString().startsWith(value);
}

/** 2026-12-23 as people write it: "23 December 2026", or shorter in a narrow cell. */
export const inWords = (day: string, short = false) => new Date(`${day}T00:00:00Z`).toLocaleDateString(undefined, { dateStyle: short ? "medium" : "long", timeZone: "UTC" });

export function kindOf(value: unknown): Kind {
  if (typeof value === "number") return "number";
  if (typeof value === "boolean") return "switch";
  if (Array.isArray(value)) return value.every(isPlain) || value.every(isObject) ? "list" : "json";
  if (isObject(value)) return "group";
  return isDate(value) ? "date" : "text";
}

/**
 * Reads a number the way people write it: "1,71,000.00", "₹ 250", "(12.50)", "1.234,50".
 * Null when it is not surely a number. A wrong number is worse than a question.
 */
export function readNumber(text: string): number | null {
  const [, open, minus, body, close] = /^(\()?\s*([-−+])?\s*(?:(?:Rs\.?|INR|USD|EUR|GBP|AED|[₹$€£¥])\s*)?([\d.,' ’\u00a0\u202f]*\d[\d.,]*(?:e[-+]?\d+)?)\s*(?:INR|USD|EUR|GBP|AED|[₹€£]|\/-)?\s*(\))?$/i.exec(text.trim()) ?? [];
  if (!body || !open !== !close) return null;
  const grouped = body.replace(/[' ’\u00a0\u202f]/g, " ");
  let plain: string;
  if (/^\d*\.?\d+\.?(e[-+]?\d+)?$/i.test(grouped)) plain = grouped;
  else if (/^[1-9]\d{0,2}(,\d{2,3})*,\d{3}(\.\d*)?$/.test(grouped)) plain = grouped.replace(/,/g, "");
  else if (/^[1-9]\d{0,2}( \d{3})+([.,]\d*)?$/.test(grouped)) plain = grouped.replace(/ /g, "").replace(",", ".");
  else if (/^[1-9]\d{0,2}(\.\d{3})+,\d*$/.test(grouped)) plain = grouped.replace(/\./g, "").replace(",", ".");
  else if (/^\d+,\d+$/.test(grouped)) plain = grouped.replace(",", ".");
  else return null;
  const number = Number(plain);
  if (!Number.isFinite(number)) return null;
  return open || (minus && minus !== "+") ? 0 - number : number;
}

/** A number as the page prints it: with a `grouping` such as "en-IN" it is 1,71,000. `readNumber` reads both. */
export const digits = (value: number, grouping?: string) => (grouping ? value.toLocaleString(grouping, { maximumFractionDigits: 20 }) : String(value));
/** How many characters a number needs in a column. The noise of a sum, such as 20.700000000000003, gets the room of a "…". */
export function room(value: number, grouping?: string): number {
  const short = digits(Number(value.toPrecision(12)), grouping).length;
  return Math.min(short + 2, digits(value, grouping).length);
}

/** Adds without the noise of binary numbers: 0.1 and 0.2 make 0.3. */
export function plus(value: number, by: number): number {
  const places = (number: number) => String(number).split(".")[1]?.length ?? 0;
  return Number((value + by).toFixed(Math.max(places(value), places(by))));
}

/** What to keep for an empty field of an unknown kind: a plain number as a number, other text as text. */
export function readAny(text: string): unknown {
  if (text === "") return null;
  return text.length <= 15 && String(Number(text)) === text ? Number(text) : text;
}

/** The cells that a spreadsheet puts on the clipboard: tabs between cells, quotes around a cell with line breaks. */
export function readRows(text: string): string[][] {
  const rows: string[][] = [[]];
  for (const [, quoted, bare, end] of text.matchAll(/(?:"((?:[^"]|"")*)"|([^\t\r\n]*))(\t|\r\n|\r|\n|$)/g)) {
    rows.at(-1)!.push(quoted === undefined ? bare.trim() : quoted.replace(/""/g, '"'));
    if (!end) break;
    if (end !== "\t") rows.push([]);
  }
  while (rows.length > 1 && rows.at(-1)!.every((cell) => cell === "")) rows.pop();
  return rows;
}

/** A text such as "High", but not one that stands for a number that nobody has. */
const isName = (text: string) => /\p{L}{2}/u.test(text) && !/\d|^(?:na|nan|null|none)$/i.test(text);
/** The numbers of a pasted column or line, or of "16.2, 17.1, 17.4". A name above the column is left out. */
export function readList(text: string): string[] {
  const cells = readRows(text.replace(/[[\]]/g, "").replace(/,[^\S\n]*$/gm, "")).flat().filter(Boolean);
  if (cells.length === 1 && readNumber(cells[0]) === null) {
    for (const by of [/;/, /,\s+/, /\s+/, /,/]) {
      const parts = cells[0].split(by).map((part) => part.trim()).filter(Boolean);
      if (parts.length > 1 && parts.every((part) => readNumber(part) !== null)) return parts;
    }
  }
  return isName(cells[0] ?? "") && cells.slice(1).some((cell) => readNumber(cell) !== null) ? cells.slice(1) : cells;
}
