/** New tables. Their letters, colours and widths come from the document around them, and a long one goes on over the next pages. */

import { newId, type Element, type Page } from "@bloodmark/editor";
import { hasHead, setWidths, widthsFor, type Table } from "@bloodmark/editor/table";
import { kidsOf } from "../draw.ts";
import { between, number, type Point, type Rect } from "../geometry.ts";
import { wordsOn } from "../insert/look.ts";
import { edgesOf } from "../insert/put.ts";
import { boxOnPage, type Session } from "../session.ts";
import { openTable } from "./cells.ts";
import { KEYS, LOOKS } from "./looks.ts";

const LETTERS = ["font", "bold_font", "font_size", "color", "row_height", "header_height", "cell_padding"];
const sum = (list: number[]) => list.reduce((all, one) => all + one, 0);
const fix = (value: number) => Math.round(value * 100) / 100;
const pick = (el: object, keys: string[]) => Object.fromEntries(keys.filter((key) => el[key] !== undefined).map((key) => [key, el[key]]));

/** The last table of the document. A new one looks like it, so all of them stay one family. */
function lastTable(session: Session): Table | undefined {
  const tables = (list: Element[]): Table[] => list.flatMap((el) => openTable(el) ?? tables(kidsOf(el)));
  return session.editor.doc.pages.flatMap((page) => tables(page.elements)).at(-1);
}
/** `look` is the one of a small picture in the panel. It has the colours of the panel, and not the ones of the document. */
export function dress(session: Session, table: Table, look = session.lookNow()): Table {
  const like = look.ink === session.lookNow().ink ? lastTable(session) : undefined;
  const size = between(Math.round(look.size) - 1, 8, 11);
  const own = like ? pick(like, [...LETTERS, ...KEYS]) : {
    ...(look.font === "Helvetica" ? {} : { font: look.font, bold_font: look.bold }),
    font_size: size, color: look.ink, row_height: Math.round(size * 2.2), header_height: Math.round(size * 2.4), cell_padding: 6, ...LOOKS[0].make(look),
  };
  const fill = table.header_fill as string | undefined;
  return { ...own, ...(fill && !table.header_color ? { header_color: wordsOn(fill) } : {}), ...table } as Table;
}

/** Gives every column what its words need, up to a width. Small letters are better than numbers that break. */
function fitTo(session: Session, table: Table, most: number): Table {
  const needs = (one: Table) => session.partsOf({ ...one, x: 0, y: 0, w: most })?.fit ?? one.columns.map(() => most / one.columns.length);
  const need = sum(needs(table).map((fit) => Math.min(fit, 130)));
  const size = number(table.font_size, 9);
  const small = Math.max(6.5, Math.floor((size * most * 2) / need) / 2);
  const next = small < size ? { ...table, font_size: small, ...Object.fromEntries(["row_height", "header_height", "cell_padding"].map((key) => [key, Math.round((number(table[key], 0) * small) / size)])) } as Table : table;
  return setWidths({ ...next, w: most }, widthsFor(needs(next), most));
}

/** The parts of a long table: the first one fits into `first`, the others into `room`. All have the header, and the last one the footer. */
export function cut(table: Table, y: number[], first: number, room: number): Table[] {
  const start = hasHead(table) ? 1 : 0;
  const head = start ? y[1] - y[0] : 0;
  const { rows, footer, ...rest } = table;
  const foot = y.at(-1)! - y[start + rows.length];
  const parts: Table[] = [];
  let from = 0;
  let left = first - head;
  const push = (to: number) => parts.push({ ...rest, ...(from ? { first_row: from + 1 } : {}), rows: rows.slice(from, to), ...(footer && to === rows.length ? { footer } : {}) } as Table);
  rows.forEach((_, row) => {
    const high = y[start + row + 1] - y[start + row];
    if (row > from && left < high + (row === rows.length - 1 ? foot : 0)) {
      push(row);
      from = row;
      left = room - head;
    }
    left -= high;
  });
  push(rows.length);
  return parts;
}

/** A table to fill in, with a header and empty rows. */
export const emptyTable = (session: Session, cols: number, rows: number): Table => ({
  type: "table", w: 0, columns: Array.from({ length: cols }, (_, i) => ({ label: `${session.t("Column")} ${i + 1}` })), rows: Array.from({ length: rows }, () => Array.from({ length: cols }, () => "")),
}) as unknown as Table;

/** So far under the thing before it stands a table. */
const GAP = 16;
/**
 * Puts a new table on a page. Without a place it hangs under a text, at the left edge that the texts share, where there is room for it.
 * With `hangs` it goes there also when something else is in the way. Returns its id.
 */
export function addTable(session: Session, cells: Table, at?: Point & { page: number }, hangs = false): string | null {
  const chosen = session.now.selection.length ? session.frameOf(session.now.selection[0]) : undefined;
  session.endTyping();
  const page = at?.page ?? (chosen ? session.pageOf(chosen.el.id!) : session.front);
  const drawn = session.page(page);
  if (!drawn) return null;
  const { w, h } = drawn;
  const paper = session.editor.doc.pages[page];
  const margins = (typeof paper.margins === "number" ? { left: paper.margins, top: paper.margins, bottom: paper.margins } : paper.margins ?? {}) as Record<string, number>;
  const side = number(margins.left, edgesOf(session, page).find((x) => x >= 20 && x <= w / 4) ?? Math.min(48, w / 12));
  const [top, bottom] = [number(margins.top, side), h - number(margins.bottom, side)];

  const table = fitTo(session, dress(session, cells), w - 2 * side);
  const { y } = session.partsOf({ ...table, x: 0, y: 0 }) ?? { y: [0, 0] };
  const high = y.at(-1)!;
  const taken = [...drawn.frames.values()].filter(({ hidden, group, ink }) => !hidden && !group && ink.w * ink.h < w * h * 0.5).map(({ ink }) => ink);
  /** How high a table can be at a place. */
  const roomAt = (spot: Point) => Math.min(bottom, ...taken.filter((box) => box.x < spot.x + table.w && box.x + box.w > spot.x && box.y + box.h > spot.y).map((box) => box.y - GAP)) - spot.y;
  const under = (box: Rect, x: number): Point => ({ x: between(x, 0, w - table.w), y: Math.max(top, box.y + box.h + GAP) });
  const spots = [{ x: side, y: top }, ...taken.map((box) => under(box, side))].map((spot) => ({ ...spot, room: roomAt(spot) }));
  const middle = session.middle().y - high / 2;
  const near = spots.filter(({ room }) => room >= high).sort((a, b) => Math.abs(a.y - middle) - Math.abs(b.y - middle))[0];
  const own = chosen && under(boxOnPage(chosen), boxOnPage(chosen).x);
  const most = spots.reduce((best, one) => (one.room > best.room ? one : best));
  const place = at
    ? { x: between(at.x - table.w / 2, 0, w - table.w), y: between(at.y, 0, Math.max(top, h - high)), room: h - at.y }
    : own && (hangs ? own.y + high <= Math.max(bottom, h - GAP) : roomAt(own) >= high) ? { ...own, room: high } : near ?? most;
  // A few rows at the end of a page are no good start.
  const onNext = place.room < Math.min(high, y[Math.min(5, y.length - 1)]);
  const first = onNext ? bottom - top : Math.max(place.room, 0);
  const parts = high <= first + 0.01 ? [table] : cut(table, y, first, bottom - top);

  const id = newId("table");
  const made = parts.map((part, i): Element => ({
    ...part, id: i ? newId("table") : id, x: fix(place.x), y: fix(i || onNext ? top : place.y), ...(parts.length > 1 ? { meta: { table: id } } : {}),
  }));
  const pages = [...session.editor.doc.pages];
  const { elements, id: _, ...look } = paper;
  if (!onNext) pages[page] = { ...paper, elements: [...elements, made.shift()!] };
  pages.splice(page + 1, 0, ...made.map((element): Page => ({ ...look, id: newId("page"), elements: [element] })));
  if (!session.run([{ op: "replace", doc: { ...session.editor.doc, pages } }])) return null;
  session.select([id]);
  session.show(id);
  if (parts.length > 1) session.say({ icon: "page", text: `${session.t("The table goes on over")} ${parts.length} ${session.t("pages")}.` });
  return id;
}
