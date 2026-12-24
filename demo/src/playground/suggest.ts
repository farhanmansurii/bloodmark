/** What can stand between {{ and }}: the fields of the data with their value now, then the functions. */

import { isObject } from "./values.ts";

/** One name for each entry of a list, inside a repeat with its own names and elements. In a row of a graph or a table (`open`), each field of the entry also has a name of its own. */
export type Loop = { each: string | unknown[]; as: string; let?: unknown; inside?: unknown; open?: boolean };
export type Choice = {
  name: string;
  /** The value now, or what a function does. */
  note: string;
  kind: "field" | "function";
};
export type Blank = {
  /** Offsets of the formula, without the braces. */
  from: number;
  to: number;
  closed: boolean;
  formula: string;
};

const FUNCTIONS: [string, string][] = [
  ["sum", "Adds up a list"], ["inr", "₹1,71,000.00"], ["inr_words", "Rupees One Lakh Only"], ["number", "171,000.00"], ["percent", "0.18 becomes 18%"], ["round", "Rounds to 2 places"],
  ["if", "if(test, yes, no)"], ["count", "How many entries"], ["avg", "The average"], ["min", "The smallest"], ["max", "The largest"],
  ["floor", "Rounds down"], ["ceil", "Rounds up"], ["abs", "Without the minus"], ["upper", "ALL CAPITALS"], ["lower", "all small letters"],
  ["len", "How many letters"], ["concat", "Joins texts"], ["url", "Safe in a link or QR code"],
];

/** The placeholder around the caret, also while it has no end yet. */
export function placeholderAt(text: string, caret: number): Blank | null {
  const open = caret < 2 ? -1 : text.lastIndexOf("{{", caret - 2);
  if (open < 0) return null;
  const from = open + 2;
  if (/\}\}|\n/.test(text.slice(from, caret))) return null;
  const rest = /^(?:\\.|[^"\\\n}]|\}(?!\}))*/.exec(text.slice(caret, caret + 500))![0];
  const closed = text.startsWith("}}", caret + rest.length);
  const to = closed ? caret + rest.length : caret;
  return { from, to, closed, formula: text.slice(from, to) };
}

const lookUp = (value: unknown, path: string) => path.split(".").reduce<any>((at, key) => at?.[key], value);

/** The first entry of each list, by its name. `chunk(people, 8)` gives lists of people, so there it is the list itself. */
function firstRows(data: unknown, loops: Loop[]): Record<string, unknown> {
  const scope: Record<string, unknown> = {};
  for (const { each, as } of loops) {
    if (typeof each !== "string") { scope[as] = each[0]; continue; }
    const [, chunk, path] = /^(chunk\()?([^,)]*)/.exec(each.replace(/^\{\{|\}\}$/g, "").trim())!;
    const list = lookUp({ ...(data as object), ...scope }, path.trim());
    scope[as] = chunk ? list : list?.[0];
  }
  return scope;
}

function fields(data: unknown, loops: Loop[]): Choice[] {
  const list = new Map<string, Choice>();
  const walk = (value: unknown, name: string) => {
    if (isObject(value)) for (const [key, child] of Object.entries(value)) { if (/^[A-Za-z_]\w*$/.test(key)) walk(child, name ? `${name}.${key}` : key); }
    else if (name && value !== undefined && !list.has(name)) list.set(name, { name, note: Array.isArray(value) ? `${value.length} ${value.length === 1 ? "entry" : "entries"}` : value === null ? "empty" : String(value), kind: "field" });
  };
  const scope = firstRows(data, loops);
  const { item, ...around } = scope;
  // The fields of the row are the first ones, and they win over the same names around it.
  const own = loops.at(-1)?.open && isObject(item) ? { ...item, ...around, ...item } : scope;
  if (loops.length) walk({ ...own, index: 0 }, "");
  walk(data, "");
  return [...list.values()];
}

/** The same formula for a `repeat`, where a field of a row needs the name of the row in front. */
export function inRepeat(formula: string, data: unknown, loops: Loop[]): string {
  const row = loops.at(-1)?.open && firstRows(data, loops).item;
  return isObject(row) ? formula.replace(/"(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'|(?<![\w.])([A-Za-z_]\w*)(?!\w*\s*\()/g, (all, name) => (name in row ? `item.${all}` : all)) : formula;
}

/** The choices for the word before the caret, best match first. */
export function choicesFor(word: string, data: unknown, loops: Loop[]): Choice[] {
  const wanted = word.toLowerCase();
  const all: Choice[] = [...fields(data, loops), ...FUNCTIONS.map(([name, note]) => ({ name, note, kind: "function" as const }))];
  const rank = ({ name }: Choice) => {
    const lower = name.toLowerCase();
    return lower.startsWith(wanted) ? 0 : lower.includes(`.${wanted}`) ? 1 : lower.includes(wanted) ? 2 : 3;
  };
  const found = all.filter((choice) => rank(choice) < 3);
  // A finished word needs no list.
  if (found.length === 1 && found[0].name === word) return [];
  return wanted ? found.sort((a, b) => rank(a) - rank(b)) : found;
}

/** What a graph and a table work out for each row, and not once for all of it. */
const IN_ROW: Record<string, RegExp> = { graph: /^(?:label|series,\d+,color)$/, table: /^columns,\d+,(?:fill|color|bold)$/ };

/** The lists around a place in the template, from the outside in. */
export function loopsAt(template: unknown, path: string): Loop[] {
  const loops: Loop[] = [];
  let node: any = template;
  const steps = path.match(/[^.[\]]+/g) ?? [];
  steps.forEach((step, i) => {
    node = node?.[step];
    if (node?.type === "repeat" && (typeof node.each === "string" || Array.isArray(node.each))) loops.push({ each: node.each, as: String(node.as ?? "item"), let: node.let, inside: node.elements ?? node.pages });
    if (node?.rows && IN_ROW[node.type]?.test(String(steps.slice(i + 1)))) loops.push({ each: node.rows, as: "item", open: true });
  });
  return loops;
}
