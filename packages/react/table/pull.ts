/** What the handles around a table do: choose rows and columns, carry them to another place, add new ones, and pull the lines between the columns. */

import type { Command } from "@bloodmark/editor";
import { firstRow, fitColumns, hasHead, insertRows, moveColumns, moveLine, moveRows, removeRows, textsIn, widthsOf, type Area, type Table } from "@bloodmark/editor/table";
import { between, inverse, map, MM, type Point } from "../geometry.ts";
import type { Live } from "../gestures.ts";
import type { Session } from "../session.ts";
import { add, areaOf, boxOf, cellsIn, change, choose, chooseAll, commandsTo, mark, openTable, reachOf, roomOf, tableIn, type Axis, type Cells } from "./cells.ts";

/** The rows or columns that are chosen as a whole. */
export function wholeIn(table: Table, { top, left, bottom, right }: Area, axis: Axis): [from: number, to: number] | null {
  if (axis === "x") return top === firstRow(table) && bottom >= table.rows.length - 1 ? [left, right] : null;
  return left === 0 && right >= table.columns.length - 1 ? [top, bottom] : null;
}
/** Chooses whole rows or columns. The totals under a column do not belong to it, because they follow its numbers. */
export function chooseWhole(session: Session, axis: Axis, from: number, to = from) {
  const table = tableIn(session);
  if (table && axis === "x") choose(session, { row: firstRow(table), col: from }, { row: Math.max(firstRow(table), table.rows.length - 1), col: to });
  else if (table) choose(session, { row: from, col: 0 }, { row: to, col: table.columns.length - 1 });
}

/** Past its last place, a row or column follows the pointer only a little. */
const soft = (by: number, least: number, most: number) => { const near = between(by, least, most); return near + (by - near) * 0.2; };

/** Carries the chosen rows or columns to another place. The others make room as soon as it reaches the middle of them. */
function carry(session: Session, page: number, event: PointerEvent, axis: Axis, index: number): Live | null {
  const now = cellsIn(session);
  const table = tableIn(session)!;
  const key = axis === "x" ? "col" : "row";
  const chosen = now && wholeIn(table, now.area, axis);
  if (event.shiftKey && now) chooseWhole(session, axis, now.at[key], index);
  else if (!chosen || index < chosen[0] || index > chosen[1]) chooseWhole(session, axis, index);
  const part = session.now.part!;
  const [frame] = session.savedFrames();
  const parts = session.partsOf(frame.el)!;
  const area = cellsIn(session)!.area;
  const [from, to] = wholeIn(table, area, axis)!;
  const [low, high] = reachOf(table, axis, from, to);
  const lines = axis === "x" ? parts.x : parts.y;
  const line = (i: number) => lines[axis === "x" ? i : i - firstRow(table)];
  const box = boxOf(table, parts, area);
  const back = inverse(frame.m);
  const at = (spot: { clientX: number; clientY: number }) => map(back, session.desk.spot(spot.clientX, spot.clientY, page))[axis];
  const start = at(event);
  let place = from;
  let end = 0;
  let commands: Command[] = [];
  const shifted = (one: Cells["at"]) => ({ ...one, [key]: one[key] + place - from });
  const show = (lift: Cells["lift"]) => session.store.set({ part: { ...part, at: shifted(part.at), to: shifted(part.to), lift } });
  return {
    acting: "move",
    click: () => { if (chosen && !event.shiftKey) chooseWhole(session, axis, index); },
    move(spot) {
      const by = soft(at(spot) - start, line(low) - line(from), line(high + 1) - line(to + 1));
      let next = low;
      end = line(low) - line(from);
      for (let i = low; i <= high; i++) {
        const middle = (line(i) + line(i + 1)) / 2;
        if (i < from ? middle > line(from) + by : i <= to || middle > line(to + 1) + by) continue;
        next += 1;
        end += line(i + 1) - line(i);
      }
      if (next !== place) {
        place = next;
        const goal = place > from ? place + to - from + 1 : place;
        commands = place === from ? [] : commandsTo(table, (axis === "x" ? moveColumns : moveRows)(table, from, to, goal));
      }
      show({ box, axis, by });
      return { commands };
    },
    done() {
      mark(session, part, { ...session.now.part!, lift: undefined });
      settle(session, { box, axis, by: end, ends: true }, show);
    },
    stop() {
      place = from;
      settle(session, { box, axis, by: 0, ends: true }, show);
    },
  };
}
/** What people let go glides to its place. Then only the table shows it. */
function settle(session: Session, lift: NonNullable<Cells["lift"]>, show: (lift?: Cells["lift"]) => void) {
  show(lift);
  setTimeout(() => { if (session.now.part?.lift === lift) show(undefined); }, 180);
}

/** Pulls the line after a column. */
function pullLine(session: Session, page: number, from: Point, col: number): Live {
  const [frame] = session.savedFrames();
  const table = openTable(frame.el)!;
  const back = inverse(frame.m);
  const start = map(back, from).x;
  return {
    acting: "space",
    move(spot) {
      const next = moveLine(table, col, map(back, session.desk.spot(spot.clientX, spot.clientY, page)).x - start);
      return { commands: commandsTo(table, next), tag: `${(widthsOf(next)[col] / MM).toFixed(1)} mm` };
    },
  };
}
/** Makes columns as wide as their longest text. */
export function fit(session: Session, from: number, to = from) {
  const table = tableIn(session);
  if (table && !session.refuses()) change(session, fitColumns(table, Array.from({ length: to - from + 1 }, (_, i) => from + i), roomOf(session, table.id!)[0]!));
}
/** A double click on the line after a column. When it stands among chosen columns, all of them fit. */
export function fitLine(session: Session, col: number) {
  const now = cellsIn(session);
  const whole = now && wholeIn(now.table, now.area, "x");
  if (whole && col >= whole[0] && col <= whole[1]) fit(session, ...whole);
  else fit(session, col);
}

/** The lower edge: down for new rows, and up to take empty ones away. */
function pullEnd(session: Session, page: number, from: Point): Live {
  const [frame] = session.savedFrames();
  const table = openTable(frame.el)!;
  const { t } = session;
  const { part } = session.now;
  const count = table.rows.length;
  const back = inverse(frame.m);
  const start = map(back, from).y;
  const { y } = session.partsOf(frame.el)!;
  const blank = insertRows(table, count);
  const high = session.partsOf({ ...blank } as typeof frame.el)!.y.at(-1)! - y.at(-1)!;
  let empty = 0;
  while (empty < count && !textsIn(table, { top: count - empty - 1, bottom: count - empty - 1, left: 0, right: table.columns.length - 1 }).flat().some((text) => text.trim())) empty += 1;
  // A table never loses its last row this way, and it stays on the page.
  const least = -Math.min(empty, hasHead(table) ? count : count - 1);
  const room = session.sizeOf(session.now.doc.pages[page]).h - (frame.ink.y + frame.ink.h);
  const most = Math.max(0, Math.floor((room + 0.01) / high));
  let more = 0;
  return {
    acting: "space",
    move(spot) {
      more = between(Math.round((map(back, session.desk.spot(spot.clientX, spot.clientY, page)).y - start) / high), least, most);
      const next = more > 0 ? insertRows(table, count, more) : more < 0 ? removeRows(table, count + more, count - 1) : table;
      const rows = Math.abs(more);
      return { commands: more ? commandsTo(table, next) : [], tag: rows ? `${more > 0 ? "+" : "−"}${rows} ${t(rows === 1 ? "row" : "rows")}` : undefined };
    },
    done() {
      if (more > 0) choose(session, { row: count, col: 0 });
      else if (part) choose(session, { row: Math.min(part.at.row, count + more - 1), col: part.at.col });
      mark(session, part, session.now.part);
    },
  };
}

/** The drag that begins on a handle. `grip` is what `Handles.tsx` wrote on it. */
export function startPull(session: Session, page: number, event: PointerEvent, grip: string, move: () => Live): Live | null {
  if (session.refuses()) return null;
  const [kind, axis, index] = grip.split(" ") as [string, Axis, string];
  const from = session.desk.spot(event.clientX, event.clientY, page);
  // The pointer keeps its arrows when it leaves the handle. One that is up again already cannot be held.
  try { (event.target as globalThis.Element).setPointerCapture(event.pointerId); } catch { /* It works without. */ }
  if (kind === "bar") return carry(session, page, event, axis, Number(index));
  if (kind === "add") return { acting: null, still: true, click: () => add(session, axis, Number(index)), move: () => null };
  if (kind === "line") return pullLine(session, page, from, Number(index));
  if (kind === "end") return pullEnd(session, page, from);
  return { ...move(), click: () => chooseAll(session) };
}
