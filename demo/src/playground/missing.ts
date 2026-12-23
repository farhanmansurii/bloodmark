/** What the template asks of the data: the fields that are missing, an empty entry for a list, the unit of each number, and which texts are Markdown. */

import { names } from "./links.ts";
import { isObject } from "./values.ts";

export type Missing = { path: string; blank: unknown };
/** How the page prints a number, such as "₹1,71,000" or "9%". `grouping` is the locale that groups its digits. */
export type Unit = { before?: string; after?: string; grouping?: "en-IN" | "en-US" };
/** `optional` has a fallback in one place. `must` is printed as it is in another place. */
type Need = { amount: boolean; optional: boolean; must: boolean; list: boolean; rich: boolean; unit?: Unit };
type Scope = Record<string, string>;
type Line = { key?: string; label?: string; value?: unknown; format?: string; fill?: unknown; color?: unknown; bold?: unknown };

const CALCULATES = /[-*/%<>]|\b(?:sum|avg|min|max|round|floor|ceil|abs|inr|number|percent)\s*\(/;
/** What stands in these is a text, also when the result is a number. */
const LETTERS = /\b(?:len|upper|lower)\(([^()]*)\)/g;
const STEPS = /[^.[\]]+|\[\]/g;
const MONEY: Unit = { before: "₹", grouping: "en-IN" };
const BEFORE = /(₹|€|\$|£|¥|\b(?:Rs\.?|INR|EUR|USD|GBP|AED))\s?$/;
const AFTER = /^\s?(%|°C|(?:[kM]?Wh|[kM]?Wp?|kVA|V|Ah?|kg|g|t|km|cm|mm|m|sq ft|ft|hours?|h|min|days?|weeks?|months?|years?)(?![\w²]))/;
/** A placeholder that stands alone on its line. */
const ALONE = /^[^\S\n]*\{\{([^{}\n]*)\}\}[^\S\n]*$/gm;
const bare = (formula: string) => formula.replace(/"(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'/g, " ");
/** The result of a product, or of two fields, has a unit of its own. */
const isAlone = (paths: string[], formula: string) => paths.length === 1 && !/[*/]|percent/.test(bare(formula));
const listIn = (value: unknown, scope: Scope) => (typeof value === "string" ? names(value.replace(/^\{\{|\}\}$/g, ""), scope)[0] : undefined);
const unitOf = ({ format }: Line): Unit | undefined => (format === "inr" ? MONEY : format === "number" ? { grouping: "en-US" } : undefined);

function needsOf(template: string): Map<string, Need> {
  const needs = new Map<string, Need>();
  const need = (path: string, { amount = false, optional = false, must = false, list = false, rich = false, unit }: Partial<Need> = {}) => {
    // The totals of a table and the numbers of the pages come from the template itself.
    if (path.startsWith("tables.") || (!list && /^pages?$/.test(path))) return;
    const old = needs.get(path);
    needs.set(path, { amount: amount || !!old?.amount, optional: optional || !!old?.optional, must: must || !!old?.must, list: list || !!old?.list, rich: rich || !!old?.rich, unit: old?.unit ?? unit });
  };
  /** In a row of `list`, a name alone is a field of that row. */
  const use = (formula: string, scope: Scope, { unit, list, amount = CALCULATES.test(bare(formula)) }: { unit?: Unit; list?: string; amount?: boolean } = {}) => {
    const pathsIn = (formula: string) => names(formula, scope).map((path) => (list !== undefined && /^\w+$/.test(path) ? list && `${list}[].${path}` : path)).filter(Boolean);
    const paths = pathsIn(formula);
    const words = pathsIn([...bare(formula).matchAll(LETTERS)].map(([, inner]) => inner).join(" "));
    for (const path of paths) need(path, { amount: amount && !words.includes(path), optional: formula.includes("??"), unit: isAlone(paths, formula) ? unit : undefined });
  };
  const texts = (value: unknown, scope: Scope, list?: string) => {
    if (typeof value === "string") for (const { 0: all, 1: inner, index } of value.matchAll(/\{\{([\s\S]*?)\}\}/g)) {
      const [, before] = BEFORE.exec(value.slice(0, index)) ?? [];
      const [, after] = AFTER.exec(value.slice(index + all.length)) ?? [];
      const grouping = /\bnumber\(/.test(inner) ? "en-US" : undefined;
      use(inner, scope, { unit: /\binr\(/.test(inner) ? MONEY : before || after || grouping ? { before, after, grouping } : undefined, list });
    } else if (value && typeof value === "object") for (const child of Object.values(value)) texts(child, scope, list);
  };
  const table = ({ rows, columns, footer, ...look }: any, scope: Scope) => {
    // Rows that stand in the template itself ask the data for nothing.
    const list = listIn(rows, scope) ?? "";
    const cells: Line[] = Array.isArray(columns) ? columns : [];
    const lines: Line[] = [...cells, ...(Array.isArray(footer) ? footer : [])];
    // A formula finds a column or a footer line by its key, its label or the first word of it.
    const inRow = { ...scope };
    for (const { key, label, value } of lines.toReversed()) for (const name of [key, label, /^\w+/.exec(label ?? "")?.[0]]) {
      if (name) inRow[name] = list && key && value === undefined ? `${list}[].${key}` : "";
    }
    texts({ ...look, rows }, scope);
    for (const line of lines) {
      const { value, fill, color, bold, ...plain } = line;
      const isCell = cells.includes(line);
      texts(plain, scope);
      texts([fill, color, bold], isCell ? inRow : scope, isCell ? list : undefined);
      if (isCell && list && line.key && value === undefined) need(`${list}[].${line.key}`, { must: true, amount: !!line.format, unit: unitOf(line) });
      if (typeof value === "string") use(value, inRow, { unit: unitOf(line), list: isCell ? list : undefined, amount: true });
    }
  };
  const graph = ({ rows, label, series, ...look }: any, scope: Scope) => {
    const list = listIn(rows, scope) ?? "";
    const inRow = { ...scope, item: list && `${list}[]`, index: "" };
    texts({ ...look, rows }, scope);
    texts(label, inRow, list);
    for (const { value, color, ...plain } of Array.isArray(series) ? series : []) {
      texts(plain, scope);
      texts(color, inRow, list);
      if (typeof value === "string") use(value, inRow, { unit: unitOf(plain), list, amount: true });
    }
  };
  /** The names of a `let` belong to the template. Each one can use the ones before it. */
  const withLet = (given: unknown, scope: Scope) =>
    Object.entries(isObject(given) ? given : {}).reduce((scope, [name, value]) => { texts(value, scope); return { ...scope, [name]: "" }; }, scope);
  /** The elements of a page, or the pages of a file: a `repeat` and an `if` can hold both. */
  const walk = (nodes: unknown, scope: Scope) => {
    if (!Array.isArray(nodes)) return;
    for (const node of nodes) {
      if (!isObject(node)) continue;
      const { elements, pages, let: given, ...own } = node;
      const list = listIn(node.type === "repeat" ? node.each : node.type === "table" || node.type === "graph" ? node.rows : undefined, scope);
      if (list) need(list, { list: true });
      (node.type === "table" ? table : node.type === "graph" ? graph : texts)(own, scope);
      if (typeof node.markdown === "string") for (const [, inner] of node.markdown.matchAll(ALONE)) {
        const paths = names(inner, scope);
        if (isAlone(paths, inner)) need(paths[0], { rich: true });
      }
      if (node.type === "if" && typeof node.when === "string" && !node.when.includes("{{")) use(node.when, scope);
      // `chunk(people, 8)` gives lists of people, so each of them is the list itself.
      const entry = list ? (/^\W*chunk\(/.test(String(node.each)) ? list : `${list}[]`) : "";
      walk(elements ?? pages, node.type === "repeat" ? withLet(given, { ...scope, [String(node.as ?? "item")]: entry, index: "" }) : scope);
    }
  };
  const { pages, every_page, let: given } = JSON.parse(template) as Record<string, unknown>;
  walk([every_page, ...(Array.isArray(pages) ? pages : [])], withLet(given, {}));
  // `months.trips` is that field of every month.
  const lists = [...needs.keys()].filter((path) => needs.get(path)!.list);
  for (const [path, one] of needs) {
    const list = lists.find((list) => path.startsWith(`${list}.`));
    if (!list) continue;
    needs.delete(path);
    need(`${list}[]${path.slice(list.length)}`, one);
  }
  return needs;
}

function lacks(value: unknown, [step, ...rest]: string[]): boolean {
  if (step === undefined) return false;
  if (step === "[]") return Array.isArray(value) && value.some((item) => lacks(item, rest));
  if (value === null) return true;
  // Something else is in that place. The form must not write over it.
  if (!isObject(value)) return false;
  return value[step] === undefined || lacks(value[step], rest);
}

/** Nothing for a template that is not complete JSON. A name with a fallback, such as `owner.phone ?? ""`, is not missing. */
export function missingFields(template: string, data: unknown): Missing[] {
  let needs: Map<string, Need>;
  try {
    needs = needsOf(template);
  } catch {
    return [];
  }
  const paths = [...needs.keys()];
  return paths.flatMap((path) => {
    const { amount, optional, must, list } = needs.get(path)!;
    const [, name] = /\[\]\.(\w+)$/.exec(path) ?? [];
    const inRoot = name && isObject(data) && data[name] !== undefined;
    if ((optional && !must) || inRoot || paths.some((other) => other.startsWith(`${path}[]`)) || !lacks(data, path.match(STEPS)!)) return [];
    return [{ path, blank: list ? [] : amount ? 0 : "" }];
  });
}

function fill(value: any, [step, ...rest]: string[], blank: unknown) {
  if (!value || typeof value !== "object") return;
  if (step === "[]") {
    if (!value.length) value.push(rest.length ? {} : blank);
    if (rest.length) for (const item of value) fill(item, rest, blank);
  } else if (!rest.length) {
    if (value[step] === undefined) value[step] = blank;
  } else fill((value[step] ??= rest[0] === "[]" ? [] : {}), rest, blank);
}

let last = { template: "", units: {} as Record<string, Unit>, rich: new Set<string>() };
/** A template that is not complete keeps the answers from before. */
function known(template: string) {
  if (template === last.template) return last;
  try {
    const needs = [...needsOf(template)];
    last = { template, units: Object.fromEntries(needs.flatMap(([path, { unit }]) => (unit ? [[path, unit]] : []))), rich: new Set(needs.flatMap(([path, { rich }]) => (rich ? [path] : []))) };
  } catch {
    last = { ...last, template };
  }
  return last;
}
/** The unit of each number, by path without row numbers. */
export const unitsOf = (template: string) => known(template).units;
/** The texts that the page reads as Markdown, by path without row numbers. */
export const richPaths = (template: string) => known(template).rich;

/** One empty entry for a list such as `lines`, with everything that the template prints of it. */
export function blankEntry(template: string, list: string): unknown {
  try {
    const root = {};
    for (const [path, { amount, list: isList }] of needsOf(template)) if (path.startsWith(`${list}[]`)) fill(root, path.match(STEPS)!, isList ? [] : amount ? 0 : "");
    return list.match(STEPS)!.reduce<any>((value, step) => value?.[step === "[]" ? 0 : step], root)?.[0];
  } catch {
    return undefined;
  }
}

export function withFields(data: unknown, missing: Missing[]): unknown {
  const copy = structuredClone(data);
  for (const { path, blank } of missing) fill(copy, path.match(STEPS)!, structuredClone(blank));
  return copy;
}
