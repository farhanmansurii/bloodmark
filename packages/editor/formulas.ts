/**
 * Formulas in the cells of a table: `sum(C)`, `B2*C2`, `if(B2 > 10, C2 * 90%, C2)`.
 * A cell keeps its formula beside the text that it prints, so a document prints everywhere without working anything out.
 * Columns have letters and rows have numbers. Row 1 is the first one below the header, and the totals count on after the last row.
 * A letter alone is the whole column in `sum(C)`, and the cell of the same row in `B*C`.
 */

import { decimalsOf, exact, isEmpty, over, pointIn, readNumber, round, times, toFloat, writeNumber, type Exact, type Print } from "./numbers.ts";
import { columnTexts, firstRow, lastRow, slotAt, slotsOf, textOf, type At, type Cell, type Table } from "./table.ts";

/** Something in a formula that does not work. `code` prints in the cell, and the message says it to people. */
export class Wrong extends Error {
  code: string;
  constructor(code: string, message: string) { super(message); this.code = code; }
}
const SYNTAX = "#ERROR!";

export const letterOf = (col: number): string => (col > 25 ? letterOf(Math.floor(col / 26) - 1) : "") + String.fromCharCode(65 + (col % 26));
const columnOf = (letters: string) => [...letters.toUpperCase()].reduce((all, letter) => all * 26 + letter.charCodeAt(0) - 64, 0) - 1;
export const nameOf = ({ row, col }: At) => `${letterOf(col)}${row + 1}`;

export const FUNCTIONS = ["sum", "average", "min", "max", "count", "round", "abs", "if"] as const;
type Name = (typeof FUNCTIONS)[number];
const ALSO: Record<string, Name> = { total: "sum", avg: "average", mean: "average", smallest: "min", largest: "max" };
const functionOf = (word: string): Name | undefined => { const name = word.toLowerCase(); return FUNCTIONS.find((one) => one === name) ?? ALSO[name]; };

/* Reading */

type Kind = "gap" | "number" | "text" | "name" | "cell" | "word" | "sign" | "gone";
type Token = { kind: Kind; raw: string };
const TOKEN = /(?<gap>\s+)|(?<gone>#REF!)|(?<number>\d+(?:\.\d+)?|\.\d+)|(?<text>"[^"]*")|(?<name>\[[^\]]+\])|(?<cell>\$?[a-z]{1,2}\$?[1-9]\d{0,4}(?![\p{L}\p{N}_]))|(?<word>[\p{L}_][\p{L}\p{N}_]*)|(?<sign><=|>=|<>|!=|[-+*/%(),;:<>=×÷−])/giuy;

function tokensOf(source: string): Token[] {
  const tokens: Token[] = [];
  for (TOKEN.lastIndex = 0; TOKEN.lastIndex < source.length; ) {
    const from = TOKEN.lastIndex;
    const hit = TOKEN.exec(source);
    if (!hit) throw new Wrong(SYNTAX, `The sign ${source[from]} does not work in a formula.`);
    const [kind] = Object.entries(hit.groups!).find(([, raw]) => raw !== undefined)!;
    tokens.push({ kind: kind as Kind, raw: hit[0] });
  }
  return tokens;
}
const cellIn = (raw: string): At => { const [, letters, row] = /^\$?([a-z]+)\$?(\d+)$/i.exec(raw)!; return { row: Number(row) - 1, col: columnOf(letters) }; };
const isColumn = (raw: string, count: number) => /^[a-z]{1,2}$/i.test(raw) && columnOf(raw) < count;

/** The column with this name, or the only one that begins with it. */
function columnNamed(table: Table, name: string): number {
  const labels = table.columns.map(({ label = "" }) => label.trim().toLowerCase());
  const wanted = name.trim().toLowerCase();
  const found = labels.indexOf(wanted);
  if (found >= 0 || !wanted) return found;
  const near = labels.flatMap((label, i) => (label.startsWith(wanted) ? [i] : []));
  return near.length === 1 ? near[0] : -1;
}

/** A formula as it is kept: names of columns become letters, so another name breaks nothing, and brackets that are open get closed. */
export function tidyFormula(table: Table, typed: string): string {
  const source = typed.trim().replace(/^=\s*/, "");
  let tokens: Token[];
  try { tokens = tokensOf(source); } catch { return source; }
  let text = "";
  for (let i = 0; i < tokens.length; i++) {
    const { kind, raw } = tokens[i];
    const calls = tokens.slice(i + 1).find((next) => next.kind !== "gap")?.raw === "(";
    if (kind === "cell") {
      const col = cellIn(raw).col < table.columns.length ? -1 : columnNamed(table, raw);
      text += col >= 0 ? letterOf(col) : raw.replaceAll("$", "").toUpperCase();
    } else if (kind === "name") {
      const col = columnNamed(table, raw.slice(1, -1));
      text += col >= 0 ? letterOf(col) : raw;
    } else if (kind === "word" && calls && functionOf(raw)) text += functionOf(raw);
    else if (kind === "word" && isColumn(raw, table.columns.length)) text += raw.toUpperCase();
    else if (kind === "word") {
      // A name can have several words: the longest one that fits counts.
      let end = i;
      let col = -1;
      for (let k = i, name = ""; k < tokens.length && /^(?:gap|word|number|cell)$/.test(tokens[k].kind); k++) {
        name += tokens[k].raw;
        const found = tokens[k].kind === "gap" ? -1 : columnNamed(table, name);
        if (found >= 0) [col, end] = [found, k];
      }
      text += col >= 0 ? letterOf(col) : raw;
      i = end;
    } else text += kind === "sign" ? raw.replace("×", "*").replace("÷", "/").replace("−", "-") : raw;
  }
  const open = tokens.filter(({ raw }) => raw === "(").length - tokens.filter(({ raw }) => raw === ")").length;
  return text + ")".repeat(Math.max(0, open));
}

/* Values */

/** A number and how it prints. `free` is one that says nothing about that, such as the 2 in `B2 * 2`. `share` is a percentage. */
type Amount = { value: Exact; print: Print; free?: boolean; share?: boolean; /** It has a thousand or more, and no groups. */ flat?: boolean };
type Value = Amount | string | boolean | null;
const PLAIN: Print = { before: "", after: "", decimals: 0, point: ".", group: "", lakh: false, brackets: false };
const isAmount = (value: Value): value is Amount => typeof value === "object" && value !== null;
const size = (value: Exact) => (value < 0n ? -value : value);
const THOUSAND = exact(1000);

function amountOf(value: Value): Amount {
  if (value === null) return { value: 0n, print: PLAIN, free: true };
  if (typeof value === "boolean") return { value: exact(value ? 1 : 0), print: PLAIN, free: true };
  if (typeof value === "string") throw new Wrong("#VALUE!", `"${value.length > 24 ? `${value.slice(0, 24)}…` : value}" is not a number.`);
  return value;
}

/** How the result of two numbers prints: with the money sign, the unit and the digits of the ones that it came from. */
function join(a: Amount, b: Amount, value: Exact, sign: "+" | "-" | "*" | "/"): Amount {
  const isSum = sign === "+" || sign === "-";
  if (isSum && a.share && b.share) return { value, share: true, print: { ...a.print, decimals: Math.max(a.print.decimals, b.print.decimals) } };
  const says = [a, b].filter((one) => !one.free && !one.share);
  const money = says.find(({ print }) => print.before);
  const both = says.length > 1 && says.every(({ print }) => print.before);
  const before = (sign === "/" && (both || !a.print.before) ? "" : money?.print.before) ?? "";
  // 45 km and 3 km are 48 km, but 45 km times 3 is no length when both are printed numbers.
  const after = isSum || says.length === 1 ? (sign === "/" && says[0] === b ? "" : says.find(({ print }) => print.after)?.print.after ?? "") : "";
  const known = Math.max(0, ...(isSum || !before ? says : [money!]).map(({ print }) => print.decimals));
  const needs = decimalsOf(value);
  const decimals = Math.max(known, isSum ? Math.min(needs, Math.max(a.print.decimals, b.print.decimals)) : Math.min(2, needs));
  const style = says.find(({ print }) => print.group) ?? says[0];
  return {
    value, free: !says.length, flat: a.flat || b.flat,
    print: { before, after, decimals, point: style?.print.point ?? ".", group: style?.print.group ?? "", lakh: says.some(({ print }) => print.lakh) || /₹|Rs|INR/i.test(before), brackets: says.some(({ print }) => print.brackets) },
  };
}
const add = (a: Amount, b: Amount) => join(a, b, a.value + b.value, "+");
function divide(a: Amount, b: Amount): Amount {
  if (!b.value) throw new Wrong("#DIV/0!", "It divides by nothing.");
  return join(a, b, over(a.value, b.value), "/");
}

function printOf(value: Value): string {
  if (value === null) return "";
  if (typeof value === "boolean") return value ? "Yes" : "No";
  if (typeof value === "string") return value;
  const { print } = value;
  if (value.share) return writeNumber(value.value * 100n, { ...print, after: print.after || "%" });
  const group = print.group || (size(value.value) >= THOUSAND && !value.flat && (print.before || print.decimals === 2) ? (print.point === "," ? "." : ",") : "");
  return writeNumber(value.value, { ...print, group });
}

/* Working out */

type Scope = {
  table: Table;
  at: At;
  /** The value of a cell, and where the formula looked. */
  read: (at: At) => Value;
};
/** A part of a formula. `cells` are the places that it stands for as a list. */
type Part = { of: (scope: Scope) => Value; cells?: (scope: Scope) => At[] };

const inside = (table: Table, { row, col }: At): At => {
  if (row < 0 || row > lastRow(table) || col >= table.columns.length) throw new Wrong("#REF!", `The table has no cell ${nameOf({ row, col })}.`);
  return { row, col };
};
const box = (from: At, to: At): At[] => {
  const [top, bottom, left, right] = [Math.min(from.row, to.row), Math.max(from.row, to.row), Math.min(from.col, to.col), Math.max(from.col, to.col)];
  return Array.from({ length: bottom - top + 1 }, (_, i) => Array.from({ length: right - left + 1 }, (_, k) => ({ row: top + i, col: left + k }))).flat();
};

function parse(source: string, count: number): Part {
  const tokens = tokensOf(source).filter(({ kind }) => kind !== "gap");
  let at = 0;
  const peek = () => tokens[at]?.raw;
  const take = (...signs: string[]) => (tokens[at]?.kind === "sign" && signs.includes(tokens[at].raw) ? tokens[at++].raw : null);
  const unfinished = () => new Wrong(SYNTAX, tokens.length ? "The formula is not finished." : "Type a formula, such as sum(C) or B2*C2.");

  function first(): Part {
    const token = tokens[at++];
    if (!token) throw unfinished();
    const { kind, raw } = token;
    if (kind === "gone") throw new Wrong("#REF!", "A cell that it needs is gone.");
    if (kind === "number") {
      const value: Amount = { ...readNumber(raw.startsWith(".") ? `0${raw}` : raw.replace(/^0+(?=\d)/, ""))!, free: true };
      return { of: () => value };
    }
    if (kind === "text") return { of: () => raw.slice(1, -1) };
    if (kind === "name") throw new Wrong("#NAME?", `There is no column ${raw}.`);
    if (kind === "cell") {
      const from = cellIn(raw);
      if (!take(":")) return { of: ({ table, read }) => read(inside(table, from)), cells: ({ table }) => [inside(table, from)] };
      if (tokens[at]?.kind !== "cell") throw new Wrong(SYNTAX, `After ${raw}: comes another cell, such as ${raw}:${letterOf(from.col)}${from.row + 4}.`);
      const to = cellIn(tokens[at++].raw);
      return { of: () => { throw new Wrong("#VALUE!", "Several cells need a function, such as sum(B1:B4)."); }, cells: ({ table }) => box(inside(table, from), inside(table, to)) };
    }
    if (kind === "word") {
      const name = functionOf(raw);
      if (name && take("(")) return call(name);
      if (!isColumn(raw, count)) throw new Wrong("#NAME?", peek() === "(" ? `There is no function ${raw}.` : `There is no column ${raw}.`);
      const col = columnOf(raw);
      let last = col;
      if (take(":")) {
        if (tokens[at]?.kind !== "word" || !isColumn(tokens[at].raw, count)) throw unfinished();
        last = columnOf(tokens[at++].raw);
      }
      return {
        of: ({ read, at: { row } }) => read({ row, col }),
        cells: ({ table }) => (table.rows.length ? box({ row: 0, col }, { row: table.rows.length - 1, col: last }) : []),
      };
    }
    if (raw === "(") {
      const part = compare();
      if (!take(")")) throw unfinished();
      return { of: part.of };
    }
    if (raw === "-" || raw === "−") { const part = tail(); return { of: (scope) => { const one = amountOf(part.of(scope)); return { ...one, value: -one.value }; } }; }
    if (raw === "+") return tail();
    throw new Wrong(SYNTAX, `Something is missing before ${raw}.`);
  }
  function tail(): Part {
    const part = first();
    if (!take("%")) return part;
    return { of: (scope) => { const one = amountOf(part.of(scope)); return { ...one, value: one.value / 100n, share: true }; } };
  }
  const chain = (next: () => Part, signs: string[], run: (a: Amount, b: Amount, sign: string) => Amount) => (): Part => {
    let left = next();
    for (let sign = take(...signs); sign; sign = take(...signs)) {
      const [a, b, own] = [left, next(), sign];
      left = { of: (scope) => run(amountOf(a.of(scope)), amountOf(b.of(scope)), own) };
    }
    return left;
  };
  const product = chain(tail, ["*", "×", "/", "÷"], (a, b, sign) => (sign === "*" || sign === "×" ? join(a, b, times(a.value, b.value), "*") : divide(a, b)));
  const sum = chain(product, ["+", "-", "−"], (a, b, sign) => (sign === "+" ? add(a, b) : join(a, b, a.value - b.value, "-")));
  function compare(): Part {
    const left = sum();
    const sign = take("=", "<>", "!=", "<=", ">=", "<", ">");
    if (!sign) return left;
    const right = sum();
    return {
      of(scope) {
        const [a, b] = [left.of(scope), right.of(scope)];
        const isWords = [a, b].some((one) => typeof one === "string");
        const [x, y] = isWords ? [a, b].map((one) => printOf(one).toLowerCase()) : [a, b].map((one) => amountOf(one).value);
        return sign === "=" ? x === y : sign === "<" ? x < y : sign === ">" ? x > y : sign === "<=" ? x <= y : sign === ">=" ? x >= y : x !== y;
      },
    };
  }
  function call(name: Name): Part {
    const parts: Part[] = [];
    if (!take(")")) {
      do parts.push(compare()); while (take(",", ";"));
      if (!take(")")) throw unfinished();
    }
    if (!parts.length) throw new Wrong(SYNTAX, `${name} needs something in its brackets, such as ${name === "if" ? 'if(B2 > 10, "Yes", "No")' : name === "round" ? "round(C2, 2)" : `${name}(${name === "abs" ? "C2" : "C"})`}.`);
    if (name === "if") {
      if (parts.length < 2) throw new Wrong(SYNTAX, 'if needs a question and what follows, such as if(B2 > 10, "Yes", "No").');
      return { of: (scope) => { const is = parts[0].of(scope); return (isAmount(is) ? is.value : is) ? parts[1].of(scope) : parts[2]?.of(scope) ?? null; } };
    }
    if (name === "abs") return { of: (scope) => { const one = amountOf(parts[0].of(scope)); return { ...one, value: size(one.value) }; } };
    if (name === "round") {
      return {
        of(scope) {
          const one = amountOf(parts[0].of(scope));
          const digits = Math.max(0, Math.min(9, Math.trunc(toFloat(amountOf(parts[1]?.of(scope) ?? null).value))));
          return { ...one, value: round(one.value, digits + (one.share ? 2 : 0)), print: { ...one.print, decimals: digits } };
        },
      };
    }
    return {
      of(scope) {
        const values = parts.flatMap((part) => (part.cells ? part.cells(scope).map(scope.read) : [part.of(scope)]));
        if (name === "count") return { value: exact(values.filter((value) => value !== null && value !== "").length), print: PLAIN };
        // Words among the numbers of a column, such as "free", do not count.
        const amounts = values.filter(isAmount);
        if (!amounts.length) return null;
        if (name === "min" || name === "max") return amounts.reduce((best, one) => ((one.value < best.value) === (name === "min") ? one : best));
        const all = amounts.reduce(add);
        return name === "sum" ? all : divide(all, { value: exact(amounts.length), print: PLAIN, free: true });
      },
    };
  }

  const all = compare();
  if (at < tokens.length) throw new Wrong(SYNTAX, `Something is missing before ${peek()}.`);
  return all;
}

/* Cells */

export const formulaOf = (cell: Cell | undefined): string | undefined => (typeof cell === "object" && cell ? cell.formula : undefined);
export const formulaAt = (table: Table, at: At) => formulaOf(slotAt(table, at)?.cell);
/** Is this what people type to begin a formula? */
export const isFormula = (typed: string) => /^\s*=/.test(typed);

export type Result = { text: string; /** Why there is no result, in words. */ wrong?: string };

/** Reads and works out cells. Each one is worked out once. */
function reader(table: Table) {
  const known = new Map<string, Value | Wrong>();
  const points = table.columns.map((_, col) => pointIn(columnTexts(table, col)));
  const open = new Set<string>();
  function plain(at: At): Value {
    const text = textOf(slotAt(table, at)?.cell);
    if (isEmpty(text)) return null;
    const read = readNumber(text, points[at.col]);
    if (!read) return text.trim();
    const share = read.print.after.trim() === "%";
    return { value: share ? read.value / 100n : read.value, print: read.print, share, flat: size(read.value) >= THOUSAND && !read.print.group };
  }
  function work(source: string, at: At): Value {
    let [looked, filled] = [0, 0];
    const read = (to: At) => { const value = cell(to); looked += 1; if (value !== null) filled += 1; return value; };
    const value = parse(source, table.columns.length).of({ table, at, read });
    // A row that nobody filled in yet has no amount, not even 0.
    if (looked && !filled) return null;
    // What prints is what counts, so the numbers on paper add up.
    return isAmount(value) ? { ...value, value: round(value.value, value.print.decimals + (value.share ? 2 : 0)) } : value;
  }
  function cell(at: At): Value {
    // A cell that covers several columns is one value, in its first column.
    const slot = slotAt(table, at);
    if (slot && slot.col !== at.col) return null;
    const source = formulaOf(slot?.cell);
    if (source === undefined) return plain(at);
    const key = nameOf(at);
    let value = known.get(key);
    if (value === undefined) {
      if (open.has(key)) throw new Wrong("#LOOP!", `${key} needs its own result.`);
      open.add(key);
      try { value = work(source, at); } catch (error) {
        if (!(error instanceof Wrong)) throw error;
        value = error;
      }
      open.delete(key);
      known.set(key, value);
    }
    if (value instanceof Wrong) throw value;
    return value;
  }
  return { cell, work };
}
const resultOf = (run: () => Value): Result => {
  try { return { text: printOf(run()) }; } catch (error) {
    if (error instanceof Wrong) return { text: error.code, wrong: error.message };
    throw error;
  }
};
const BLANK = { type: "table", w: 0, columns: [{}], rows: [] } as unknown as Table;
/** What a formula makes in a cell, while people still type it. */
export function tryFormula(table: Table, at: At, typed: string): Result {
  const source = tidyFormula(table, typed);
  // Its own old formula does not count, so only a real circle is one.
  const now = putFormula(table, at, source);
  return resultOf(() => reader(now).cell(at));
}
/** A sum that belongs to no table, such as `1200 * 1.18`. */
export function calculate(typed: string): Result {
  const [sign = ""] = /[₹$€£]/.exec(typed) ?? [];
  // 1,20,000 is one number here, but max(1,200) has two.
  const source = typed.trim().replace(/^=\s*/, "").replace(/[₹$€£]\s*/g, "").replace(/(\d),(?=\d{2,3}(?!\d))/g, /[a-z]/i.test(typed) ? "$&" : "$1");
  return resultOf(() => {
    const value = reader(BLANK).work(source, { row: 0, col: 0 });
    return sign && isAmount(value) && !value.share ? { ...value, print: { ...value.print, before: sign, lakh: sign === "₹" } } : value;
  });
}

const eachFormula = (table: Table, change: (formula: string, at: At, cell: Exclude<Cell, string>) => Cell): Table => {
  const inRow = (cells: Cell[], row: number) => {
    if (!cells.some((cell) => formulaOf(cell) !== undefined)) return cells;
    let col = 0;
    return cells.map((cell) => {
      const at = { row, col };
      col += (typeof cell === "object" && cell.span) || 1;
      return formulaOf(cell) === undefined ? cell : change(formulaOf(cell)!, at, cell as Exclude<Cell, string>);
    });
  };
  const rows = table.rows.map(inRow);
  const footer = table.footer?.map((line, i) => { const cells = line.cells && inRow(line.cells, table.rows.length + i); return cells === line.cells ? line : { ...line, cells }; });
  return { ...table, rows: rows.every((row, i) => row === table.rows[i]) ? table.rows : rows, ...(footer && !footer.every((line, i) => line === table.footer![i]) ? { footer } : {}) };
};
export const hasFormulas = (table: Table) => [...table.rows, ...(table.footer ?? []).map(({ cells = [] }) => cells)].some((cells) => cells.some((cell) => formulaOf(cell) !== undefined));

/** Works every formula out again. A table without one stays the same object. */
export function calc(table: Table): Table {
  if (!hasFormulas(table)) return table;
  const { cell } = reader(table);
  const found = new Map<string, Value | null>();
  /** The most digits after the point in each column, so that 120.00 stands above 37.50. */
  const digits = new Map<string, number>();
  const kindOf = (value: Amount, { row, col }: At) => `${col} ${row >= table.rows.length} ${Boolean(value.share)} ${value.print.before}${value.print.after}`;
  eachFormula(table, (_, at, own) => {
    try {
      const value = cell(at);
      found.set(nameOf(at), value);
      if (isAmount(value)) digits.set(kindOf(value, at), Math.max(digits.get(kindOf(value, at)) ?? 0, value.print.decimals));
    } catch (error) { if (!(error instanceof Wrong)) throw error; }
    return own;
  });
  return eachFormula(table, (_, at, own) => {
    const value = found.get(nameOf(at));
    const text = value === undefined ? resultOf(() => cell(at)).text : printOf(isAmount(value) ? { ...value, print: { ...value.print, decimals: digits.get(kindOf(value, at))! } } : value);
    return own.text === text && !own.runs ? own : { ...own, runs: undefined, text };
  });
}

/** Puts a formula into a cell. The look of the cell stays. A line of the totals has to have cells, see `pin`. */
export function putFormula(table: Table, { row, col }: At, formula: string): Table {
  const put = (cells: Cell[] | undefined): Cell[] => {
    const slots = slotsOf(table, row);
    return (cells?.length === slots.length ? cells : slots.map(({ cell }) => cell)).map((cell, i) => {
      if (col < slots[i].col || col >= slots[i].col + slots[i].span) return cell;
      const { runs, ...rest } = typeof cell === "object" ? cell : { text: cell, runs: undefined };
      return { ...rest, formula };
    });
  };
  if (row < 0) return table;
  if (row < table.rows.length) return { ...table, rows: table.rows.map((cells, i) => (i === row ? put(cells) : cells)) };
  return { ...table, footer: table.footer!.map((line, i) => (i === row - table.rows.length ? { ...line, cells: put(line.cells) } : line)) };
}

/* Following rows and columns that move */

type Way = (at: number) => number | null;
const still: Way = (at) => at;

/** Writes a formula again for a table whose rows and columns stand in other places. `null` is a place that is gone. */
export function follow(formula: string, row: Way, col: Way = still, grow: (bottom: number) => number = still as (bottom: number) => number): string {
  let tokens: Token[];
  try { tokens = tokensOf(formula); } catch { return formula; }
  /** The ends of a range after a move. What it covered stays covered when it still lies together. */
  const ends = (from: number, to: number, way: Way): [number, number] | null => {
    const [low, high] = [Math.min(from, to), Math.max(from, to)];
    const all = Array.from({ length: high - low + 1 }, (_, i) => way(low + i)).filter((one) => one !== null);
    if (!all.length) return null;
    const [least, most] = [Math.min(...all), Math.max(...all)];
    // New places in the middle belong to it. Places that were carried out of it do not take it along.
    const isWhole = most - least + 1 === all.length || (way(low) === least && way(high) === most);
    return isWhole ? [least, most] : [low, high];
  };
  let text = "";
  for (let i = 0; i < tokens.length; i++) {
    const { kind, raw } = tokens[i];
    const other = tokens[i + 1]?.raw === ":" && tokens[i + 2]?.kind === kind ? tokens[i + 2].raw : null;
    if (kind === "cell") {
      const from = cellIn(raw);
      if (other) {
        const to = cellIn(other);
        const rows = ends(from.row, to.row, row);
        const cols = ends(from.col, to.col, col);
        text += rows && cols ? `${nameOf({ row: rows[0], col: cols[0] })}:${nameOf({ row: from.row === to.row ? rows[1] : grow(rows[1]), col: cols[1] })}` : "#REF!";
        i += 2;
        continue;
      }
      const at = { row: row(from.row), col: col(from.col) };
      text += at.row === null || at.col === null ? "#REF!" : nameOf(at as At);
    } else if (kind === "word" && /^[A-Z]{1,2}$/.test(raw)) {
      const cols = ends(columnOf(raw), columnOf(other ?? raw), col);
      text += cols ? `${letterOf(cols[0])}${other ? `:${letterOf(cols[1])}` : ""}` : "#REF!";
      if (other) i += 2;
    } else text += raw;
  }
  return text;
}
/** Does it look at cells of its own row? Then it means the same in every other row. */
export const usesRow = (formula: string, row: number): boolean => {
  try {
    const tokens = tokensOf(formula).filter(({ kind }) => kind !== "gap");
    return tokens.some(({ kind, raw }, i) => (kind === "cell" ? cellIn(raw).row === row : kind === "word" && /^[A-Z]{1,2}$/.test(raw) && !/^(?:sum|average|min|max|count)$/.test(tokens[i - 2]?.raw ?? "")));
  } catch { return false; }
};
/** The same formula for another row: what looks at its own row looks at the new one. */
export const forRow = (formula: string, from: number, to: number) => follow(formula, (row) => (row === from ? to : row));

/** All formulas after rows and columns got other places. */
export const followAll = (table: Table, row: Way, col?: Way, grow?: (bottom: number) => number): Table =>
  eachFormula(table, (formula, _, cell) => { const next = follow(formula, row, col, grow); return next === formula ? cell : { ...cell, formula: next }; });

/** Writes a formula into a cell. When the column has nothing else yet, all its rows get it, each one for its own row. */
export function setFormula(table: Table, at: At, typed: string): Table {
  const formula = tidyFormula(table, typed);
  let next = putFormula(table, at, formula);
  const isRow = at.row >= 0 && at.row < table.rows.length;
  // What does not work goes into no other row.
  if (tryFormula(table, at, formula).text === SYNTAX) return next;
  if (!isRow || !usesRow(formula, at.row) || !columnTexts(table, at.col).every((text, row) => row === at.row || isEmpty(text)) || table.rows.some((_, row) => slotAt(table, { row, col: at.col })!.span > 1 || (row !== at.row && formulaAt(table, { row, col: at.col }) !== undefined))) return next;
  table.rows.forEach((_, row) => { if (row !== at.row) next = putFormula(next, { row, col: at.col }, forRow(formula, at.row, row)); });
  return next;
}
/** The cells that a formula looks at, to show them. */
export function cellsOf(table: Table, at: At, typed: string): At[] {
  const found: At[] = [];
  try {
    for (const tokens = tokensOf(tidyFormula(table, typed)).filter(({ kind }) => kind !== "gap"); tokens.length; tokens.shift()) {
      const [{ kind, raw }, colon, to] = tokens;
      if (kind === "cell") {
        const isRange = colon?.raw === ":" && to?.kind === "cell";
        found.push(...box(cellIn(raw), cellIn(isRange ? to.raw : raw)));
        if (isRange) tokens.splice(0, 2);
      } else if (kind === "word" && isColumn(raw, table.columns.length)) {
        const isRow = at.row < table.rows.length && usesRow(raw, at.row);
        found.push(...(isRow && !/\(/.test(typed) ? [{ row: at.row, col: columnOf(raw) }] : box({ row: 0, col: columnOf(raw) }, { row: Math.max(0, table.rows.length - 1), col: columnOf(raw) })));
      }
    }
  } catch { /* While people type, it may be no formula yet. */ }
  return found.filter(({ row, col }) => row >= firstRow(table) && row <= lastRow(table) && col < table.columns.length);
}
