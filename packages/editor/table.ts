/** A table as a grid, without a screen. Each function returns a new table and leaves the old one as it was. */

import type { Element, Json } from "./index.ts";
import { followAll, forRow, follow, formulaAt, formulaOf, putFormula, usesRow } from "./formulas.ts";
import { isEmpty, readNumbers } from "./numbers.ts";
import { runLabel, type TextRun } from "./richtext.ts";

export type Look = { bold?: boolean; italic?: boolean; color?: string; fill?: string; align?: "left" | "center" | "right" };
/** A cell with a span leaves out the cells that it covers, so a row can hold fewer cells than there are columns. */
export type Cell = string | (Look & { text?: string; runs?: TextRun[]; span?: number; /** How its text was made, see `formulas.ts`. */ formula?: string });
export type Column = Omit<Look, "italic"> & { label?: string; width?: number };
/** A line after the last row: a label with one amount at the right edge, or one cell for each column. */
export type Line = Omit<Look, "italic" | "align"> & { label?: string; text?: string; cells?: Cell[] };
export type Table = Element & { w: number; columns: Column[]; rows: Cell[][]; footer?: Line[] };

/** Row -1 is the header. The lines of the footer follow after the last row. */
export type At = { row: number; col: number };
/** All cells from one corner to the other, both included. */
export type Area = { top: number; left: number; bottom: number; right: number };
/** A cell with the first column it covers and how many. */
export type Slot = { cell: Cell; col: number; span: number };

export const HEAD = -1;

/** `null` for everything that is no table with printed cells, such as the table of a template. */
export function tableOf(el: Element | undefined): Table | null {
  if (el?.type !== "table" || !Array.isArray(el.columns) || !el.columns.length) return null;
  const rows = Array.isArray(el.rows) ? el.rows : [];
  if (!rows.every(Array.isArray)) return null;
  const columns = el.columns as Column[];
  return { ...el, w: Number(el.w) || columns.reduce((sum, { width = 0 }) => sum + width, 0), columns, rows } as Table;
}

/** The keys that differ, for a `patch`. */
export function patchOf(before: Element, after: Element): Record<string, Json> {
  const keys = new Set([...Object.keys(before), ...Object.keys(after)]);
  // The rows make the height. An old one would be wrong now.
  return Object.fromEntries([...keys].filter((key) => before[key] !== after[key] || (key === "h" && after.type === "table")).map((key) => [key, key === "h" ? null : after[key] ?? null]));
}

export const hasHead = (table: Table) => table.header !== false;
export const firstRow = (table: Table) => (hasHead(table) ? HEAD : 0);
export const lastRow = (table: Table) => table.rows.length + (table.footer?.length ?? 0) - 1;
export const lineAt = (table: Table, row: number): Line | undefined => table.footer?.[row - table.rows.length];

/* Cells */

export const textOf = (cell: Cell | undefined): string =>
  typeof cell === "object" && cell ? (cell.runs ? cell.runs.map(runLabel).join("") : cell.text ?? "") : cell === undefined || cell === null ? "" : String(cell);
const lookOf = (cell: Cell | undefined) => {
  if (typeof cell !== "object" || !cell) return {};
  const { text, runs, span, formula, ...look } = cell;
  return look;
};
/** A cell that is only a text is written as one. */
function tidy({ text = "", ...rest }: Exclude<Cell, string>): Cell {
  const look = Object.fromEntries(Object.entries(rest).filter(([key, value]) => value !== null && value !== undefined && !(key === "span" && value === 1)));
  return Object.keys(look).length ? { ...(look.runs ? {} : { text }), ...look } : text;
}
export const withText = (cell: Cell | undefined, text: string): Cell => tidy({ ...(typeof cell === "object" ? cell : {}), runs: undefined, formula: undefined, text });
const withLook = (cell: Cell, look: Look): Cell => tidy({ ...(typeof cell === "object" ? cell : { text: textOf(cell) }), ...look });
const withSpan = ({ cell, span }: Slot): Cell => (typeof cell === "object" || span > 1 ? tidy({ ...(typeof cell === "object" ? cell : { text: textOf(cell) }), span }) : cell);

/** The cells of a list with the columns they cover. */
function spread(cells: Cell[], count: number): Slot[] {
  const slots: Slot[] = [];
  for (let col = 0, i = 0; col < count; i++) {
    const cell = cells[i] ?? "";
    const span = Math.max(1, Math.min(count - col, (typeof cell === "object" && cell.span) || 1));
    slots.push({ cell, col, span });
    col += span;
  }
  return slots;
}
export const pack = (slots: Slot[]): Cell[] => slots.map(withSpan);
/** Cells of its own in place of one that covers several. */
const apart = ({ cell, col, span }: Slot): Slot[] => Array.from({ length: span }, (_, i) => ({ cell: i ? tidy(lookOf(cell)) : cell, col: col + i, span: 1 }));

/** The cells of any row, header and footer too. */
export function slotsOf(table: Table, row: number): Slot[] {
  const count = table.columns.length;
  if (row < 0) return table.columns.map(({ label = "" }, col) => ({ cell: label, col, span: 1 }));
  const line = lineAt(table, row);
  if (!line || line.cells) return spread(line?.cells ?? table.rows[row] ?? [], count);
  // In a table with one column, the amount still has a place of its own.
  const own = Math.max(1, count - 1);
  return [{ cell: line.label ?? "", col: 0, span: own }, { cell: line.text ?? "", col: own, span: 1 }];
}
export const slotAt = (table: Table, { row, col }: At): Slot | undefined => slotsOf(table, row).find((slot) => col >= slot.col && col < slot.col + slot.span);
export const textAt = (table: Table, at: At) => textOf(slotAt(table, at)?.cell);
/** Rows never change in place, so the texts of one are read once. */
const known = new WeakMap<Cell[], string[]>();
function textsOf(row: Cell[], count: number): string[] {
  let texts = known.get(row);
  if (texts?.length !== count) {
    texts = spread(row, count).flatMap(({ cell, span }) => [textOf(cell), ...Array.from({ length: span - 1 }, () => "")]);
    known.set(row, texts);
  }
  return texts;
}
/** The printed texts of one column, without header and footer. */
export const columnTexts = (table: Table, col: number) => table.rows.map((row) => textsOf(row, table.columns.length)[col]);

/** How a cell prints, with everything it takes from its column, its line and the table. */
export function lookAt(table: Table, at: At): Required<Look> {
  const column = table.columns[at.col] ?? {};
  const line = lineAt(table, at.row);
  const own: Look = lookOf(slotAt(table, at)?.cell);
  const base = { bold: false, italic: false, color: String(table.color ?? "#1a202c"), fill: "none", align: "left" as const };
  const set = (look: Look) => Object.fromEntries(Object.entries(look).filter(([key, value]) => key in base && value !== undefined && value !== null));
  if (at.row < 0) return { ...base, bold: true, color: String(table.header_color ?? "#2d3748"), fill: String(table.header_fill ?? "#edf2f7"), align: column.align ?? "left" };
  if (line && !line.cells) return { ...base, ...set(line), align: at.col >= table.columns.length - 1 && at.col > 0 ? "right" : (table.footer_align as "right") ?? "left" };
  // A line has its own look. From the column it takes only where the words stand.
  if (line) return { ...base, ...set(line), align: column.align ?? "left", ...set(own) };
  return { ...base, ...set(column), ...set(own) };
}

/** Writes one row again. */
function putRow(table: Table, row: number, change: (slots: Slot[]) => Slot[]): Table {
  const count = table.columns.length;
  if (row < 0) {
    const labels = change(slotsOf(table, row));
    return { ...table, columns: table.columns.map((column, i) => (labels[i] ? { ...column, label: textOf(labels[i].cell) } : column)) };
  }
  if (row < table.rows.length) return { ...table, rows: table.rows.map((cells, i) => (i === row ? pack(change(spread(cells, count))) : cells)) };
  return {
    ...table,
    footer: table.footer!.map((line, i) => {
      if (i !== row - table.rows.length) return line;
      const slots = change(slotsOf(table, row));
      return line.cells ? { ...line, cells: pack(slots) } : { ...line, label: textOf(slots[0].cell), text: textOf(slots[1].cell) };
    }),
  };
}

/** Changes the text of one cell. Its look stays. */
export const setText = (table: Table, at: At, text: string): Table =>
  putRow(table, at.row, (slots) => slots.map((slot) => (at.col >= slot.col && at.col < slot.col + slot.span ? { ...slot, cell: withText(slot.cell, text) } : slot)));

const inside = (area: Area, row: number, { col, span }: Slot) => row >= area.top && row <= area.bottom && col + span > area.left && col <= area.right;
function eachIn(table: Table, area: Area, change: (cell: Cell) => Cell): Table {
  for (let row = Math.max(area.top, firstRow(table)); row <= Math.min(area.bottom, lastRow(table)); row++)
    table = putRow(table, row, (slots) => slots.map((slot) => (inside(area, row, slot) ? { ...slot, cell: change(slot.cell) } : slot)));
  return table;
}
export const clear = (table: Table, area: Area): Table => eachIn(table, area, (cell) => withText(cell, ""));

/** Gives cells a look, `undefined` takes one back. A look for whole columns goes to the columns, so new rows have it too. */
export function setLook(table: Table, area: Area, look: Look): Table {
  let next = table;
  if (area.top < 0) {
    // The header has one look for all columns.
    if ("fill" in look && area.bottom < 0) next = { ...next, header_fill: look.fill ?? "none" };
    if ("color" in look && area.bottom < 0) next = { ...next, header_color: look.color };
  }
  const rows = table.rows.length;
  const isWhole = area.top <= 0 && area.bottom >= rows - 1;
  const { italic, ...forColumn } = look;
  const inArea = (col: number) => col >= area.left && col <= area.right;
  if (isWhole || (area.top < 0 && "align" in look)) {
    const own = isWhole ? forColumn : { align: look.align };
    next = { ...next, columns: next.columns.map((column, col) => (inArea(col) ? (Object.fromEntries(Object.entries({ ...column, ...own }).filter(([, value]) => value !== undefined)) as Column) : column)) };
  }
  const bare = Object.fromEntries(Object.keys(forColumn).map((key) => [key, undefined])) as Look;
  for (let row = Math.max(0, area.top); row <= Math.min(area.bottom, lastRow(table)); row++) {
    const line = lineAt(next, row);
    if (line && !line.cells) {
      const { align, ...rest } = forColumn;
      next = { ...next, ...(align && area.left === 0 ? { footer_align: align === "right" ? "right" : undefined } : {}), footer: next.footer!.map((one) => (one === line ? (Object.fromEntries(Object.entries({ ...one, ...rest }).filter(([, value]) => value !== undefined)) as Line) : one)) };
    } else {
      const own = isWhole && !line ? { ...bare, ...("italic" in look ? { italic } : {}) } : look;
      next = putRow(next, row, (slots) => slots.map((slot) => (inside(area, row, slot) ? { ...slot, cell: withLook(slot.cell, own) } : slot)));
    }
  }
  return next;
}

/** Joins the cells of an area in each row to one, or takes them apart again. */
export function merge(table: Table, area: Area): Table {
  for (let row = Math.max(0, area.top); row <= Math.min(area.bottom, lastRow(table)); row++) {
    if (lineAt(table, row) && !lineAt(table, row)!.cells) continue;
    table = putRow(table, row, (slots) => {
      const picked = slots.filter((slot) => inside(area, row, slot));
      if (picked.length < 2) return slots.flatMap((slot) => (picked.includes(slot) ? apart(slot) : [slot]));
      const text = picked.map((slot) => textOf(slot.cell)).filter(Boolean).join(" ");
      const one = { cell: withText(picked[0].cell, text), col: picked[0].col, span: picked.reduce((sum, slot) => sum + slot.span, 0) };
      return slots.flatMap((slot) => (slot === picked[0] ? [one] : picked.includes(slot) ? [] : [slot]));
    });
  }
  return table;
}

/* Widths */

const fix = (value: number) => Math.round(value * 100) / 100;
const sum = (list: number[]) => list.reduce((all, one) => all + one, 0);

/** The widths as they print. Columns without one share what the others leave. */
export function widthsOf({ columns, w }: Table): number[] {
  const open = columns.filter(({ width }) => !(width! > 0)).length;
  const left = Math.max(0, w - sum(columns.map(({ width = 0 }) => width)));
  return columns.map(({ width }) => (width! > 0 ? width! : left / open));
}
/** Writes the widths down. The table gets as wide as all of them. */
export function setWidths(table: Table, widths: number[]): Table {
  const fixed = widths.map(fix);
  return { ...table, w: fix(sum(fixed)), columns: table.columns.map((column, i) => ({ ...column, width: fixed[i] })) };
}
/** Brings widths to a sum. Room is taken where a column has more than it needs (`least`), so numbers do not break. */
export function share(widths: number[], total: number, least: number[] = []): number[] {
  const over = sum(widths) - total;
  const spare = widths.map((width, i) => (over > 0 ? Math.max(0, width - (least[i] ?? 0)) : width));
  const all = sum(spare);
  let next = all > 0 && over <= all ? widths.map((width, i) => width - (over * spare[i]) / all) : widths.map((width) => (width * total) / sum(widths));
  next = next.map(fix);
  // What the rounding left over goes to the widest column, where nobody sees it.
  next[next.indexOf(Math.max(...next))] += fix(total - sum(next));
  return next;
}
/** The least width: one letter and the space beside it. */
export const leastWidth = (table: Table) => Number(table.cell_padding ?? 4) * 2 + Number(table.font_size ?? 9);

/** Moves the line after a column. The table keeps its width. */
export function moveLine(table: Table, col: number, by: number): Table {
  const widths = widthsOf(table);
  const least = leastWidth(table);
  const [low, high] = [least - widths[col], widths[col + 1] - least];
  const step = Math.max(Math.min(low, 0), Math.min(Math.max(high, 0), by));
  return setWidths(table, widths.map((width, i) => (i === col ? width + step : i === col + 1 ? width - step : width)));
}
/** Makes columns as wide as their longest text. The others share the rest. `fit` comes from the engine. */
export function fitColumns(table: Table, cols: number[], fit: number[]): Table {
  const widths = widthsOf(table);
  const others = widths.filter((_, i) => !cols.includes(i));
  const wanted = sum(cols.map((i) => fit[i]));
  const room = table.w - sum(others.map(() => leastWidth(table)));
  // Alone, or too wide for the table: the columns get what there is.
  if (!others.length) return setWidths(table, wanted > table.w ? share(fit, table.w) : fit);
  const scale = Math.min(1, room / wanted);
  const rest = share(others, table.w - wanted * scale, fit.filter((_, i) => !cols.includes(i)));
  return setWidths(table, widths.map((_, i) => (cols.includes(i) ? fit[i] * scale : rest.shift()!)));
}
export function sameWidths(table: Table, left = 0, right = table.columns.length - 1): Table {
  const widths = widthsOf(table);
  const each = sum(widths.slice(left, right + 1)) / (right - left + 1);
  return setWidths(table, widths.map((width, i) => (i >= left && i <= right ? each : width)));
}
/** Widths for new columns out of what their texts need. Numbers get all of it, long texts share the rest. */
export function widthsFor(fit: number[], most: number): number[] {
  const all = sum(fit);
  if (all <= most) {
    // A small table stays small, with some air. One that nearly fills the space fills it.
    const total = all * 1.35 > most * 0.6 ? most : Math.max(all * 1.35, Math.min(most, fit.length * 72));
    return fit.map((one) => one + (total - all) / fit.length);
  }
  let open = fit.map((_, i) => i);
  const widths = [...fit];
  let left = most;
  // Columns that need less than an equal part are done first.
  for (let small = open; small.length && open.length; ) {
    const part = left / open.length;
    small = open.filter((i) => fit[i] <= part);
    for (const i of small) left -= fit[i];
    open = open.filter((i) => !small.includes(i));
  }
  const need = sum(open.map((i) => Math.sqrt(fit[i])));
  for (const i of open) widths[i] = (left * Math.sqrt(fit[i])) / need;
  return widths;
}

/* Rows */

const same = (a: Look, b: Look | undefined): Look => (b ? (Object.fromEntries(Object.entries(a).filter(([key, value]) => b[key as keyof Look] === value)) as Look) : a);
/** An empty cell between two others has the look that both of them have. */
const between = (a: Slot | undefined, b: Slot | undefined): Cell => tidy(a ? same(lookOf(a.cell), b && lookOf(b.cell)) : lookOf(b?.cell));

export function insertRows(table: Table, at: number, count = 1): Table {
  const cells = (row: Cell[] | undefined) => row && spread(row, table.columns.length).flatMap(apart);
  const [above, below] = [cells(table.rows[at - 1]), cells(table.rows[at])];
  const blank = table.columns.map((_, col) => between(above?.[col], below?.[col]));
  const last = table.rows.length;
  const next = followAll(
    { ...table, rows: table.rows.toSpliced(at, 0, ...Array.from({ length: count }, () => [...blank])) },
    (row) => (row >= at ? row + count : row), undefined,
    // New rows at the end belong to a range that went up to the end.
    (bottom) => (at === last && bottom === last - 1 ? bottom + count : bottom),
  );
  return fillDown(next, at, count);
}
/** New rows get the formulas of a column in which their neighbours have the same one. */
function fillDown(table: Table, at: number, count: number): Table {
  const below = at + count;
  let next = table;
  table.columns.forEach((_, col) => {
    const own = at > 0 ? formulaAt(table, { row: at - 1, col }) : undefined;
    const after = below < table.rows.length ? formulaAt(table, { row: below, col }) : undefined;
    const isSame = at === 0 ? after !== undefined : own !== undefined && (below >= table.rows.length || after === forRow(own, at - 1, below));
    const [formula, from] = at === 0 ? [after, below] : [own, at - 1];
    if (!isSame || !usesRow(formula!, from)) return;
    for (let row = at; row < below; row++) next = putFormula(next, { row, col }, forRow(formula!, from, row));
  });
  return next;
}
/** Takes rows out, also lines of the footer and the header. */
export function removeRows(table: Table, from: number, to: number): Table {
  const keep = (row: number) => row < from || row > to;
  const count = table.rows.length;
  const footer = table.footer?.filter((_, i) => keep(i + count));
  const gone = to - Math.max(0, from) + 1;
  return followAll({
    ...table, rows: table.rows.filter((_, i) => keep(i)), footer: footer?.length ? footer : undefined,
    ...(keep(HEAD) ? {} : { header: false, columns: table.columns.map((column) => ({ ...column, label: "" })) }),
  }, (row) => (!keep(row) ? null : row > to ? row - gone : row));
}
/** Puts rows in front of the row that is `at` now. */
export function moveRows(table: Table, from: number, to: number, at: number): Table {
  const count = table.rows.length;
  const move = <T,>(list: T[], first: number, last: number, place: number) => {
    const moved = list.slice(first, last + 1);
    return [...list.slice(0, place).filter((one) => !moved.includes(one)), ...moved, ...list.slice(place).filter((one) => !moved.includes(one))];
  };
  const way = inOrder(orderOf(lastRow(table) + 1, from, to, at));
  if (from >= count) return followAll({ ...table, footer: move(table.footer!, from - count, to - count, at - count) }, way);
  return followAll({ ...table, rows: move(table.rows, from, to, at) }, way);
}
/** The old places in their new order, after some of them went in front of `at`. */
function orderOf(count: number, from: number, to: number, at: number): number[] {
  const all = Array.from({ length: count }, (_, i) => i);
  const isMoved = (i: number) => i >= from && i <= to;
  return [...all.filter((i) => i < at && !isMoved(i)), ...all.filter(isMoved), ...all.filter((i) => i >= at && !isMoved(i))];
}
/** Where an old place is now. */
const inOrder = (order: number[]) => (old: number) => { const place = order.indexOf(old); return place < 0 ? old : place; };
export function copyRows(table: Table, from: number, to: number): Table {
  const count = to - from + 1;
  const shift = (row: number) => (row > to ? row + count : row);
  // A copy looks at the copied rows, where the original looks at its own.
  const twin = (row: number) => (row >= from ? row + count : row);
  const copy = table.rows.slice(from, to + 1).map((row) => row.map((cell) => (typeof cell === "object" ? { ...cell } : cell)));
  const moved = followAll(table, shift);
  const twins = copy.map((row) => row.map((cell) => (formulaOf(cell) === undefined ? cell : { ...(cell as object), formula: follow(formulaOf(cell)!, twin) })));
  return { ...moved, rows: moved.rows.toSpliced(to + 1, 0, ...twins) };
}

/* Columns */

/** Gives the amount of each footer line a column, so it stays with its numbers when columns move. */
export function pin(table: Table): Table {
  const count = table.columns.length;
  if (count < 2 || !table.footer?.some((line) => !line.cells)) return table;
  return {
    ...table, footer_align: undefined,
    footer: table.footer.map((line) => {
      if (line.cells) return line;
      const { label = "", text = "", ...rest } = line;
      const align = table.footer_align === "right" ? "right" : table.columns[0].align && table.columns[0].align !== "left" ? "left" : undefined;
      return { ...rest, cells: [tidy({ text: label, span: count - 1, align }), tidy({ text, align: table.columns[count - 1].align === "right" ? undefined : "right" })] };
    }),
  };
}
/** Changes the cells of every row and of every line that has cells. */
const inRows = (table: Table, change: (slots: Slot[]) => Slot[]): Pick<Table, "rows" | "footer"> => {
  const next = (cells: Cell[]) => pack(change(spread(cells, table.columns.length)));
  return { rows: table.rows.map(next), footer: table.footer?.map((line) => (line.cells ? { ...line, cells: next(line.cells) } : line)) };
};
/** New columns in place. The table keeps its width, or it gets wider up to `most`. */
function putColumns(table: Table, columns: Column[], widths: number[], least?: number[], most = table.w): Table {
  const next = { ...table, columns };
  const total = Math.max(table.w, Math.min(most, sum(widths)));
  return total > table.w || table.columns.some(({ width }) => width) ? setWidths(next, share(widths, total, least)) : next;
}
/** The name of a total belongs to its line and not to a column, so it stays at the left edge when the columns change. */
function keepNames(before: Table, after: Table): Table {
  const isName = (text: string) => !isEmpty(text) && !readNumbers([text]);
  return {
    ...after,
    footer: after.footer?.map((line, i) => {
      const [name] = before.footer![i].cells ?? [];
      if (!line.cells || !isName(textOf(name)) || textOf(line.cells[0])) return line;
      const slots = spread(line.cells, after.columns.length);
      const old = slots.findIndex(({ cell }) => textOf(cell) === textOf(name));
      const own: Look = lookOf(name);
      const first = { ...slots[0], cell: withLook(textOf(name), { ...own, align: own.align ?? ((after.columns[0].align ?? "left") === "left" ? undefined : "left") }) };
      return { ...line, cells: pack(slots.map((slot, k) => (k === 0 ? first : k === old ? { ...slot, cell: "" } : slot))) };
    }),
  };
}
const crosses = ({ col, span }: Slot, ...lines: number[]) => lines.some((line) => line > col && line < col + span);

/** `fit` is what each column needs now. With it, numbers keep their width. `most` is the width that the table has room for. */
export function insertColumns(table: Table, at: number, count = 1, fit?: number[], most?: number): Table {
  const pinned = pin(table);
  const [left, right] = [pinned.columns[at - 1], pinned.columns[at]];
  const { label, width, ...look } = (left && right ? same(left as Look, right as Look) : left ?? right) as Column;
  const fresh = Array.from({ length: count }, (): Column => ({ label: "", ...look }));
  const widths = widthsOf(pinned);
  const own = pinned.w / (widths.length + (most! > pinned.w ? 0 : count));
  const cells = inRows(pinned, (slots) => {
    const after = slots.findIndex((slot) => slot.col >= at);
    const place = after < 0 ? slots.length : after;
    const over = slots.find((slot) => crosses(slot, at));
    if (over) return slots.map((slot) => (slot === over ? { ...slot, span: slot.span + count } : slot));
    const blank = { cell: between(slots[place - 1], slots[place]), col: at, span: 1 };
    return slots.toSpliced(place, 0, ...fresh.map(() => blank));
  });
  return keepNames(pinned, putColumns(followAll({ ...pinned, ...cells }, (row) => row, (col) => (col >= at ? col + count : col)), pinned.columns.toSpliced(at, 0, ...fresh), widths.toSpliced(at, 0, ...fresh.map(() => own)), fit?.toSpliced(at, 0, ...fresh.map(() => own)), most));
}
export function removeColumns(table: Table, from: number, to: number): Table {
  const pinned = pin(table);
  const keep = <T,>(list: T[]) => list.filter((_, i) => i < from || i > to);
  const cells = inRows(pinned, (slots) => slots.flatMap((slot) => {
    const gone = Math.max(0, Math.min(slot.col + slot.span - 1, to) - Math.max(slot.col, from) + 1);
    return gone < slot.span ? [{ ...slot, span: slot.span - gone }] : [];
  }));
  const left = followAll({ ...pinned, ...cells }, (row) => row, (col) => (col >= from && col <= to ? null : col > to ? col - (to - from + 1) : col));
  return keepNames(pinned, putColumns(left, keep(pinned.columns), keep(widthsOf(pinned))));
}
/** Puts columns in front of the column that is `at` now. */
export function moveColumns(table: Table, from: number, to: number, at: number): Table {
  const pinned = pin(table);
  const order = orderOf(pinned.columns.length, from, to, at);
  const cells = inRows(pinned, (slots) => slots.flatMap((slot) => (crosses(slot, from, to + 1, at) ? apart(slot) : [slot])).sort((a, b) => order.indexOf(a.col) - order.indexOf(b.col)));
  return keepNames(pinned, followAll({ ...pinned, ...cells, columns: order.map((i) => pinned.columns[i]) }, (row) => row, inOrder(order)));
}
export function copyColumns(table: Table, from: number, to: number, fit?: number[], most?: number): Table {
  const pinned = pin(table);
  const twice = <T,>(list: T[]) => list.toSpliced(to + 1, 0, ...list.slice(from, to + 1));
  const cells = inRows(pinned, (slots) => {
    const free = slots.flatMap((slot) => (crosses(slot, from, to + 1) ? apart(slot) : [slot]));
    return [...free.filter(({ col }) => col <= to), ...free.filter(({ col }) => col >= from && col <= to), ...free.filter(({ col }) => col > to)];
  });
  return putColumns(followAll({ ...pinned, ...cells }, (row) => row, (col) => (col > to ? col + to - from + 1 : col)), twice(pinned.columns), twice(widthsOf(pinned)), fit && twice(fit), most);
}

/** The first row becomes the header, or the header becomes the first row. No word gets lost. */
export function setHead(table: Table, on: boolean): Table {
  if (on === hasHead(table)) return table;
  const labels = table.columns.map(({ label = "" }) => label);
  if (!on) return followAll({ ...table, header: false, rows: labels.some(Boolean) ? [labels, ...table.rows] : table.rows, columns: table.columns.map((column) => ({ ...column, label: "" })) }, (row) => (labels.some(Boolean) ? row + 1 : row));
  if (labels.some(Boolean) || !table.rows.length) return { ...table, header: undefined };
  const first = spread(table.rows[0], table.columns.length).flatMap(apart);
  return followAll({ ...table, header: undefined, rows: table.rows.slice(1), columns: table.columns.map((column, i) => ({ ...column, label: textOf(first[i].cell) })) }, (row) => (row ? row - 1 : null));
}

/* Sorting */

const MONTHS = ["january", "february", "march", "april", "may", "june", "july", "august", "september", "october", "november", "december"];
const DAYS = ["monday", "tuesday", "wednesday", "thursday", "friday", "saturday", "sunday"];
const nameIn = (list: string[], word: string) => (word.length < 3 ? -1 : list.findIndex((name) => name.startsWith(word.toLowerCase())));
/** Days and months in the order of the calendar. `null` when one of the texts is something else. */
function calendar(texts: string[]): (number | null)[] | null {
  const parts = texts.map((text) => (isEmpty(text) ? null : text.split(/[\s,./-]+/).filter(Boolean)));
  const isUs = parts.some((part) => part?.length === 3 && Number(part[1]) > 12);
  const read = (part: string[] | null): number | null | undefined => {
    if (!part) return null;
    if (part.length === 1 && nameIn(DAYS, part[0]) >= 0) return nameIn(DAYS, part[0]);
    const own = nameIn(DAYS, part[0]) >= 0 ? part.slice(1) : part;
    const named = own.findIndex((word) => nameIn(MONTHS, word) >= 0);
    const numbers = own.filter((_, i) => i !== named).map(Number);
    if (numbers.some(Number.isNaN) || own.length > 3 || (named < 0 && own.length < 3)) return undefined;
    const [year, month, day] = named >= 0
      ? [numbers.find((n) => n > 31) ?? 0, nameIn(MONTHS, own[named]) + 1, numbers.find((n) => n <= 31) ?? 0]
      : numbers[0] > 31 ? numbers : isUs ? [numbers[2], numbers[0], numbers[1]] : [numbers[2], numbers[1], numbers[0]];
    return month > 12 || day > 31 ? undefined : (year * 100 + month) * 100 + day;
  };
  const values = parts.map(read);
  return values.includes(undefined) || !values.some((value) => value !== null) ? null : (values as (number | null)[]);
}
/** Sorts by numbers, by dates or by words, whatever the column holds. Empty cells stay at the end. */
export function sortRows(table: Table, col: number, way: 1 | -1 = 1): Table {
  const texts = columnTexts(table, col).map((text) => text.trim());
  const numbers = readNumbers(texts);
  const keys: (bigint | number | string | null)[] = numbers && !numbers.odd.length ? numbers.values : calendar(texts) ?? texts.map((text) => (isEmpty(text) ? null : text));
  const words = new Intl.Collator(undefined, { numeric: true, sensitivity: "base" });
  const compare = (a: number, b: number) => {
    const [x, y] = [keys[a], keys[b]];
    if (x === null || y === null) return x === y ? a - b : x === null ? 1 : -1;
    return (typeof x === "string" ? words.compare(x, y as string) : x < (y as typeof x) ? -1 : x > (y as typeof x) ? 1 : 0) * way || a - b;
  };
  const order = table.rows.map((_, i) => i).sort(compare);
  return followAll({ ...table, rows: order.map((i) => table.rows[i]) }, inOrder(order));
}

/* Cells from and for other programs */

/** Cells with tabs between them, as spreadsheets copy them. A cell with a line break stands in quotes. */
export function readCells(text: string, sign = "\t"): string[][] {
  const source = text.replace(/\r\n?/g, "\n").replace(/\n$/, "");
  const cell = new RegExp(`"((?:[^"]|"")*)"(?=${sign}|\n|$)|([^${sign}\n]*)`, "y");
  const rows: string[][] = [[]];
  for (let at = 0; ; at++) {
    cell.lastIndex = at;
    const [all, quoted, plain] = cell.exec(source)!;
    rows.at(-1)!.push(quoted === undefined ? plain : quoted.replaceAll('""', '"'));
    at += all.length;
    if (at >= source.length) return rows;
    if (source[at] === "\n") rows.push([]);
  }
}
/** A CSV file. Its cells have a comma, a semicolon or a tab between them, whichever stands in every line equally often. */
export function readCsv(text: string): string[][] {
  const source = text.replace(/^\ufeff/, "").trim();
  const lines = source.split(/\r?\n/, 20);
  const signs = [",", ";", "\t"].map((sign) => { const counts = lines.map((line) => line.split(sign).length - 1); return { sign, least: Math.min(...counts), even: counts.every((count) => count === counts[0]) }; });
  return readCells(source, signs.sort((a, b) => Number(b.even && b.least > 0) - Number(a.even && a.least > 0) || b.least - a.least)[0].sign);
}
export const writeCells = (rows: string[][]) => rows.map((row) => row.map((text) => (/[\t\n]|^"/.test(text) ? `"${text.replaceAll('"', '""')}"` : text)).join("\t")).join("\n");

/** The texts of an area. A covered cell is empty. */
export function textsIn(table: Table, area: Area): string[][] {
  const rows: string[][] = [];
  for (let row = Math.max(area.top, firstRow(table)); row <= Math.min(area.bottom, lastRow(table)); row++) {
    const slots = slotsOf(table, row);
    rows.push(Array.from({ length: area.right - area.left + 1 }, (_, i) => textOf(slots.find(({ col }) => col === area.left + i)?.cell)));
  }
  return rows;
}
const letters = (text: string) => text.replace(/[&<>"]/g, (sign) => `&#${sign.charCodeAt(0)};`).replaceAll("\n", "<br>");
/** The same as a web page writes a table, so its looks arrive in other programs. */
export function toTableHtml(table: Table, area: Area): string {
  let html = "";
  for (let row = Math.max(area.top, firstRow(table)); row <= Math.min(area.bottom, lastRow(table)); row++) {
    const cells = slotsOf(table, row).filter((slot) => inside(area, row, slot)).map(({ cell, col, span }) => {
      const { bold, italic, color, fill, align } = lookAt(table, { row, col });
      const style = [bold && "font-weight:bold", italic && "font-style:italic", `color:${color}`, fill !== "none" && `background-color:${fill}`, `text-align:${align}`].filter(Boolean).join(";");
      return `<td${span > 1 ? ` colspan="${span}"` : ""} style="${letters(style)}">${letters(textOf(cell))}</td>`;
    });
    html += `<tr>${cells.join("")}</tr>`;
  }
  return `<table>${html}</table>`;
}

/** Writes cells from one place on, and makes room for them: new rows in front of the footer, new columns at the end. */
export function fillCells(table: Table, { row, col }: At, cells: Cell[][], fit?: number[], most?: number): Table {
  const wide = Math.max(...cells.map((one) => one.length));
  const more = col + wide - table.columns.length;
  let next = more > 0 ? insertColumns(table, table.columns.length, more, fit, most) : table;
  const below = row + cells.length - 1;
  if (row < next.rows.length && below >= next.rows.length) next = insertRows(next, next.rows.length, below + 1 - next.rows.length);
  if (below > lastRow(next)) next = { ...pin(next), footer: [...(pin(next).footer ?? []), ...Array.from({ length: below - lastRow(next) }, (): Line => ({ cells: [] }))] };
  cells.forEach((list, i) => {
    const single = list.length === 1;
    next = putRow(next, row + i, (slots) => slots.flatMap((slot) => (single || !crosses(slot, ...list.map((_, k) => col + k), col + list.length) ? [slot] : apart(slot))).map((slot) => {
      const own = list[slot.col - col];
      if (own === undefined) return slot;
      return { ...slot, cell: typeof own === "string" ? withText(slot.cell, own) : tidy({ ...own, span: undefined }), span: (typeof own === "object" && own.span) || slot.span };
    }));
  });
  return next;
}

/* A new table */

const filled = (row: Cell[]) => row.filter((cell) => !isEmpty(textOf(cell))).length;
/** Is the first row a header? It has a word for each column, and no numbers like the ones below it. */
function headIn(rows: Cell[][], count: number): boolean {
  if (rows.length < 2 || filled(rows[0]) < Math.max(1, count - 1)) return false;
  const [first, ...rest] = rows;
  if (first.every((cell) => typeof cell === "object" && cell.bold) && !rest[0].every((cell) => typeof cell === "object" && cell.bold)) return true;
  const isNumber = (text: string) => Boolean(readNumbers([text])) && !/^(?:19|20)\d\d$/.test(text.trim());
  if (first.some((cell) => isNumber(textOf(cell)))) return false;
  const columns = first.map((_, col) => rest.map((row) => textOf(row[col])).filter((text) => !isEmpty(text)));
  if (columns.some((texts) => texts.length && texts.filter(isNumber).length > texts.length / 2)) return true;
  // Only words. Names of columns are short, and each of them stands there once.
  const words = first.map((cell) => textOf(cell).trim());
  return rows.length > 2 && new Set(words).size === words.length && words.every((word) => word.length <= 24) && !words.some((word, col) => columns[col].includes(word));
}

/** What all cells of a column share belongs to the column, so new rows have it too. */
function lift(table: Table): Table {
  const keys = ["bold", "color", "fill", "align"] as const;
  const rows = table.rows.map((row) => spread(row, table.columns.length));
  const columns = table.columns.map((column, col) => {
    const looks = rows.flatMap((slots) => slots.filter((slot) => slot.col === col && slot.span === 1)).map(({ cell }) => ({ look: lookOf(cell) as Look, blank: isEmpty(textOf(cell)) }));
    const next = { ...column };
    for (const key of keys) {
      // An empty cell shows no words, but its fill.
      const [first, ...rest] = looks.filter(({ blank }) => key === "fill" || !blank).map(({ look }) => look[key]);
      if (rest.length && first !== undefined && rest.every((one) => one === first)) Object.assign(next, { [key]: first });
    }
    return next;
  });
  const bare = ({ cell, col, span }: Slot): Slot => ({ col, span, cell: span > 1 || typeof cell !== "object" ? cell : tidy(Object.fromEntries(Object.entries(cell).filter(([key, value]) => !(keys as readonly string[]).includes(key) || columns[col][key as "color"] !== value))) });
  return { ...table, columns, rows: rows.map((slots) => pack(slots.map(bare))) };
}

/** Makes a table out of cells: names on top, numbers at the right, empty rows and columns at the edge gone. Without place and widths. */
export function makeTable(cells: Cell[][], head?: boolean): Table {
  const rows = [...cells];
  while (rows.length > 1 && !filled(rows.at(-1)!)) rows.pop();
  while (rows.length > 1 && !filled(rows[0])) rows.shift();
  const wide = Math.max(1, ...rows.map((row) => spread(row, row.reduce((sum, cell) => sum + ((typeof cell === "object" && cell.span) || 1), 0)).reduce((most, { cell, col, span }) => (isEmpty(textOf(cell)) ? most : col + span), 0)));
  const full = rows.map((row) => pack(spread(row, wide)));
  const hasNames = head ?? headIn(full, wide);
  const body = hasNames ? full.slice(1) : full;
  const names = hasNames ? spread(full[0], wide).flatMap(apart) : [];
  const looks = names.map(({ cell }) => lookOf(cell) as Look);
  const shared = (key: "fill" | "color") => (looks.length && looks.every((look) => look[key] === looks[0][key]) ? looks[0][key] : undefined);
  const table = lift({
    type: "table", w: 0, columns: Array.from({ length: wide }, (_, i) => ({ label: textOf(names[i]?.cell).trim() })), rows: body,
    ...(hasNames ? { ...(shared("fill") ? { header_fill: shared("fill") } : {}), ...(shared("color") ? { header_color: shared("color") } : {}) } : { header: false }),
  });
  return { ...table, columns: table.columns.map((column, col) => (isNumeric(table, col) ? { ...column, align: "right" } : column)) };
}
/** Does a column hold numbers, but for a word here and there? */
export function isNumeric(table: Table, col: number): boolean {
  const texts = columnTexts(table, col);
  const numbers = readNumbers(texts);
  return Boolean(numbers) && numbers!.odd.length <= texts.filter((text) => !isEmpty(text)).length * 0.2;
}
