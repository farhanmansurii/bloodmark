/**
 * Totals that stay right. A document holds only what is printed, so nothing says how a number was made.
 * But a number that was the sum of its column before a change has to be the sum after it too.
 */

import { calc, formulaAt, letterOf, putFormula } from "./formulas.ts";
import { decimalsOf, exact, over, readNumber, readNumbers, round, times, writeNumber, type Exact, type Numbers, type Print } from "./numbers.ts";
import { columnTexts, lastRow, lineAt, pack, pin, removeRows, setText, slotsOf, textAt, textOf, type At, type Cell, type Line, type Table } from "./table.ts";

export type TotalKind = "sum" | "average" | "count" | "smallest" | "largest";
export const TOTALS: TotalKind[] = ["sum", "average", "count", "smallest", "largest"];

/** What people write beside such a total. */
const NAMES: Record<Exclude<TotalKind, "sum">, RegExp> = {
  average: /\b(?:average|avg|mean)\b|ø/i,
  count: /\b(?:count|number of|how many|entries)\b/i,
  smallest: /\b(?:smallest|lowest|least|min(?:imum)?)\b/i,
  largest: /\b(?:largest|highest|most|max(?:imum)?)\b/i,
};
const MINUS = /\b(?:discount|less|minus|deduct\w*|paid|advance|refund|rebate)\b/i;

const isTiny = (value: Exact) => value === 0n || value === exact(1) || value === exact(-1);

function totalOf(kind: TotalKind, texts: string[]): Exact | null {
  if (kind === "count") return exact(texts.filter((text) => text.trim()).length);
  const values = readNumbers(texts)?.values.filter((value) => value !== null);
  if (!values?.length) return null;
  if (kind === "smallest" || kind === "largest") return values.reduce((best, one) => ((one < best) === (kind === "smallest") ? one : best));
  const all = values.reduce((sum, one) => sum + one, 0n);
  return kind === "sum" ? all : over(all, exact(values.length));
}

/** A number in the footer. `line` counts from the first line of the footer. */
type Amount = { line: number; col: number; text: string; value: Exact; print: Print; label: string };
function amounts(table: Table): Amount[] {
  return (table.footer ?? []).flatMap((_, line) => {
    const slots = slotsOf(table, table.rows.length + line);
    const read = slots.map(({ cell }) => readNumber(textOf(cell)));
    const label = slots.filter((_, i) => !read[i]).map(({ cell }) => textOf(cell)).join(" ");
    // The label of a line may be a number too, such as a year.
    return slots.flatMap(({ cell, col }, i) => (read[i] && (i || slots.length === 1 || lineAt(table, table.rows.length + line)!.cells) ? [{ line, col, text: textOf(cell), ...read[i]!, label: label || textOf(slots[0].cell) }] : []));
  });
}

/** Works a number out of a table again. */
type Rule = { of: (table: Table) => Exact | null; isSum?: boolean };

/** All that a number of the footer can be. The sure ones say so in their name or stand where a total stands, first come first served. */
function rulesOf(table: Table, { line, col, value, print, label }: Amount): { sure: Rule[]; maybe: Rule[] } {
  const own = Math.min(col, table.columns.length - 1);
  const total = (kind: TotalKind, at = own): Rule => ({ of: (now) => totalOf(kind, columnTexts(now, at)), isSum: kind === "sum" });
  const labelOf = (now: Table, at: number) => slotsOf(now, now.rows.length + at).map(({ cell }) => textOf(cell)).join(" ");
  const above = (now: Table, at: number) => (at < 0 ? total("sum").of(now) : readNumber(textAt(now, { row: now.rows.length + at, col }))?.value ?? null);
  /** The lines from one on, each with its sign. Line -1 is the sum of the rows. */
  const chain = (from: number, isLess: (line: number) => boolean = (at) => at >= 0 && MINUS.test(labelOf(table, at))): Rule => ({
    isSum: true,
    of: (now) => {
      const parts = Array.from({ length: line - from }, (_, i) => ({ part: above(now, from + i), less: isLess(from + i) }));
      return parts[0].part === null ? null : parts.reduce((sum, { part, less }) => (less ? sum - (part ?? 0n) : sum + (part ?? 0n)), 0n);
    },
  });
  const lines = Array.from({ length: line }, (_, i) => i);
  const starts = [...lines, -1];
  /** A share of something above, as in "Tax 18%". The share itself can change too. */
  const shares = [...starts.map((from) => chain(from)), ...lines.map((at): Rule => ({ of: (now) => above(now, at) }))].flatMap((base) => [1n, -1n].map((sign): Rule => ({
    of: (now) => { const [all, part] = [base.of(now), percentIn(labelOf(now, line))]; return all === null || part === null ? null : (sign * times(all, part)) / 100n; },
  })));
  const rest = (from: number): Rule => ({ of: (now) => { const all = chain(from).of(now); return all === null ? null : round(all, 0) - all; } });
  const named = (Object.keys(NAMES) as (keyof typeof NAMES)[]).filter((kind) => NAMES[kind].test(label));
  // An amount at the right edge may belong to another column.
  const others = table.footer![line].cells ? [] : table.columns.map((_, i) => i).filter((i) => i !== own);
  const called = others.filter((at) => { const name = table.columns[at].label?.trim().toLowerCase(); return name && label.toLowerCase().includes(name); });
  const long = starts.filter((from) => line - from > 1);

  const maybe: Rule[] = [
    ...long.filter((from) => line - from < 6).flatMap((from) => Array.from({ length: 2 ** (line - from - 1) }, (_, mask) => chain(from, (at) => Boolean(mask & (1 << (at - from - 1)))))),
    ...others.map((at) => total("sum", at)),
    ...(table.footer![line].cells ? named.length ? [] : [total("average"), total("largest"), total("smallest"), total("count")] : []),
  ];
  // Rows that were rounded for print add up to a bit more or less than their total.
  const texts = columnTexts(table, own);
  const decimals = readNumbers(texts)?.print.decimals;
  const gap = value - (total("sum").of(table) ?? value);
  if (decimals && (gap < 0n ? -gap : gap) <= exact(texts.length) / 2n / 10n ** BigInt(decimals)) maybe.push({ isSum: true, of: (now) => { const all = total("sum").of(now); return all === null ? null : all + gap; } });

  const fits = (rule: Rule) => { const now = rule.of(table); return now !== null && round(now, print.decimals) === value; };
  return {
    sure: [
      ...named.flatMap((kind) => [own, ...others].map((at) => total(kind, at))), total("sum"), ...called.map((at) => total("sum", at)),
      ...(percentIn(label) === null ? [] : shares), ...long.map((from) => chain(from)), ...(/\bround/i.test(label) ? starts.map(rest) : []),
    ].filter(fits),
    maybe: maybe.filter(fits),
  };
}
const percentIn = (label: string) => { const hit = /(\d+(?:[.,]\d+)?)\s*%/.exec(label); return hit ? readNumber(hit[1])!.value : null; };

/** Writes a new value as the old one was written. `was` is the exact value behind the old one, `before` and `after` are its column. */
function rewrite(value: Exact, old: { value: Exact; print: Print }, was: Exact, before: Numbers | null, after: Numbers | null, isSum: boolean): string {
  const { print } = old;
  const needs = decimalsOf(value);
  // 13.50 has two digits because all have, 13.5 has one because it needs it.
  const isFixed = print.decimals > decimalsOf(old.value) || !before || (before.even && before.print.decimals === print.decimals);
  const decimals = was !== old.value ? print.decimals : isSum ? (isFixed ? Math.max(print.decimals, needs) : needs) : Math.max(print.decimals, Math.min(2, needs));
  // A total under a thousand had no group to show.
  const isShort = (old.value < 0n ? -old.value : old.value) < exact(1000);
  return writeNumber(value, { ...print, decimals, group: print.group || (isShort ? after?.print.group ?? "" : ""), lakh: print.lakh || Boolean(after?.print.lakh), point: after?.print.point ?? print.point });
}

/** The columns of a table, each as numbers. */
const numbersOf = (table: Table) => table.columns.map((_, col) => readNumbers(columnTexts(table, col)));

type RowRule = (row: (Exact | null)[]) => Exact | null;
/** Cells of a row that make another one to the right of them: hours x rate, income - cost, the sum of a week. */
function rowRules(col: number, isNumber: (col: number) => boolean, percent: boolean[]): { of: RowRule; from: number[]; isTimes: boolean; isOver?: boolean }[] {
  const left = Array.from({ length: col }, (_, i) => i).filter(isNumber);
  const both = (from: number[], of: (x: Exact, y: Exact) => Exact | null, isTimes = false, isOver = false) => ({ from, isTimes, isOver, of: ([...row]: (Exact | null)[]) => { const [x, y] = from.map((i) => row[i]); return x === null || y === null ? null : of(x, y); } });
  const pairs = left.flatMap((a, i) => left.slice(i + 1).map((b) => [a, b]));
  const ways = pairs.flatMap(([a, b]) => [[a, b], [b, a]]);
  return [
    ...pairs.map(([a, b]) => both([a, b], (x, y) => (percent[a] !== percent[b] ? times(x, y) / 100n : times(x, y)), true)),
    ...ways.map((pair) => both(pair, (x, y) => (y ? over(x, y) : null), true, true)),
    ...ways.map((pair) => both(pair, (x, y) => x - y)),
    ...pairs.map((pair) => both(pair, (x, y) => x + y)),
    ...(left.length > 2 ? [{ from: left, isTimes: false, of: (row: (Exact | null)[]) => left.reduce<Exact>((sum, i) => sum + (row[i] ?? 0n), 0n) }] : []),
  ];
}

/** Numbers in a row that came from other cells of the row follow those. */
function followRows(before: Table, after: Table): { table: Table; followed: At[] } {
  const followed: At[] = [];
  if (before.rows.length > after.rows.length || before.columns.length !== after.columns.length || before.columns.length < 3) return { table: after, followed };
  const changed = after.rows.flatMap((row, i) => (row !== before.rows[i] ? [i] : []));
  // A sort or a move changes many rows, and no number.
  if (!changed.length || (changed.length > 1 && new Set(before.rows.map((row) => JSON.stringify(row))).size && changed.every((i) => before.rows.includes(after.rows[i])))) return { table: after, followed };
  const [was, now] = [numbersOf(before), numbersOf(after)];
  const count = after.columns.length;
  const rowIn = (list: (Numbers | null)[], i: number) => list.map((column) => column?.values[i] ?? null);
  const percent = was.map((column) => column?.print.after.trim() === "%");
  let table = after;
  for (let col = 0; col < count; col++) {
    const own = was[col];
    if (!own) continue;
    const wrote = (i: number) => readNumber(textAt(before, { row: i, col }), own.print.point);
    const holds = (of: RowRule, i: number) => { const [cell, value] = [wrote(i), of(rowIn(was, i))]; return cell && value !== null ? round(value, cell.print.decimals) === cell.value : null; };
    const rules = rowRules(col, (i) => Boolean(was[i]), percent);
    let rule: (typeof rules)[number] | undefined;
    for (const i of changed) {
      const isNew = i >= before.rows.length;
      const texts = [isNew ? "" : textAt(before, { row: i, col }), textAt(after, { row: i, col })];
      // A formula says itself how its number is made.
      if (formulaAt(after, { row: i, col }) !== undefined) continue;
      // What people write in the cell themselves stays.
      if (texts[0] !== texts[1]) continue;
      rule ??= rules.find(({ of, from, isTimes, isOver }) => {
        // Most rules are wrong for the row at hand already.
        if (!isNew && texts[0].trim() && !holds(of, i)) return false;
        let [right, wrong, proofs] = [0, 0, 0];
        for (let k = 0; k < before.rows.length && wrong <= before.rows.length / 4; k++) {
          const result = holds(of, k);
          if (result === false) wrong += 1;
          if (!result) continue;
          right += 1;
          const parts = from.map((at) => was[at]!.values[k]);
          // One times something, or plus zero, proves nothing. A quotient that is exact in every row may as well be a factor.
          if (parts.every((value) => value !== null && (isTimes ? !isTiny(value) : value !== 0n)) && !(isOver && times(own.values[k]!, parts[1]!) === parts[0])) proofs += 1;
        }
        return right >= wrong * 3 && proofs >= (isTimes ? 1 : 3);
      });
      if (!rule || (!isNew && texts[0].trim() && holds(rule.of, i) !== true)) continue;
      const values = rowIn(now, i).map((value, k) => (k === col ? null : value));
      if (rule.from.some((at) => values[at] === null)) continue;
      const value = rule.of(values)!;
      const old = wrote(i) ?? { value: 0n, print: own.print };
      const text = texts[0].trim() ? rewrite(value, old, rule.of(rowIn(was, i))!, own, own, !rule.isTimes) : writeNumber(value, { ...own.print, decimals: own.even ? own.print.decimals : Math.min(2, decimalsOf(value)) });
      if (text === texts[1]) continue;
      table = setText(table, { row: i, col }, text);
      now[col] = readNumbers(columnTexts(table, col));
      followed.push({ row: i, col });
    }
  }
  return { table, followed };
}

export type Kept = {
  table: Table;
  /** Cells that changed because others did. */
  followed: At[];
  /** Totals that nothing explains, although the numbers above them changed. Somebody has to look at them. */
  lost: At[];
};

/** Brings the numbers that depend on others up to date after a change. */
export function keepTotals(before: Table, after: Table): Kept {
  if (before.rows === after.rows && before.footer === after.footer) return { table: after, followed: [], lost: [] };
  let { table, followed } = followRows(before, after);
  const lost: At[] = [];
  const old = amounts(before);
  if (!old.length || !table.footer) return { table, followed, lost };
  const count = Math.min(before.columns.length, table.columns.length);
  const numbers = (one: Table, col: number) => readNumbers(columnTexts(one, col));
  /** The same numbers in another order make the same total. */
  const isChanged = (col: number) => {
    const [was, now] = [before, table].map((one) => columnTexts(one, col));
    if (was.length === now.length && was.every((text, i) => text === now[i])) return false;
    const list = (one: Table) => (numbers(one, col)?.values ?? []).filter((value) => value !== null).sort().join();
    return list(before) !== list(table);
  };
  let isMoving = false;
  for (const amount of old) {
    const { line, col } = amount;
    if (line >= table.footer.length) continue;
    const at = { row: table.rows.length + line, col };
    if (textAt(table, at) !== amount.text || formulaAt(table, at) !== undefined) { isMoving = true; continue; }
    const own = Math.min(col, count - 1);
    const { sure, maybe } = rulesOf(before, amount);
    const rules = sure.length ? sure.slice(0, 1) : maybe;
    const values = new Set(rules.map((rule) => rule.of(table)));
    const [value] = values;
    // Two explanations that lead to different numbers explain nothing.
    if (values.size !== 1 || value === null) {
      if (isMoving || (before.footer![line].cells ? isChanged(own) : before.columns.some((_, i) => i < count && isChanged(i)))) lost.push(at);
      continue;
    }
    const from = rules[0].of(before)!;
    if (value === from) continue;
    const text = rewrite(value, amount, from, numbers(before, own), numbers(table, own), Boolean(rules[0].isSum));
    if (text === amount.text) continue;
    table = setText(table, at, text);
    followed.push(at);
    isMoving = true;
  }
  return { table, followed, lost };
}

/** Which total a column has, for a menu. */
export function totalIn(table: Table, col: number): { line: number; kind: TotalKind | null } | null {
  const found = amounts(table).filter((amount) => Math.min(amount.col, table.columns.length - 1) === col).at(-1);
  if (!found) return null;
  const texts = columnTexts(table, col);
  const named = (Object.keys(NAMES) as (keyof typeof NAMES)[]).find((kind) => NAMES[kind].test(found.label));
  const fits = (kind: TotalKind) => { const value = totalOf(kind, texts); return value !== null && round(value, found.print.decimals) === found.value; };
  return { line: found.line, kind: named && fits(named) ? named : TOTALS.find(fits) ?? null };
}

/** Cells in a column with a total that hold words, so the total leaves them out. */
export function leftOut(table: Table): At[] {
  return table.columns.flatMap((_, col) => {
    const total = totalIn(table, col);
    if (!total?.kind || total.kind === "count") return [];
    return readNumbers(columnTexts(table, col))?.odd.map((row) => ({ row, col })) ?? [];
  });
}

/** Writes a total under a column, in the place of the one that it has unless `keeps` is set. It goes into the line with the same name, so several columns share one line. */
export function addTotal(table: Table, col: number, kind: TotalKind, name: string, keeps = false): Table {
  const texts = columnTexts(table, col);
  const value = totalOf(kind, texts);
  const numbers = readNumbers(texts);
  if (value === null) return table;
  const plain: Print = { before: "", after: "", decimals: 0, point: ".", group: "", lakh: false, brackets: false };
  const own = kind === "count" ? plain : numbers!.print;
  const needs = decimalsOf(value);
  const decimals = kind === "count" ? 0 : kind === "average" ? Math.max(own.decimals, Math.min(2, needs)) : numbers!.even ? Math.max(own.decimals, needs) : needs;
  const text = writeNumber(value, { ...own, decimals });
  const next = pin(keeps ? table : removeTotal(table, col));
  const count = table.columns.length;
  const footer = [...(next.footer ?? [])];
  const row = (i: number) => next.rows.length + i;
  const free = footer.findIndex((line, i) => {
    const slots = slotsOf(next, row(i));
    const own = slots.find((slot) => col >= slot.col && col < slot.col + slot.span)!;
    return line.cells && slots.some((slot) => textOf(slot.cell).trim() === name) && (textOf(own.cell) === "" || (own.col < col && own.span > 1));
  });
  const amount: Cell = table.columns[col].align === "right" ? text : { text, align: "right" };
  if (free < 0) {
    // The name stands in front of the amount, and covers the columns between them.
    const cells: Cell[] = [];
    if (col > 0) cells.push(col > 1 ? { text: name, span: col } : name);
    cells.push(amount, ...Array.from({ length: count - col - 1 }, () => ""));
    if (col === 0 && count > 1) cells[1] = name;
    return { ...next, footer: [...footer, { cells, bold: true } as Line] };
  }
  const cells = slotsOf(next, row(free)).flatMap((slot) => {
    if (col < slot.col || col >= slot.col + slot.span) return [{ ...slot }];
    // A name that covers this column makes room for the amount.
    const [before, after] = [col - slot.col, slot.col + slot.span - col - 1];
    return [...(before ? [{ ...slot, span: before }] : []), { cell: amount, col, span: 1 }, ...Array.from({ length: after }, (_, i) => ({ cell: "" as Cell, col: col + 1 + i, span: 1 }))];
  });
  footer[free] = { ...footer[free], cells: pack(cells) };
  return { ...next, footer };
}
/** Lines at the end of a pasted table that add up the rows above them become its footer. New rows then go in front of them. */
export function withFooter(table: Table): Table {
  const count = table.rows.length;
  const isBold = (cell: Cell) => typeof cell === "object" && cell.bold === true;
  for (let row = Math.max(2, count - 6); row < count; row++) {
    const next: Table = { ...table, rows: table.rows.slice(0, row), footer: table.rows.slice(row).map((cells) => ({ cells })) };
    const first = amounts(next).filter(({ line }) => !line);
    const cells = slotsOf(next, row).map(({ cell }) => cell);
    const words = cells.map(textOf).join(" ");
    // Row numbers such as 1, 2, 3 add up too, so something else has to look like a total.
    const isTotal = /\b(?:sub-?)?(?:total|sum|amount|gesamt|summe|suma|somme|totaal|totale|jumlah)|कुल|योग/i.test(words) || (cells.some(isBold) && !table.rows[0].some(isBold)) || (row > 2 && cells.some((cell) => !textOf(cell).trim()));
    const isSum = ({ col, value, print }: Amount) => { const sum = totalOf("sum", columnTexts(next, col)); return sum !== null && round(sum, print.decimals) === value; };
    const isKnown = (amount: Amount) => { const { sure, maybe } = rulesOf(next, amount); return sure.length + maybe.length > 0; };
    if (!first.length || !isTotal || !first.every(isSum) || !amounts(next).filter(({ line }) => line === count - row - 1).every(isKnown)) continue;
    const hasLook = next.footer!.some((line) => line.cells!.some(isBold));
    return hasLook ? next : { ...next, footer: next.footer!.map((line, i, all) => (i === all.length - 1 ? { ...line, bold: true } : line)) };
  }
  return table;
}
/** Takes the total of a column away, and its line when no other number stands there. */
export function removeTotal(table: Table, col: number, line = totalIn(table, col)?.line): Table {
  if (line === undefined) return table;
  const next = pin(table);
  const row = next.rows.length + line;
  const gone = setText(next, { row, col }, "");
  return amounts(gone).some((amount) => amount.line === line) ? gone : removeRows(gone, row, row);
}
const CALLS: Record<TotalKind, string> = { sum: "sum", average: "average", count: "count", smallest: "min", largest: "max" };
const callOf = (kind: TotalKind, col: number) => `${CALLS[kind]}(${letterOf(col)})`;
/** The line of the footer where a formula makes this total of a column, or -1. */
export const lineOf = (table: Table, col: number, kind: TotalKind) => (table.footer ?? []).findIndex((_, i) => formulaAt(table, { row: table.rows.length + i, col }) === callOf(kind, col));
/** Puts a total with a formula under a column, or takes it away again. One total takes the place of another, but what people wrote themselves stays. */
export function switchTotal(table: Table, col: number, kind: TotalKind, name: string): Table {
  const there = lineOf(table, col, kind);
  if (there >= 0) return removeTotal(table, col, there);
  const other = TOTALS.find((one) => lineOf(table, col, one) >= 0);
  const bare = other ? removeTotal(table, col, lineOf(table, col, other)) : table;
  const next = addTotal(bare, col, kind, name, true);
  if (next === bare) return table;
  const line = next.footer!.findIndex((_, i) => { const at = { row: next.rows.length + i, col }; return isNew(bare, next, at); });
  return calc(putFormula(next, { row: next.rows.length + line, col }, callOf(kind, col)));
}
const isNew = (before: Table, after: Table, at: At) => Boolean(textAt(after, at)) && (at.row > lastRow(before) || textAt(before, at) !== textAt(after, at));

/** What people typed in a cell of numbers gets the look of the others: 1300 becomes 1,300.00. A number that they write out stays, and so does one that they type a second time. */
export function likeOthers(table: Table, { row, col }: At, typed: string): string {
  const text = typed.trim();
  if (row < 0 || !/^[-−]?(?:\d+(?:[.,]\d+)?|[.,]\d+)$/.test(text)) return typed;
  const isLine = Boolean(lineAt(table, row));
  const old = textAt(table, { row, col });
  const numbers = readNumbers(isLine ? [old] : columnTexts(table, col).filter((_, i) => i !== row || Boolean(readNumber(old))));
  if (!numbers || numbers.odd.length) return typed;
  const { print, even } = numbers;
  const read = readNumber(text, print.point);
  if (!read || readNumber(old, print.point)?.value === read.value) return typed;
  return writeNumber(read.value, { ...print, decimals: Math.max(even ? print.decimals : 0, read.print.decimals), group: print.group });
}

/** Brings everything in a table up to date after a change: first the formulas, then the totals without one, and then what looks at those. */
export const settled = (before: Table, after: Table): Table => calc(keepTotals(before, calc(after)).table);
