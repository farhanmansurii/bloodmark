/** What people can do with a table and its cells. */

import type { Json } from "@bloodmark/editor";
import { TOTALS, lineOf, switchTotal, type TotalKind } from "@bloodmark/editor/totals";
import { formulaAt } from "@bloodmark/editor/formulas";
import type { Action } from "../actions.ts";
import type { Session } from "../session.ts";
import { hasHead, isNumeric, merge, sameWidths, setHead, slotsOf, sortRows } from "@bloodmark/editor/table";
import { add, cellsIn, chooseAll, copyBelow, edit, empty, leaveCells, next, shift, tableIn, takeOut, typeIn, walk } from "./cells.ts";
import { fit } from "./pull.ts";

const inCells = ({ now }: Session) => now.part !== null;
/** Rows between the header and the totals. */
const inRows = (session: Session) => { const now = cellsIn(session); return Boolean(now) && now!.area.top >= 0 && now!.area.bottom < now!.table.rows.length; };
/** A table is selected, or cells of it, and it can change. */
const inTable = (session: Session) => Boolean(tableIn(session)) && !session.isLocked();
const areaIn = (session: Session) => cellsIn(session)!.area;
const open = (session: Session) => inCells(session) && inTable(session);
const NEEDS = "Click a cell of a table first";
const way = (by: Json | undefined) => (by as [number, number]).map(Math.sign) as [number, number];

/** While cells are chosen, these commands of `actions.ts` mean the cells and not the table. */
export const IN_CELLS: Record<string, Partial<Action>> = {
  "select-all": { label: "Select all cells", run: chooseAll },
  inside: { label: "Type in the cell", keys: ["enter", "f2"], when: inCells, run: (session) => typeIn(session) },
  out: { label: "Back to the whole table", run: leaveCells },
  next: { label: "Go to the next cell", when: inCells, run: (session) => next(session, 1) },
  previous: { label: "Go to the cell before", when: inCells, run: (session) => next(session, -1) },
  nudge: { label: "Go to the cell beside", run: (session, by) => walk(session, way(by)) },
  "nudge-far": { label: "Take the cell beside too", run: (session, by) => walk(session, way(by), { grow: true }) },
  delete: { label: "Empty the cells", run: empty },
  duplicate: { label: "Copy the rows below", when: inRows, run: copyBelow },
};

/** What a total is called in a menu, and in front of the number. */
const TOTAL: Record<TotalKind, [label: string, name: string, words: string]> = {
  sum: ["Sum", "Total", "add up total calculate plus"], average: ["Average", "Average", "mean calculate"], count: ["Count", "Count", "how many calculate"],
  smallest: ["Smallest", "Smallest", "min minimum least calculate"], largest: ["Largest", "Largest", "max maximum most calculate"],
};
/** The columns that a total is for: the ones with numbers among the chosen ones, or in the whole table. */
function countable(session: Session, kind: TotalKind): number[] {
  const table = tableIn(session);
  if (!table) return [];
  const { left, right } = cellsIn(session)?.area ?? { left: 0, right: table.columns.length - 1 };
  return table.columns.flatMap((_, col) => (col >= left && col <= right && (isNumeric(table, col) || (kind === "count" && inCells(session) && table.rows.length > 0)) ? [col] : []));
}
const isOn = (session: Session, kind: TotalKind) => { const cols = countable(session, kind); return cols.length > 0 && cols.every((col) => lineOf(tableIn(session)!, col, kind) >= 0); };
const totals = TOTALS.map((kind): Action => {
  const [label, name, words] = TOTAL[kind];
  return {
    id: `total-${kind}`, label, group: "table", icon: "sum", words, live: true, needs: "Click a column with numbers first",
    when: (session) => inTable(session) && countable(session, kind).length > 0, on: (session) => isOn(session, kind),
    run(session) {
      const cols = countable(session, kind);
      const on = isOn(session, kind);
      edit(session, (table) => cols.reduce((next, col) => (on || lineOf(next, col, kind) < 0 ? switchTotal(next, col, kind, session.t(name)) : next), table));
    },
  };
});

/** Only `actions.ts` imports this list. */
export const TABLE_ACTIONS: Action[] = [
  { id: "row-above", label: "Add a row above", group: "table", icon: "row-add", keys: "alt+arrowup", keysIn: "pages", words: "insert new line before", menu: true, needs: NEEDS, when: (session) => open(session) && areaIn(session).top >= 0, run: (session) => add(session, "y", Math.min(areaIn(session).top, tableIn(session)!.rows.length), cellsIn(session)!.at.col) },
  { id: "row-below", label: "Add a row below", group: "table", icon: "row-add", keys: "alt+arrowdown", keysIn: "pages", words: "insert new line after", menu: true, needs: "Select a table first", when: inTable, run: (session) => add(session, "y", Math.min((cellsIn(session)?.area.bottom ?? Infinity) + 1, tableIn(session)!.rows.length), cellsIn(session)?.at.col) },
  { id: "column-before", label: "Add a column before", group: "table", icon: "column-add", keys: "alt+arrowleft", keysIn: "pages", words: "insert new left", menu: true, needs: NEEDS, when: open, run: (session) => add(session, "x", areaIn(session).left, cellsIn(session)!.at.row) },
  { id: "column-after", label: "Add a column after", group: "table", icon: "column-add", keys: "alt+arrowright", keysIn: "pages", words: "insert new right", menu: true, needs: "Select a table first", when: inTable, run: (session) => add(session, "x", (cellsIn(session)?.area.right ?? tableIn(session)!.columns.length - 1) + 1, cellsIn(session)?.at.row) },
  {
    id: "move-cells", label: "Move the row or column", group: "table", words: "order up down left right carry", when: open, needs: NEEDS, keysIn: "pages",
    keys: { "alt+shift+arrowup": [0, -1], "alt+shift+arrowdown": [0, 1], "alt+shift+arrowleft": [-1, 0], "alt+shift+arrowright": [1, 0] },
    run: (session, by) => { const [dx, dy] = way(by); shift(session, dx ? "x" : "y", (dx || dy) as 1 | -1); },
  },
  { id: "delete-rows", label: "Delete the row", group: "table", icon: "trash", words: "remove line", menu: true, needs: NEEDS, when: open, run: (session) => takeOut(session, "y") },
  { id: "delete-columns", label: "Delete the column", group: "table", icon: "trash", words: "remove", menu: true, needs: NEEDS, when: open, run: (session) => takeOut(session, "x") },
  { id: "sort-up", label: "Sort upwards", group: "table", icon: "sort-up", words: "order smallest first a to z ascending", menu: true, live: true, needs: NEEDS, when: open, run: (session) => edit(session, (table, { left }) => sortRows(table, left, 1)) },
  { id: "sort-down", label: "Sort downwards", group: "table", icon: "sort-down", words: "order largest first z to a descending", menu: true, live: true, needs: NEEDS, when: open, run: (session) => edit(session, (table, { left }) => sortRows(table, left, -1)) },
  {
    id: "join-cells", label: "Join the cells", group: "table", icon: "group", words: "merge span combine split", menu: true, live: true, needs: "Select cells beside each other first",
    when: (session) => { const now = open(session) && cellsIn(session); return Boolean(now) && now!.area.right > now!.area.left && now!.area.bottom >= 0; },
    on: (session) => { const { table, area } = cellsIn(session)!; return slotsOf(table, Math.max(0, area.top)).some(({ col, span }) => col === area.left && span > 1); },
    run: (session) => edit(session, merge),
  },
  { id: "fit-columns", label: "Fit the columns to the words", group: "table", icon: "fit", words: "width auto content narrow", menu: true, live: true, needs: "Select a table first", when: inTable, run: (session) => { const { left, right } = cellsIn(session)?.area ?? { left: 0, right: tableIn(session)!.columns.length - 1 }; fit(session, left, right); } },
  {
    id: "same-widths", label: "Same width for all columns", group: "table", icon: "space-across", words: "even equal distribute", menu: true, live: true, needs: "Select a table first", when: (session) => inTable(session) && tableIn(session)!.columns.length > 1,
    run: (session) => edit(session, (table, { left, right }) => (inCells(session) && right > left ? sameWidths(table, left, right) : sameWidths(table))),
  },
  { id: "formula", label: "Write a formula", group: "table", icon: "formula", words: "calculate equals function multiply excel", needs: NEEDS, when: (session) => open(session) && cellsIn(session)!.at.row >= 0, run: (session) => typeIn(session, { start: formulaAt(tableIn(session)!, cellsIn(session)!.at) === undefined ? "=" : undefined }) },
  ...totals,
  { id: "header", label: "Header", group: "table", icon: "table-head", words: "names of the columns first row title on off", live: true, needs: "Select a table first", when: inTable, on: (session) => hasHead(tableIn(session)!), run: (session) => edit(session, (table) => setHead(table, !hasHead(table))) },
  {
    id: "cell-far", label: "Go to the last cell", group: "table", words: "jump end start first", when: inCells, keysIn: "pages",
    keys: { "mod+arrowleft": [-1, 0], "mod+arrowright": [1, 0], "mod+arrowup": [0, -1], "mod+arrowdown": [0, 1], home: [-1, 0], end: [1, 0] },
    run: (session, by) => walk(session, way(by), { far: true }),
  },
  {
    id: "cells-far", label: "Take all cells up to the last one", group: "table", words: "select range end", when: inCells, keysIn: "pages",
    keys: { "mod+shift+arrowleft": [-1, 0], "mod+shift+arrowright": [1, 0], "mod+shift+arrowup": [0, -1], "mod+shift+arrowdown": [0, 1], "shift+home": [-1, 0], "shift+end": [1, 0] },
    run: (session, by) => walk(session, way(by), { far: true, grow: true }),
  },
];
