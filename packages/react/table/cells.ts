/** The chosen cells of a table on the page: choosing, walking, typing, and what changes them. */

import { flushSync } from "react-dom";
import type { TableParts } from "@bloodmark/core";
import { findElement, type Command, type Element } from "@bloodmark/editor";
import { clear, copyRows, fillCells, firstRow, insertColumns, insertRows, lastRow, lineAt, moveColumns, moveRows, patchOf, pin, removeColumns, removeRows, slotAt, slotsOf, tableOf, textOf, textsIn, type Area, type At, type Cell, type Table } from "@bloodmark/editor/table";
import { isFormula, setFormula, tryFormula } from "@bloodmark/editor/formulas";
import { likeOthers, settled } from "@bloodmark/editor/totals";
import type { Frame } from "../draw.ts";
import { around, between, corners, inverse, map, type Point, type Rect } from "../geometry.ts";
import { keptOf } from "../insert/make.ts";
import type { Session } from "../session.ts";

export type Cells = {
  /** The table. */
  id: string;
  /** The cell that people chose first, and the one at the other end of the area. */
  at: At;
  to: At;
  /** The column where people began to type a row. Enter goes back to it. */
  home: number;
  typing: Typing | null;
  /** Rows or columns that people carry to another place: the box where they stood, and how far they are from it. At the end they go to their new place by themselves. */
  lift?: { box: Rect; axis: Axis; by: number; ends?: boolean };
};
/** Columns stand side by side along x, and rows below each other along y. */
export type Axis = "x" | "y";
/** How the field in the cell `at` opened. */
export type Typing = {
  /** The word at this point of the window is selected first. Without it, all words are. */
  point?: Point;
  /** A letter opened it. Then the arrow keys go to other cells, as in a spreadsheet. */
  fresh?: boolean;
  /** What the field starts with, in place of the words of the cell. */
  start?: string;
  /** The formula that stands in the field right now. */
  formula?: string;
};

/* Where the cells are */

/** A table with cells that people can change. Those of a block come from its form. */
export const openTable = (el: Element | undefined): Table | null => (keptOf(el) ? null : tableOf(el));
/** The one table that is selected. */
export const tableIn = (session: Session, doc = session.now.doc): Table | null =>
  session.now.selection.length === 1 ? openTable(findElement(doc, session.now.selection[0])?.el) : null;

/** All cells between two others. A cell that covers several columns belongs to it as a whole. */
export function areaOf(table: Table, a: At, b: At): Area {
  const area = { top: Math.min(a.row, b.row), bottom: Math.max(a.row, b.row), left: Math.min(a.col, b.col), right: Math.max(a.col, b.col) };
  for (let before = ""; before !== JSON.stringify(area); ) {
    before = JSON.stringify(area);
    for (let row = area.top; row <= area.bottom; row++) {
      const line = lineAt(table, row);
      // A label with an amount stands in no column.
      if (area.top !== area.bottom && line && !line.cells) continue;
      for (const { col, span } of slotsOf(table, row)) {
        if (col > area.right || col + span <= area.left) continue;
        area.left = Math.min(area.left, col);
        area.right = Math.max(area.right, col + span - 1);
      }
    }
  }
  return area;
}

/** The nearest place in the table. The column can lie in the middle of a wide cell, so that up and down come out in the same one again. */
function inTable(table: Table, { row, col }: At): At {
  const line = between(row, firstRow(table), lastRow(table));
  return { row: line, col: between(col, 0, Math.max(table.columns.length - 1, slotsOf(table, line).at(-1)!.col)) };
}
/** The chosen cells in the table as it is now. Undo can take rows away under them. */
export function cellsIn(session: Session, doc = session.now.doc) {
  const { part } = session.now;
  const table = part && tableIn(session, doc);
  if (!table || lastRow(table) < firstRow(table)) return null;
  const [at, to] = [part!.at, part!.to].map((one) => ({ row: inTable(table, one).row, col: slotAt(table, inTable(table, one))!.col }));
  return { part: part!, table, at, to, area: areaOf(table, at, to) };
}

/** The box of cells, in the own points of the table. */
export function boxOf(table: Table, { x, y, amount }: TableParts, { top, left, bottom, right }: Area): Rect {
  const first = firstRow(table);
  const edge = top === bottom ? amount[top - table.rows.length] ?? null : null;
  const isWhole = left === 0 && right >= Math.max(1, table.columns.length - 1);
  const [from, to] = edge === null || isWhole ? [x[left], x[Math.min(right + 1, x.length - 1)]] : left === 0 ? [x[0], edge] : [edge, x.at(-1)!];
  return { x: from, y: y[top - first], w: to - from, h: y[bottom - first + 1] - y[top - first] };
}

const lineBefore = (lines: number[], at: number) => between(lines.findLastIndex((line) => line <= at), 0, lines.length - 2);
/** The cell at a point of the page. Outside of the table it is the nearest one. */
export function cellAt(session: Session, { el, m }: Frame, point: Point): At | null {
  const table = openTable(el);
  const parts = table && session.partsOf(el);
  if (!parts) return null;
  const { x, y } = map(inverse(m), point);
  const row = firstRow(table) + lineBefore(parts.y, y);
  const amount = parts.amount[row - table.rows.length] ?? null;
  const col = amount === null ? lineBefore(parts.x, x) : x < amount ? 0 : Math.max(1, table.columns.length - 1);
  return { row, col: slotAt(table, { row, col })!.col };
}

/* Choosing */

export function choose(session: Session, at: At, to = at) {
  session.endTyping();
  session.editor.endStep();
  const id = tableIn(session)?.id;
  if (id) session.store.set({ part: { id, at, to, home: at.col, typing: null } });
}
/** Takes the cells up to this one too. */
export function extend(session: Session, to: At) {
  const { part } = session.now;
  if (part && (part.to.row !== to.row || part.to.col !== to.col)) session.store.set({ part: { ...part, to } });
}
export function chooseAll(session: Session) {
  const table = tableIn(session);
  if (table) choose(session, { row: firstRow(table), col: 0 }, { row: lastRow(table), col: table.columns.length - 1 });
}

type Step = Session["editor"]["past"][number];
/** The chosen cells before a change and after it. Undo makes a new step, but what takes it back stays the same. */
const places = new WeakMap<object, (Cells | null)[]>();
/** Remembers for undo and redo which cells the last step changed. Without cells it was the whole table. */
export function mark(session: Session, before: Cells | null, after = before) {
  if (before || after) places.set(session.editor.past.at(-1)!.inverse, [before, after]);
}
/** Undo and redo go back to the cells that they change. */
export function returnTo(session: Session, { inverse }: Step, isUndo: boolean) {
  const found = places.get(inverse);
  const { part } = session.now;
  if (!found || !part || !found.some((place) => place?.id === part.id)) return;
  const place = found[isUndo ? 0 : 1];
  if (place) go(session, place.at, place.to, place.home);
  else session.store.set({ part: null });
}

/** Goes to a cell with a key, and brings it into view. */
function go(session: Session, at: At, to = at, home = to.col) {
  const { id } = session.now.part!;
  session.store.set({ part: { id, at, to, home, typing: null } });
  const now = cellsIn(session)!;
  const frame = session.frameOf(id);
  const parts = frame && session.partsOf(frame.el);
  if (parts) session.desk.reveal(session.pageOf(id), around(corners(boxOf(now.table, parts, areaOf(now.table, now.to, now.to)), frame.m)));
}
/** The arrow keys. `far` goes to the last cell in that direction, and `grow` takes the cells between with it. */
export function walk(session: Session, [dx, dy]: [number, number], { far = false, grow = false } = {}) {
  const now = cellsIn(session);
  if (!now) return;
  const { part, table } = now;
  const { row } = grow ? now.to : now.at;
  const goal = inTable(table, grow ? part.to : part.at);
  const { col, span } = slotAt(table, goal)!;
  const last = table.rows.length - 1;
  // First to the end of the rows, and only then to the totals or the header.
  const down = dy > 0 ? (row < last ? last : lastRow(table)) : dy < 0 ? (row > 0 ? 0 : firstRow(table)) : row;
  const across = dx > 0 ? (far ? table.columns.length : col + span) : dx < 0 ? (far ? 0 : col - 1) : goal.col;
  const next = inTable(table, { row: far ? down : row + dy, col: across });
  if (grow) go(session, part.at, next, part.home);
  else go(session, next);
}

/** The next cell, or the one before. After the last row comes a new one, in front of the totals. */
export function next(session: Session, way: 1 | -1) {
  const now = cellsIn(session);
  if (!now) return;
  const { table, at: { row, col }, part } = now;
  const slots = slotsOf(table, row);
  const beside = slots[slots.findIndex((slot) => slot.col === col) + way];
  const isBlank = slots.every((slot) => !textOf(slot.cell));
  if (beside) go(session, { row, col: beside.col }, undefined, part.home);
  else if (way < 0) { if (row > firstRow(table)) go(session, { row: row - 1, col: slotsOf(table, row - 1).at(-1)!.col }); }
  else if (row === table.rows.length - 1 && !isBlank) addRow(session, 0);
  else if (row < lastRow(table)) go(session, { row: row + 1, col: 0 });
}
/** After Enter: the cell below, in the column where the row began. Somebody who typed a whole last row gets a new one. */
export function below(session: Session) {
  const now = cellsIn(session);
  if (!now) return;
  const { table, at: { row, col }, part: { home } } = now;
  // A typing hand must not run into the totals.
  if (row === table.rows.length - 1) return home < col ? addRow(session, home) : undefined;
  if (row < lastRow(table)) go(session, { row: row + 1, col: home });
}
/** Rows that came by themselves at the end, after the last cell. */
const spare = new WeakSet<object>();
function addRow(session: Session, col: number) {
  const { rows } = tableIn(session)!;
  if (!edit(session, (table) => insertRows(table, rows.length))) return;
  spare.add(session.editor.past.at(-1)!.inverse);
  go(session, { row: rows.length, col });
}
/** Whoever leaves the table without a word in such a row did not want it. */
export function leaveCells(session: Session) {
  if (!session.now.part) return;
  session.endTyping();
  const step = session.editor.past.at(-1);
  if (step && spare.has(step.inverse)) session.undo();
  session.store.set({ part: null });
}

/* Changing */

/** The commands that put another table in the place of a saved one. Totals and amounts follow the numbers. */
export function commandsTo(before: Table, after: Table): Command[] {
  const patch = patchOf(before as Element, settled(before, after) as Element);
  const isSame = Object.entries(patch).every(([key, value]) => JSON.stringify(value) === JSON.stringify(before[key] ?? null));
  return isSame ? [] : [{ op: "patch", id: before.id!, patch }];
}
/** Puts another table in the place of the saved one, as one step. */
export function change(session: Session, after: Table, done = true): boolean {
  const before = tableOf(findElement(session.editor.doc, after.id!)?.el);
  if (!before) return false;
  const commands = commandsTo(before, after);
  const { part } = session.now;
  session.editor.endStep();
  if (!done) session.preview(commands);
  else if (!session.run(commands)) return false;
  else mark(session, part);
  return done;
}
/** What columns need and how wide the table can get, for new columns. It grows until it stands as far from the right edge as from the left one. */
export function roomOf(session: Session, id: string): [fit: number[] | undefined, most: number | undefined] {
  const frame = session.frameOf(id);
  if (!frame) return [undefined, undefined];
  const { el, m, group, x, w } = frame;
  const isUpright = !group && Math.abs(m[1]) < 1e-6;
  return [session.partsOf(el)?.fit, isUpright ? session.sizeOf(session.now.doc.pages[session.pageOf(id)]).w - Math.max(24, x) - x : w];
}
const allOf = (table: Table): Area => ({ top: firstRow(table), left: 0, bottom: lastRow(table), right: table.columns.length - 1 });
/** Changes the chosen cells, or all of them when only the table is selected. A locked table stays as it is. Returns true when something is new. */
export function edit(session: Session, to: (table: Table, area: Area) => Table, done = true): boolean {
  session.endTyping();
  const table = tableIn(session, session.editor.doc);
  return Boolean(table) && !session.refuses() && change(session, to(table!, cellsIn(session, session.editor.doc)?.area ?? allOf(table!)), done);
}
/** A new empty row or column in front of another one, or at the end. People go on in it: in its first cell, or in the row or column where they were. */
export function add(session: Session, axis: Axis, at: number, beside?: number) {
  const { part } = session.now;
  const table = tableIn(session);
  if (!table || !edit(session, (now) => (axis === "y" ? insertRows(now, at) : insertColumns(now, at, 1, ...roomOf(session, now.id!))))) return;
  const cell = axis === "y" ? { row: at, col: beside ?? 0 } : { row: beside ?? firstRow(table), col: at };
  choose(session, cell);
  go(session, cell);
  mark(session, part, session.now.part);
}
/** The first and the last place that rows or columns can go to. The header stays on top, and the totals stay below the rows. */
export function reachOf(table: Table, axis: Axis, from: number, to: number): [low: number, high: number] {
  const count = table.rows.length;
  return axis === "x" ? [0, table.columns.length - 1] : from < 0 || (from < count && to >= count) ? [from, to] : from >= count ? [count, lastRow(table)] : [0, count - 1];
}
/** Moves the rows or columns of the chosen cells by one place. */
export function shift(session: Session, axis: Axis, way: 1 | -1) {
  const now = cellsIn(session);
  if (!now) return;
  const { table, area, part } = now;
  const [from, to, key] = axis === "x" ? ([area.left, area.right, "col"] as const) : ([area.top, area.bottom, "row"] as const);
  const [low, high] = reachOf(table, axis, from, to);
  if (from + way < low || to + way > high || !edit(session, (one) => (axis === "x" ? moveColumns : moveRows)(one, from, to, way < 0 ? from - 1 : to + 2))) return;
  go(session, { ...part.at, [key]: part.at[key] + way }, { ...part.to, [key]: part.to[key] + way });
  mark(session, part, session.now.part);
}
/** Takes the rows or columns of the chosen cells away. The table goes with the last one. */
export function takeOut(session: Session, axis: Axis) {
  const now = cellsIn(session);
  if (!now) return;
  const { table, area: { top, left, bottom, right } } = now;
  if (axis === "x" ? left === 0 && right >= table.columns.length - 1 : top === firstRow(table) && bottom >= table.rows.length - 1) session.remove();
  else edit(session, () => (axis === "x" ? removeColumns(table, left, right) : removeRows(table, top, bottom)));
}

/** Empties the chosen cells. Whole rows and columns that are empty already go away, and with the last one the table. */
export function empty(session: Session) {
  const now = cellsIn(session);
  if (!now) return;
  const { table, area } = now;
  const { top, left, bottom, right } = area;
  const isRows = left === 0 && right >= table.columns.length - 1;
  const isColumns = top === firstRow(table) && bottom >= table.rows.length - 1 && bottom > top;
  if (textsIn(table, area).flat().some(Boolean)) edit(session, () => clear(table, area));
  else if (isRows || isColumns) takeOut(session, isRows ? "y" : "x");
}
/** Copies the chosen rows below themselves, and chooses the copies. */
export function copyBelow(session: Session) {
  const now = cellsIn(session);
  if (!now) return;
  const { area: { top, bottom }, at, to } = now;
  if (!edit(session, (table) => copyRows(table, top, bottom))) return;
  const by = bottom - top + 1;
  go(session, { ...at, row: at.row + by }, { ...to, row: to.row + by });
}

/* Typing */

/** Opens the field in the chosen cell. */
export function typeIn(session: Session, typing: Typing = {}) {
  const now = cellsIn(session);
  if (!now || session.refuses()) return;
  const { part, at } = now;
  // The field has to be there before the letter arrives.
  flushSync(() => session.store.set({ part: { ...part, at, to: at, typing } }));
}
/** A letter on a chosen cell opens the field and lands in it. Returns true when the key belongs to the cell. */
export function typeLetter(session: Session, { key, metaKey, ctrlKey }: KeyboardEvent): boolean {
  if (!session.now.part || metaKey || ctrlKey || (key.length > 1 && !/^(?:Dead|Process|Unidentified)$/.test(key))) return false;
  typeIn(session, { fresh: true });
  return true;
}
/** Shows a cell while someone types in it, and what depends on it. */
export function draft(session: Session, before: Table, at: At, cell: Cell) {
  const after = fillCells(before, at, [[cell]]);
  // Nothing follows a formula before it is finished.
  const isOpen = at.row >= 0 && isFormula(textOf(cell));
  session.draft([{ op: "patch", id: before.id!, patch: patchOf(before as Element, (isOpen ? after : settled(before, after)) as Element) }]);
}
/** Keeps what was typed in a cell. A number gets the look of the numbers around it. */
export function write(session: Session, id: string, at: At, cell: Cell) {
  const table = tableOf(findElement(session.editor.doc, id)?.el);
  if (!table) return;
  const typed = textOf(cell);
  if (at.row >= 0 && isFormula(typed)) {
    // Only the sign is no formula yet, so the cell stays as it was.
    if (!typed.replace("=", "").trim()) return;
    const { wrong } = tryFormula(table, at, typed);
    change(session, setFormula(pin(table), at, typed));
    if (wrong) session.say({ icon: "problem", text: session.t(wrong) });
    return;
  }
  change(session, fillCells(table, at, [[typeof cell === "string" ? likeOthers(table, at, cell) : cell]]));
}
