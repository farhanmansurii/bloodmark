/** Which data stands where on the pages. It leads from a field of the panel to its place in the print, and back. */

import type { Box, Picture } from "@bloodmark/core";
import { namesIn } from "./links.ts";
import { piecesOf, type Piece } from "./words.ts";

/** A printed box. In a `repeat` it knows its turn, with one number for each `repeat` around it. */
export type Print = Box & { turn?: number[] };
type Found = { page: number; box: Print };
/**
 * One print of an element. `path` narrows a text to the lines with that value, and an empty one to the words around the values.
 * With a `column` it is a cell, and `nth` is its row. The lines after the last row are the footer, and column -1 is the whole row.
 * With a `row` it is one row of a graph, and `path` is the value that comes first there.
 */
export type Spot = { id: string; nth: number; column?: number; row?: number; path?: string };
export type Place = Found & {
  spot: Spot;
  type: string;
  /** The data that is printed here, such as `parts[2].weight`. */
  prints: string[];
  /** Those of `prints` that are no words here, only a look such as a colour. */
  looks?: string[];
  /** The data that this place only counts with. */
  uses: string[];
};

type Node = Record<string, any>;
type Loop = { each: unknown; as: string; let: unknown };
/** What a name in a formula stands for: a place in the data such as `parts[2]`, a value that stands in the template, or some rows of a list, with the field that is taken from each. */
type Meaning = string | { value: unknown; scope: Scope } | { list: List; rest: string };
type Scope = { [name: string]: Meaning };
/** Without a row, `item` stands for any of them. A list out of a formula has an order of its own, so it has no `size`. */
type List = { size?: number; item: (row?: number) => Meaning };
const plain = (value: unknown): Meaning => ({ value, scope: Object.create(null) });
/** The names in a scope, and new ones that hide them. */
const within = (scope: Scope, names: Scope): Scope => Object.assign(Object.create(scope), names);

/** A share such as `trips / sum(months.trips)` counts with all rows, but it belongs to one. */
const ofOne = (paths: string[]) => paths.filter((path) => !path.includes("[]"));
const inside = (path: string, parent: string) => path === parent || path.startsWith(`${parent}.`) || path.startsWith(`${parent}[`);
const near = (a: number, b: number) => Math.abs(a - b) < 0.6;
const holds = ({ box }: Found, x: number, y: number) => x >= box.x && x <= box.x + box.w && y >= box.y && y <= box.y + box.h;
/** The letters and digits of a text. A value that breaks into lines or has marks, such as `**bold**`, keeps them in the print. */
const bare = (text: string) => text.replace(/\]\([^\s)]*\)|[^\p{L}\p{M}\p{N}]+/gu, "");

const formulas = (value: unknown): string[] =>
  typeof value === "string" ? [...value.matchAll(/\{\{([\s\S]*?)\}\}/g)].map(([, formula]) => formula)
    : value && typeof value === "object" ? Object.values(value).flatMap(formulas) : [];

/** A formula that is only a name, such as `boat.name`, with or without its braces */
const NAME = /^\s*(?:\{\{)?\s*[A-Za-z_]\w*(?:\.[A-Za-z_]\w*|\[[^\]]*\])*\s*(?:\}\})?\s*$/;

/** The names of a `let`. Each one knows the ones before it. */
const withLet = (given: unknown, scope: Scope): Scope => Object.entries(Object(given)).reduce((scope, [name, value]) => within(scope, { [name]: { value, scope } }), scope);

/** The items of a list that is written in a formula, such as `[from, to]` */
function itemsIn(formula: string): string[] | undefined {
  if (!formula.startsWith("[")) return;
  const items = [""];
  let depth = 1;
  // Words in quotes count as one sign.
  for (const sign of formula.slice(1).match(/"(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'|[^]/g) ?? []) {
    if (!depth) return;
    depth += "([".includes(sign) ? 1 : ")]".includes(sign) ? -1 : 0;
    if (sign === "," && depth === 1) items.push("");
    else if (depth) items[items.length - 1] += sign;
  }
  return items.filter((item) => item.trim()).map((item) => `{{${item}}}`);
}

/** Works something out for an element or a row the first time that someone asks for it. */
function once<K, T>(make: (key: K) => T): (key: K) => T {
  const made = new Map<K, T>();
  return (key) => {
    if (!made.has(key)) made.set(key, make(key));
    return made.get(key)!;
  };
}

/** The rows of a table on one page. The engine draws a line under each row, and one under a header without a background. */
function linesOf(page: Picture["pages"][number], box: Box): { head: number; lines: number[] } {
  let head = box.y;
  const lines: number[] = [];
  for (const { kind, path: [from, to, corner] } of page.ops) {
    if (!to || !near(from.p[0], box.x) || !near(to.p[0], box.x + box.w) || !near(from.p[1], to.p[1])) continue;
    const y = page.h - from.p[1];
    if (kind === 14 && !corner && y > box.y + 0.6 && y < box.y + box.h + 0.6) lines.push(y);
    else if (kind === 13 && corner?.p.length === 2 && near(y, box.y)) head = page.h - corner.p[1];
  }
  return { head: head < lines[0] ? head : box.y, lines };
}

/** 1: the data is printed here. 2: this place has its look from it. 3: this place counts with it. 4: this place counts with the list or the group that it is in. */
function rank({ prints, looks = [], uses }: Place, path: string): number {
  const is = (own: string) => inside(own, own.includes("[]") ? path.replace(/\[\d+\]/g, "[]") : path);
  return prints.some((own) => is(own) && !looks.includes(own)) ? 1 : looks.some(is) ? 2 : uses.some(is) ? 3 : [...prints, ...uses].some((own) => inside(path, own)) ? 4 : 5;
}

/** Reads the pages on screen together with the template and the data that made them. */
export function placesIn(template: string, data: string, boxes: Print[][], picture: Picture) {
  const root: any = JSON.parse(data || "{}");
  const valueAt = once((path: string) => path.split(/[.[\]]+/).filter(Boolean).reduce((at: any, step) => at?.[step], root));
  // A formula in a `repeat` is read again in each turn.
  const names = once(namesIn);
  /** The name, when that is all of the formula */
  const nameIn = once((formula: string) => (NAME.test(formula) ? names(formula)[0] : undefined));
  const file = JSON.parse(template) as Node;
  const base = withLet(file.let, Object.create(null));

  const elements = new Map<string, { node: Node; loops: Loop[] }>();
  const tables = new Map<string, Node>();
  /** The elements of a page, or the pages of a file: a `repeat` and an `if` can hold both. */
  const walk = (nodes: unknown, path: string, loops: Loop[]) => {
    if (!Array.isArray(nodes)) return;
    nodes.forEach((node: Node, i) => {
      if (!node || typeof node !== "object") return;
      const id = `${path}[${i}]`;
      if (path.endsWith("elements")) elements.set(id, { node, loops });
      if (node.type === "table" && node.id) tables.set(node.id, node);
      const inner = node.type === "repeat" ? [...loops, { each: node.each, as: String(node.as ?? "item"), let: node.let }] : loops;
      walk(node.elements, `${id}.elements`, inner);
      walk(node.pages, `${id}.pages`, inner);
    });
  };
  walk(file.pages, "pages", []);
  walk(file.every_page?.elements, "every_page.elements", []);

  const printed = new Map<string, Found[]>();
  boxes.forEach((list, page) => list.forEach((box) => {
    if (!printed.has(box.id)) printed.set(box.id, []);
    printed.get(box.id)!.push({ page, box });
  }));

  /** What a name stands for. The rows of `parts[index]` are known in a turn, and any other formula in brackets leaves the row open. */
  function follow([head, after]: [string, string], scope: Scope): Meaning {
    const rest = after.replace(/\[([^\]]*)\]/g, (_, formula) => `[${numberIn(formula, scope) ?? ""}]`);
    // The number of a page is no data, when the data has no such name.
    return into(scope[head] ?? (/^pages?$/.test(head) && !(head in Object(root)) ? plain(null) : head), rest);
  }
  /** Goes on to what follows a name, such as `.port` or `[2]`. A value that is only a name leads on to that one. */
  function into(own: Meaning, rest: string): Meaning {
    if (typeof own === "string") return own + rest;
    if ("list" in own) {
      const [, row, more] = /^\[(\d*)\](.*)$/.exec(rest) ?? [];
      return more === undefined ? { ...own, rest: own.rest + rest } : into(own.list.item(row ? Number(row) : undefined), own.rest + more);
    }
    let { value }: { value: any } = own;
    const steps = rest.match(/\.\w+|\[\d*\]/g) ?? [];
    while (steps.length && value instanceof Object) value = value[steps.shift()!.replace(/\W/g, "")];
    const name = typeof value === "string" && value.includes("{{") ? nameIn(value) : undefined;
    return name ? into(follow(name, own.scope), steps.join("")) : { value, scope: own.scope };
  }
  /** A number in a formula: written there, or behind a name */
  function numberIn(formula: string, scope: Scope): number | undefined {
    const name = nameIn(formula);
    const own = name ? follow(name, scope) : plain(formula.trim());
    const value = String(typeof own === "string" ? valueAt(own) : "value" in own && own.value);
    return /^\d+$/.test(value) ? Number(value) : undefined;
  }
  /** The data behind a name, with one list for each formula. */
  function behind(meaning: Meaning): string[][] {
    if (typeof meaning === "string") return [[meaning]];
    if ("value" in meaning) return formulas(meaning.value).flatMap((formula) => dataIn(formula, meaning.scope));
    const { list: { size, item }, rest } = meaning;
    const rows = size === undefined ? [item()] : Array.from({ length: size }, (_, row) => item(row));
    return [rows.flatMap((row) => behind(into(row, rest)).flat())];
  }
  const pathsIn = (formula: string, scope: Scope): string[] => names(formula).flatMap((name) => behind(follow(name, scope)).flat());
  /** The data in a formula. When it is only a name of `let`, it is the data of each formula in that text. */
  function dataIn(formula: string, scope: Scope): string[][] {
    const name = nameIn(formula);
    return name ? behind(follow(name, scope)) : [pathsIn(formula, scope)];
  }

  /** `months.trips` is that field of every row, the same as `months[].trips`. */
  const spread = (path: string) => {
    if (valueAt(path) !== undefined) return path;
    let at: any = root;
    return path.replace(/(?:^|\.)(\w+)|\[(\d*)\]/g, (part, name, row) => {
      const isRows = !!name && Array.isArray(at);
      at = (isRows ? at[0] : at)?.[name || row || 0];
      return isRows ? `[]${part}` : part;
    });
  };
  function listIn(each: unknown, scope: Scope): List {
    // `notes ?? []` is the list `notes`.
    const formula = typeof each === "string" ? each.replace(/^\s*\{\{|\}\}\s*$/g, "").replace(/\?\?\s*\[\s*\]\s*$/, "").trim() : "";
    const given = formula ? itemsIn(formula) : each;
    if (Array.isArray(given)) return { size: given.length, item: (row) => into({ value: row === undefined ? given : given[row], scope }, "") };

    const [, whole, count] = /^chunk\((.+),([^,]+)\)$/.exec(formula) ?? [];
    if (whole) {
      const { size, item } = listIn(whole, scope);
      const most = numberIn(count, scope);
      const part = (from: number, size?: number): Meaning => ({ list: { size, item: (row) => item(row === undefined ? row : from + row) }, rest: "" });
      if (size === undefined || !most) return { item: () => part(0) };
      return { size: Math.ceil(size / most), item: (row) => (row === undefined ? part(0) : part(row * most, Math.min(most, size - row * most))) };
    }

    const name = nameIn(formula);
    const own = name ? follow(name, scope) : pathsIn(formula, scope)[0] ?? plain(null);
    if (typeof own !== "string") return "value" in own ? (own.value ? listIn(own.value, own.scope) : { item: () => own }) : { size: own.list.size, item: (row) => into(own.list.item(row), own.rest) };
    const rows = spread(own) === own ? `${own}[]` : spread(own);
    return { size: name && !own.includes("[]") ? valueAt(rows.split("[]")[0])?.length : undefined, item: (row) => rows.replace("[]", `[${row ?? ""}]`) };
  }
  /** The names in one turn of a `repeat`. Without a turn they stand for all of them. */
  const enter = ({ each, as, let: given }: Loop, scope: Scope, turn?: number, { size, item } = listIn(each, scope)): Scope =>
    withLet(given, within(scope, { [as]: item(size === undefined ? size : turn), index: plain(turn) }));
  const scopeIn = (loops: Loop[], turn: number[] = []) => loops.reduce((scope, loop, depth) => enter(loop, scope, turn[depth]), base);
  /** One scope for each turn of the repeats around an element. */
  const everyTurn = (loops: Loop[]) => loops.reduce<Scope[]>((scopes, loop) => scopes.flatMap((scope) => {
    const list = listIn(loop.each, scope);
    return list.size === undefined ? [enter(loop, scope)] : Array.from({ length: list.size }, (_, turn) => enter(loop, scope, turn, list));
  }), [base]);
  /** The names in a row of a table or a graph: its fields, and the columns of the table, where each one knows the ones before it. Without a row they stand for all rows. */
  function inRow({ item }: List, around: Scope, row?: number, columns: Node[] = []): Scope {
    const own = item(row ?? 0);
    const fields = typeof own === "string" ? valueAt(own) : "value" in own && own.value;
    const keys = fields instanceof Object ? Object.keys(fields) : [];
    return columns.reduce((scope: Scope, { key, label, value }) => {
      const column = typeof value === "string" ? { value: `{{${value}}}`, scope } : scope[key];
      return column ? within(scope, Object.fromEntries([key, label].filter(Boolean).map((name) => [name, column]))) : scope;
    }, within(around, { index: plain(row), ...Object.fromEntries(keys.map((name) => [name, into(item(row), `.${name}`)])) }));
  }
  /** What the names mean in each print of an element. */
  const scopesOf = once((id: string) => {
    const { loops } = elements.get(id)!;
    const found = printed.get(id) ?? [];
    // A table with a name of its own does not know its turn, so the turns are counted. An `if` can leave some out, and then nobody knows which ones these are.
    const turns = found.some(({ box }) => !box.turn) ? everyTurn(loops) : [];
    return found.map(({ box }, nth) => (turns.length === found.length ? turns[nth] : scopeIn(loops, box.turn)));
  });

  const known = (paths: string[]) => paths.filter((path) => valueAt(path.split("[]")[0]) !== undefined);
  const isList = (path: string) => !path.includes("[]") && (valueAt(path) instanceof Object || spread(path) !== path);
  const dataOf = (texts: string[], scope: Scope) => texts.flatMap((text) => dataIn(text, scope));
  /** A formula with one name prints that value. With more names, or with a list, it only counts with them. */
  function read(said: string[][], scope: Scope, look: string[] = []): Pick<Place, "prints" | "looks" | "uses"> {
    // A width that is worked out from the length of a list says nothing about the list.
    const looked = dataOf(look, scope).map((paths) => known(paths).filter((path) => !isList(path)));
    const isTotal = (path: string) => path.startsWith("tables.");
    // In a `repeat`, `tables.items` is the table of the same turn.
    const madeOf = (total: string) => formulas(tables.get(total.split(".")[1])?.rows).flatMap((formula) => pathsIn(formula, scope));
    const alone = (found: string[][]) => found.flatMap((paths) => (new Set(paths).size === 1 && !isTotal(paths[0]) && !isList(paths[0]) ? paths[0] : []));
    const words = new Set(alone(said));
    const looks = [...new Set(alone(looked))].filter((path) => !words.has(path));
    const prints = [...words, ...looks];
    const uses = new Set([...said, ...looked].flat().flatMap((path) => (isTotal(path) ? madeOf(path) : spread(path))).filter((path) => !prints.includes(path)));
    return { prints, looks, uses: [...uses] };
  }

  /** Every print of an element. */
  const all = once((id: string): Place[] => {
    const element = elements.get(id);
    if (!element) return [];
    const { type } = element.node;
    const { elements: _, text, markdown, paragraphs, src, label, series, rows, columns, footer, ...others } = { ...file.styles?.[element.node.style], ...element.node };
    // What it says comes before how it looks. A graph with one series does not print its name.
    const texts = formulas([text, markdown, paragraphs, src, series?.length > 1 && series.map((one: Node) => one.label), columns?.map((one: Node) => one.label)]);
    const look = formulas(others);
    const grid = type === "table" ? gridOf(id) : null;
    return (printed.get(id) ?? []).map((one, nth) => {
      const scope = grid?.rowOn(nth).around ?? scopesOf(id)[nth];
      const data = read(dataOf(texts, scope), scope, look);
      const more = rows ? aroundRows(element.node, scope).filter((path) => !data.prints.includes(path)) : [];
      const place: Place = { ...one, spot: { id, nth }, type, ...data, uses: [...new Set([...data.uses, ...more])] };
      // The part of a text on the next page has only some of the values.
      const isPart = type === "text" && partsOf(id).get(one.box)!.length > 1;
      return isPart ? { ...place, prints: place.prints.filter((path) => !piecesWith(path, place).length || piecesHere(path, place).length) } : place;
    });
  });
  /** The data of a whole table or graph besides its words: the list, and what each row counts with outside of itself, such as one rate for all of them. */
  function aroundRows({ type, rows, label, columns = [], footer = [], series = [] }: Node, around: Scope): string[] {
    const list = listIn(rows, around);
    const own = list.item();
    const scope = inRow(list, type === "graph" ? within(around, { item: own }) : around, undefined, columns);
    const inRows = [...columns, ...footer, ...series].flatMap(({ label: _, value, ...look }: Node) => [String(value ?? ""), ...formulas(look)]);
    const found = known(dataOf([...formulas(label), ...inRows], scope).flat());
    return [...behind(own).flat().map((path) => path.replace(/\[\]$/, "")), ...found.filter((path) => !(typeof own === "string" && inside(path, own)))];
  }
  /** The boxes of the same text. A stack divides a long one between two pages. */
  const partsOf = once((id: string) => {
    const texts = new Map<unknown, Found[]>();
    for (const one of printed.get(id) ?? []) {
      // The elements of `every_page` print on each page anew. Without its turn, nobody knows which boxes in a `repeat` are one text.
      const isKnown = one.box.turn || !elements.get(id)!.loops.length;
      const key = isKnown ? `${one.box.turn} ${id.startsWith("every_page") && one.page}` : one;
      if (!texts.has(key)) texts.set(key, []);
      texts.get(key)!.push(one);
    }
    return new Map([...texts.values()].flatMap((parts) => parts.map(({ box }) => [box, parts] as const)));
  });

  const gridOf = once(readGrid);
  /** The rows and columns of a table on all its pages, or nothing when they do not fit the data. */
  function readGrid(id: string) {
    const { node, loops } = elements.get(id)!;
    const found = printed.get(id) ?? [];
    // A table with a name of its own does not know its turn.
    const turns = new Map(found.map(({ box }) => [String(box.turn), box.turn]));
    const scopes = turns.has("undefined") ? everyTurn(loops) : [...turns.values()].map((turn) => scopeIn(loops, turn));
    const rows = scopes.flatMap((around) => {
      const list = listIn(node.rows, around);
      return Array.from({ length: list.size ?? 0 }, (_, row) => ({ list, around, row, own: list.item(row) }));
    });
    const parts = found.map((one) => ({ ...one, ...linesOf(picture.pages[one.page], one.box), from: 0 }));
    // The lines that are too many belong to the headers: on each page, or only on the first.
    let extra = parts.reduce((sum, part) => sum + part.lines.length, -rows.length);
    if (!rows.length || extra < 0 || (extra > 1 && extra !== parts.length)) return null;
    let from = 0;
    for (const part of parts) {
      if (extra-- > 0) part.head = part.lines.shift()!;
      part.from = from;
      from += part.lines.length;
    }

    const columns: Node[] = node.columns ?? [];
    const given = columns.map((column) => Math.max(0, Number(column.width) || 0));
    const wide = Number(node.w ?? node.width) || parts[0].box.w;
    const share = Math.max(0, wide - given.reduce((sum, w) => sum + w, 0)) / given.filter((w) => !w).length;
    let edge = 0;
    /** Start and end of each column, as shares of the width. */
    const edges = given.map((w) => [edge / wide, (edge += w || share) / wide]);
    /** The first row on a page. When only the footer goes on there, it is the last row before it. */
    const rowOn = (part: number) => rows[Math.max(0, parts[part].from - (parts[part].lines.length ? 0 : 1))];
    const scopeOf = once((nth: number) => inRow(rows[nth].list, rows[nth].around, rows[nth].row, columns));
    return { rows, parts, columns, edges, feet: (node.footer ?? []) as Node[], rowOn, scopeOf };
  }

  /** One cell of a table, a whole row or a line of the footer. */
  function cell(id: string, nth: number, column: number): Place | undefined {
    const grid = gridOf(id);
    if (!grid || nth < 0) return;
    const { rows, parts, columns, edges, feet, rowOn, scopeOf } = grid;
    const spot = { id, nth, column };
    if (nth >= rows.length) {
      const at = Math.floor((nth - rows.length) / feet.length);
      const line = feet[(nth - rows.length) % feet.length];
      if (!line || !parts[at]) return;
      const { page, box, lines, head } = parts[at];
      const last = lines.at(-1) ?? head;
      const h = (box.y + box.h - last) / feet.length;
      if (h < 1) return;
      const y = last + ((nth - rows.length) % feet.length) * h;
      const { list, around } = rowOn(at);
      const scope = inRow(list, around, undefined, columns);
      const words = read(dataOf(formulas([line.label, line.cells]), scope), scope);
      const sum = read(dataIn(String(line.value ?? ""), scope), scope);
      // `sum(weight)` has one name, but it prints no weight.
      const prints = ofOne(words.prints);
      const uses = known([...words.prints, ...words.uses, ...sum.prints, ...sum.uses]).filter((path) => !prints.includes(path));
      return { spot, page, box: hug(page, { ...box, y, h }), type: "table", prints, uses: [...new Set(uses)] };
    }
    const part = parts.findLast(({ from }) => from <= nth)!;
    const i = nth - part.from;
    const { page, box } = part;
    const y = i ? part.lines[i - 1] : part.head;
    const row = { spot, page, type: "table", box: { ...box, y, h: part.lines[i] - y } };
    const { own } = rows[nth];
    if (column < 0) return { ...row, prints: behind(own).flat(), uses: [] };
    if (!columns[column]) return;
    const [from, to] = edges[column];
    const { key, label: _, value, ...look } = columns[column];
    const scope = scopeOf(nth);
    const { prints, looks, uses } = read(typeof value === "string" ? dataIn(value, scope) : behind(into(own, `.${key}`)), scope, formulas(look));
    return { ...row, box: hug(page, { ...row.box, x: box.x + from * box.w, w: (to - from) * box.w }), prints: known(prints), looks, uses: ofOne(known(uses)) };
  }

  /** The part of a cell with words in it. Marks around all of it would run through the words beside it. */
  function hug(page: number, box: Box): Box {
    const words = piecesOn({ page, box }).filter(({ text }) => text.trim());
    if (!words.length) return box;
    const x = Math.max(box.x, Math.min(...words.map((piece) => piece.box.x)) - 2);
    return { ...box, x, w: Math.min(box.x + box.w, Math.max(...words.map((piece) => piece.box.x + piece.box.w)) + 2) - x };
  }
  function footOf(id: string) {
    const { rows, parts, feet } = gridOf(id)!;
    return parts.flatMap((_, p) => feet.map((_, i) => cell(id, rows.length + p * feet.length + i, 0)));
  }

  /** The graphs that an element prints, with the shapes of each row. Row 3 is a group with the id `<id>[3]`, after its shapes `<id>[3].0`, `<id>[3].1` and so on. */
  const graphsOf = once((id: string) => {
    const { node } = elements.get(id)!;
    const found: (Found & { shapes: Box[][] })[] = [];
    boxes.forEach((list, page) => {
      let shapes: Box[][] = [];
      for (const box of list) {
        if (box.id.startsWith(`${id}[`)) (shapes[parseInt(box.id.slice(id.length + 1))] ??= []).push(box);
        if (box.id !== id) continue;
        found.push({ page, box, shapes });
        shapes = [];
      }
    });
    return found.map((graph, nth) => ({ ...graph, scope: scopesOf(id)[nth], list: listIn(node.rows, scopesOf(id)[nth]) }));
  });
  type Graph = ReturnType<typeof graphsOf>[number];
  const rowScope = ({ scope, list }: Graph, row: number) => inRow(list, within(scope, { item: list.item(row) }), row);
  /** The rows stand side by side, or below each other as lying bars, all as wide as the first one. */
  function slotsOf({ box, shapes }: Graph, lying: boolean) {
    const middle = (row: number) => { const { x, y, w, h } = shapes[row].at(-1)!; return lying ? y + h / 2 : x + w / 2; };
    const first = shapes.findIndex(Boolean);
    const last = shapes.length - 1;
    const step = last > first ? (middle(last) - middle(first)) / (last - first) : lying ? box.h : box.w;
    return first < 0 ? null : { step, middleOf: (row: number) => middle(first) + (row - first) * step, rowAt: (at: number) => Math.round(first + (at - middle(first)) / step) };
  }
  /** One row of a graph: its bar with the number and the name. A line has no shape for a row, so there it is the whole slot. */
  function bar(id: string, nth: number, row: number, path?: string): Place | undefined {
    const { node } = elements.get(id)!;
    const graph = graphsOf(id)[nth];
    const lying = node.kind === "hbar";
    const slots = graph && row < (graph.list.size ?? 0) && slotsOf(graph, lying);
    if (!slots) return;
    const { page, box, shapes } = graph;
    const start = slots.middleOf(row) - slots.step / 2;
    const own = node.kind !== "line" && shapes[row]?.at(-1);
    const scope = rowScope(graph, row);
    const { prints, looks, uses } = read(dataOf([...node.series.map(({ value }: Node) => String(value)), ...formulas(node.label)], scope), scope, formulas(node.series.map(({ color }: Node) => color)));
    return {
      spot: { id, nth, row, path }, page, type: "graph", looks, uses: ofOne(uses), prints: prints.toSorted((a, b) => Number(b === path) - Number(a === path)),
      box: { ...(own || (lying ? { ...box, y: start, h: slots.step } : { ...box, x: start, w: slots.step })), id },
    };
  }
  /** The row of a graph under a point, with the value that the point is on. */
  function barAt(id: string, page: number, x: number, y: number): Place | undefined {
    const { kind, series, label, font_size: size = 8 } = elements.get(id)!.node;
    const nth = graphsOf(id).findIndex((one) => one.page === page && holds(one, x, y));
    const graph = graphsOf(id)[nth];
    const lying = kind === "hbar";
    const slots = graph && slotsOf(graph, lying);
    // The names of the series stand above the rows.
    if (!slots || (series.length > 1 && y < graph.box.y + size * 1.2 + 5)) return;
    const at = lying ? y : x;
    const row = slots.rowAt(at);
    if (!bar(id, nth, row)) return;
    // The name is the last shape, below the bar or left of it.
    const name = graph.shapes[row]?.at(-2);
    const onName = name && label && (lying ? x <= name.x + name.w : y >= name.y);
    // shortcut: the bars of a row fill about this share of its slot. With few rows and three series a click can open the value of the bar beside it. Read the shapes when that matters.
    const share = (at - slots.middleOf(row)) / (slots.step * 0.64) + 0.5;
    const one = series[Math.max(0, Math.min(series.length - 1, Math.floor(share * series.length)))];
    return bar(id, nth, row, pathsIn(onName ? formulas(label)[0] ?? "" : String(one.value), rowScope(graph, row))[0]);
  }
  /** The element that a box belongs to. The shapes of a graph have no place in the template, only the graph has one. */
  const ownerOf = (id: string) => [id, id.replace(/\.\d+$/, ""), id.replace(/\[\d+\](\.\d+)?$/, "")].find((one) => elements.has(one)) ?? id;

  const piecesOn = ({ page, box: { x, y, w, h } }: Found) => piecesOf(picture.pages[page]).filter(({ box }) => box.x + box.w / 2 > x && box.x + box.w / 2 < x + w && box.y + box.h / 2 > y && box.y + box.h / 2 < y + h);
  /** The words of a text on all its pages, and where a value was found in them */
  const wordsOf = once((id: string) => new Map([...new Set(partsOf(id).values())].map((parts) => {
    const own = parts.flatMap(piecesOn);
    const letters = own.map(({ text }) => bare(text));
    return [parts, { own, letters, all: letters.join(""), found: new Map<string, Piece[]>() }];
  })));
  /** The pieces of a text that hold a value, or none when it is not clear which ones these are. */
  function piecesWith(path: string, { spot: { id }, box }: Place): Piece[] {
    const { own, letters, all, found } = wordsOf(id).get(partsOf(id).get(box)!)!;
    if (!found.has(path)) {
      const value = valueAt(path);
      const wanted = value instanceof Object ? "" : bare(String(value ?? ""));
      const from = all.indexOf(wanted);
      let end = 0;
      const isClear = wanted && from >= 0 && !all.includes(wanted, from + 1);
      found.set(path, isClear ? own.filter((_, i) => (end += letters[i].length) > from && end - letters[i].length < from + wanted.length) : []);
    }
    return found.get(path)!;
  }
  function piecesHere(path: string, text: Place): Piece[] {
    const here = new Set(piecesOn(text));
    return piecesWith(path, text).filter((piece) => here.has(piece));
  }
  /** A graph with all its rows. Its own words are the names of the series. */
  const isAllOf = ({ type, spot }: Place) => type === "graph" && spot.row === undefined;
  /** The lines of a text with one value. A value that shares them comes after it. */
  function lineWith(path: string, text: Place): Place {
    const pieces = text.type === "text" || isAllOf(text) ? piecesHere(path, text) : [];
    if (!pieces.length) return text;
    const [left, top] = [Math.min(...pieces.map(({ box }) => box.x)), Math.min(...pieces.map(({ box }) => box.y))];
    const [right, bottom] = [Math.max(...pieces.map(({ box }) => box.x + box.w)), Math.max(...pieces.map(({ box }) => box.y + box.h))];
    const others = text.prints.filter((other) => other !== path && piecesWith(other, text).some((piece) => pieces.includes(piece)));
    return { ...text, spot: { ...text.spot, path }, box: { id: text.box.id, x: left, y: top, w: right - left, h: bottom - top }, prints: [path, ...others], uses: [] };
  }
  const linesIn = (text: Place) => text.prints.map((path) => lineWith(path, text)).filter(({ spot }) => spot.path);
  /** The words of a text around its values, which stand in the template. A value without a line of its own stays with them. */
  function aroundIn(text: Place): Place {
    const found = linesIn(text).map(({ spot }) => spot.path);
    return found.length ? { ...text, spot: { ...text.spot, path: "" }, prints: text.prints.filter((path) => !found.includes(path)) } : text;
  }

  /** The exact place under a point of an element: the cell of a table, the row of a graph, or the line of a text. */
  function at({ page, box }: Found, x: number, y: number): Place {
    const owner = ownerOf(box.id);
    const isGraph = elements.get(owner)?.node.type === "graph";
    const row = isGraph && barAt(owner, page, x, y);
    if (row) return row;
    const found = all(owner).filter((one) => one.page === page);
    const whole: Place = found.find((one) => (isGraph ? holds(one, x, y) : one.box === box)) || (isGraph && found[0]) || { page, box, spot: { id: box.id, nth: 0 }, type: "", prints: [], uses: [] };
    if (whole.type === "text" || isGraph) {
      const own = piecesOn(whole);
      const away = ({ box }: Piece) => Math.max(0, box.y - y, y - box.y - box.h) * 4 + Math.max(0, box.x - x, x - box.x - box.w);
      const least = Math.min(...own.map(away));
      // A graph is not full of words, so there the point has to be close to them.
      const value = whole.prints.find((path) => piecesHere(path, whole).some((piece) => away(piece) === least && !(isGraph && least > 12)));
      return value ? lineWith(value, whole) : aroundIn(whole);
    }
    const grid = whole.type === "table" ? gridOf(box.id) : null;
    if (!grid) return whole;
    const { rows, parts, edges, feet } = grid;
    const p = parts.findIndex((one) => one.box === box);
    const { head, lines, from } = parts[p];
    if (y < head) return whole;
    const i = lines.findIndex((line) => y <= line);
    if (i >= 0) return cell(box.id, from + i, Math.max(0, edges.findLastIndex(([start]) => x >= box.x + start * box.w))) ?? whole;
    const last = lines.at(-1) ?? head;
    const line = Math.min(feet.length - 1, Math.floor(((y - last) / (box.y + box.h - last)) * feet.length));
    return cell(box.id, rows.length + p * feet.length + line, 0) ?? whole;
  }

  /** What the arrow keys can reach: every element, or with `exact` every place with data, as under the pointer. */
  const every = once((exact: boolean): Place[] => {
    const found = [...printed.keys()].flatMap((id) => {
      const type = elements.get(id)?.node.type;
      if (!exact) return all(id);
      if (type === "graph") return [...all(id).flatMap(linesIn), ...graphsOf(id).flatMap(({ list }, nth) => Array.from({ length: list.size ?? 0 }, (_, row) => bar(id, nth, row)))];
      const grid = type === "table" ? gridOf(id) : null;
      if (grid) return [...grid.rows.flatMap((_, nth) => grid.columns.map((_, column) => cell(id, nth, column))), ...footOf(id)];
      return all(id).flatMap((one) => (one.type === "text" ? [...linesIn(one), aroundIn(one)] : one));
    });
    return found.filter((place) => !!place && place.box.w + place.box.h > 0 && (!exact || place.prints.length + place.uses.length > 0)) as Place[];
  });

  /** Where a piece of data is printed. Data that is not printed itself leads to the places that count with it. */
  function of(path: string): Place[] {
    let best: Place[] = [];
    let least = 4;
    for (const [id, { node }] of elements) {
      for (const place of node.type === "table" ? inTable(id, path) : node.type === "graph" ? inGraph(id, path) : all(id)) {
        const now = rank(place, path);
        if (now > least) continue;
        if (now < least) best = [];
        least = now;
        best.push(place.prints.includes(path) ? lineWith(path, place) : place);
      }
    }
    // The place that prints the least besides it is the most exact one. The names of the series only explain a graph.
    const weight = (place: Place) => (isAllOf(place) ? 99 : place.prints.length);
    return best.sort((a, b) => weight(a) - weight(b));
  }
  function inTable(id: string, path: string): Place[] {
    const grid = printed.has(id) ? gridOf(id) : null;
    if (!grid) return all(id);
    const { rows, columns } = grid;
    const cells = (list: number[]) => list.flatMap((nth) => columns.map((_, column) => cell(id, nth, column)));
    // The same row can print on several pages, such as a price list for each person.
    const found = rows.flatMap(({ own }, nth) => (typeof own === "string" && inside(path, own) ? [nth] : []));
    if (rows[found[0]]?.own === path) return found.map((nth) => cell(id, nth, -1)!);
    if (found.length) return [...cells(found), ...footOf(id)].filter((place) => !!place && rank(place, path) < 4) as Place[];
    // The list, or a group with the list in it, is the whole table.
    if (rows.some(({ own }) => typeof own === "string" && inside(own, path))) return all(id);
    // Rows that stand in the template can print any data.
    return [...cells(rows.flatMap(({ own }, nth) => (typeof own === "string" ? [] : [nth]))), ...footOf(id), ...all(id)].filter((place) => !!place) as Place[];
  }

  function inGraph(id: string, path: string): Place[] {
    const rows = graphsOf(id).flatMap(({ list }, nth) => Array.from({ length: list.size ?? 0 }, (_, row) => ({ nth, row, own: list.item(row) })));
    const found = rows.filter(({ own }) => typeof own === "string" && inside(path, own));
    const bars = (found.length ? found : rows.filter(({ own }) => typeof own !== "string")).map(({ nth, row }) => bar(id, nth, row)).filter((place) => !!place && rank(place, path) < 4) as Place[];
    return found.length || bars.length ? bars : all(id);
  }

  /** The element around a place: the whole table, or the whole text. */
  function whole({ id, nth, column }: Spot): Place | undefined {
    const grid = column === undefined ? null : gridOf(id);
    if (!grid) return all(id)[nth];
    const { rows, parts, feet } = grid;
    return all(id)[nth < rows.length ? parts.findLastIndex(({ from }) => from <= nth) : Math.floor((nth - rows.length) / feet.length)];
  }
  function find({ id, nth, column, row, path }: Spot): Place | undefined {
    if (column !== undefined) return cell(id, nth, column);
    if (row !== undefined) return bar(id, nth, row, path);
    const place = all(id)[nth];
    return !place || path === undefined ? place : path ? lineWith(path, place) : aroundIn(place);
  }
  /** The data behind a place. A whole table and a whole graph begin with their list. */
  const madeOf = ({ prints, uses }: Place) => [...uses.filter(isList), ...prints, ...uses];
  return { all, at, every, of, whole, find, madeOf };
}
export type Places = ReturnType<typeof placesIn>;
