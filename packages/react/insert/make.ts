/** Makes blocks, keeps what they were made of, and draws them again when a value, their words or their size changes. */

import { applyCommand, elementParagraphs, findElement, newId, plainText, type Command, type Doc, type Element, type Json, type Paragraph } from "@bloodmark/editor";
import type { Block, Data, Look } from "../blocks.ts";
import { isGroup, kidsOf } from "../draw.ts";
import { around, carry, corners, number, type Rect } from "../geometry.ts";
import { wordsOf } from "../names.ts";
import type { Session } from "../session.ts";

/** What a block keeps about itself, in `meta` of its element. */
export type Kept = {
  block: string;
  data: Data;
  look: Look;
  /** Words with an own look, such as a bold one, by the name of their value. The data holds only the words. */
  marks?: Record<string, Json>;
};
type Size = { w: number; h: number };
type Meta = Partial<Kept> & { field?: string; set?: Data; room?: boolean };
const metaOf = (el: Element | undefined) => (el?.meta ?? {}) as Meta;

export function keptOf(el: Element | undefined): Kept | null {
  const meta = metaOf(el);
  return typeof meta.block === "string" && meta.look ? (meta as Kept) : null;
}
/** The block that drew an element. Undefined for an ordinary element, and when the app that brought the block is not here. */
export const blockOf = (session: Session, el: Element | undefined): Block | undefined => {
  const kept = keptOf(el);
  return kept ? session.blocks.find(({ id }) => id === kept.block) : undefined;
};
/** The value of a block that a text shows. */
export const fieldOf = (el: Element | undefined): string | undefined => metaOf(el).field;
/** The new values that a click on this part of a selected block brings, such as the fourth star of a rating. */
export const setOf = (el: Element | undefined): Data | undefined => metaOf(el).set;
/** The texts of a block that people can type in on the page. */
export const wordsInside = (el: Element): Element[] => (el.type === "text" ? (fieldOf(el) ? [el] : []) : kidsOf(el).flatMap(wordsInside));
/** Can people go into it: to its words, to its cells, to its form or to its elements? */
export const opens = (session: Session, el: Element): boolean => (keptOf(el) ? wordsInside(el).length > 0 || Boolean(blockOf(session, el)?.form?.length) : el.type === "text" || el.type === "table" || isGroup(el));
/** The words of a text, the rows of a table, the square of a code and some blocks make their own height. */
export const makesHeight = (session: Session, el: Element): boolean => { const block = blockOf(session, el); return block ? !block.size.h : ["text", "table", "qr"].includes(el.type); };
/** Can it become plain elements? A block with nothing to fill in is one already. */
export const comesApart = (session: Session, el: Element): boolean => isGroup(el) || Boolean(blockOf(session, el)?.form?.length);
/** The block that an element is or belongs to. */
export function blockAround(doc: Doc, id: string): Element | null {
  let found = findElement(doc, id);
  while (found && !keptOf(found.el)) found = found.parent && findElement(doc, found.parent.id!);
  return found?.el ?? null;
}

const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);
/** Goes on at once when nothing has to be waited for, so that a drag stays smooth and a phone opens its keyboard. */
export const after = <T, R>(value: T | Promise<T>, next: (value: T) => R | Promise<R>): R | Promise<R> => (value instanceof Promise ? value.then(next) : next(value));

/** Reads or changes a value such as `steps.0.name`. */
export const read = (data: Json, key: string): Json | undefined => key.split(".").reduce((value: any, part) => value?.[part], data);
export function write<T extends Json>(data: T, key: string, value: Json): T {
  const [first, ...rest] = key.split(".");
  const next = (Array.isArray(data) ? [...data] : { ...(data as object) }) as any;
  next[first] = rest.length ? write(next[first] ?? {}, rest.join("."), value) : value;
  return next;
}

export function moved(el: Element, dx: number, dy: number): Element {
  if (!dx && !dy) return el;
  return applyCommand({ version: 1, pages: [{ elements: [{ ...el, id: el.id ?? "it" }] }] }, { op: "move", ids: [el.id ?? "it"], dx, dy }).pages[0].elements[0];
}

/** The box around elements, in points of the page. */
export function boxOf(session: Session, elements: Element[]): Rect {
  const drawn = session.sketch(elements);
  return drawn && elements.length ? around(elements.flatMap((_, i) => { const frame = drawn.frames.get(`${i}`)!; return corners(frame, frame.m); })) : { x: 0, y: 0, w: 0, h: 0 };
}

/** Puts the own look of some words back into a text that still has the same words. */
function withMarks(el: Element, marks: Record<string, Json>): Element {
  if (isGroup(el)) return { ...el, elements: kidsOf(el).map((kid) => withMarks(kid, marks)) as unknown as Json };
  const mine = marks[fieldOf(el) ?? ""] as unknown as Paragraph[] | undefined;
  return mine && plainText(mine) === wordsOf(el) ? { ...el, paragraphs: mine as unknown as Json } : el;
}

/** Draws a block at 0, 0 as one element: the one that it made, or a group. Null when it made nothing. */
export function drawBlock(session: Session, block: Block, { w, h }: Size, kept: Omit<Kept, "block">): Element | null | Promise<Element | null> {
  const { data, look, marks } = kept;
  const measure = (el: Element) => { const box = boxOf(session, [el]); return { w: box.w, h: box.h }; };
  return after(block.make(data, { w, h, look, measure, session }), (made) => {
    const parts = (Array.isArray(made) ? made : [made]).map((el) => (marks ? withMarks(el, marks) : el));
    if (!parts.length) return null;
    if (!block.form) return parts.length > 1 ? { type: "group", elements: parts as unknown as Json } : parts[0];
    // A block whose elements do not reach its edges gets an empty rectangle, which keeps its size.
    const box = boxOf(session, parts);
    const near = (a: number, b: number) => Math.abs(a - b) < 0.6;
    const fills = near(box.x, 0) && near(box.w, w) && (!h || (near(box.y, 0) && near(box.h, h)));
    if (!fills && w) parts.unshift({ type: "rect", x: 0, y: 0, w, h: h || box.h, fill: "none", meta: { room: true } });
    const kept = Object.entries(marks ?? {}).filter(([, one]) => one);
    const own = { block: block.id, data, look, ...(kept.length ? { marks: Object.fromEntries(kept) } : {}) };
    return parts.length > 1 ? { type: "group", meta: own as unknown as Json, elements: parts as unknown as Json } : { ...parts[0], meta: { ...metaOf(parts[0]), ...own } as unknown as Json };
  });
}

/** What people can change about an element with its ordinary fields. A new drawing keeps such a change. */
const LOOKS = new Set(["fill", "stroke", "stroke_width", "dash", "line_cap", "line_join", "radius", "radii", "start", "end", "color", "font", "font_size", "line_height", "align", "fit", "focus", "crop", "shadow"]);

/** Gives new elements the ids of the old ones, so that the list, the selection and someone who types hold on to them. */
function withIds(el: Element, old: Element | undefined): Element {
  const [kids, before] = [kidsOf(el), old ? kidsOf(old) : []];
  const id = old?.type === el.type && old.id ? old.id : newId(el.type);
  // A text of the data is known by its value, all other parts by their place.
  const known = (kid: Element, i: number) => before.find((one) => fieldOf(one) && fieldOf(one) === fieldOf(kid)) ?? (before[i] && !fieldOf(before[i]) ? before[i] : undefined);
  return { ...el, id, ...(kids.length ? { elements: kids.map((kid, i) => withIds(kid, known(kid, i))) as unknown as Json } : {}) };
}

/** The box that a block was drawn into, in its own points. */
function roomOf(el: Element, box: Rect): Rect {
  const room = kidsOf(el).find((kid) => metaOf(kid).room);
  return room ? { x: number(room.x), y: number(room.y), w: number(room.w), h: number(room.h) } : box;
}

export type Change = { data?: Data; look?: Partial<Look>; marks?: Record<string, Json>; /** A new box in its own points, with the turn that belongs to it. */ box?: Rect; transform?: Json };

/** The command that draws a block again. `box` is what it covers now. What people changed on it by hand stays. Null when it is no block. */
export function redraw(session: Session, el: Element, box: Rect, change: Change): Command | null | Promise<Command | null> {
  const block = blockOf(session, el);
  const kept = keptOf(el);
  if (!block || !kept) return null;
  const from = roomOf(el, box);
  const to = change.box ? carry(from, box, change.box) : from;
  const next: Omit<Kept, "block"> = { data: { ...kept.data, ...change.data }, look: { ...kept.look, ...change.look }, marks: { ...kept.marks, ...change.marks } };
  const sized = ({ w, h }: Rect): Size => ({ w: block.size.w ? w : 0, h: block.size.h ? h : 0 });
  return after(drawBlock(session, block, sized(from), kept), (old) => after(drawBlock(session, block, sized(to), next), (made) => {
    if (!made) return null;
    const fresh = withIds(moved(made, to.x, to.y), el);
    const patch: Record<string, Json> = {};
    for (const key of new Set([...Object.keys(old ?? {}), ...Object.keys(fresh)])) {
      if (key === "id" || (LOOKS.has(key) && !same(el[key], old?.[key]))) continue;
      if (!same(el[key], fresh[key])) patch[key] = fresh[key] ?? null;
    }
    if (change.transform !== undefined) patch.transform = change.transform;
    return { op: "patch", id: el.id!, patch };
  }));
}

/** A new size of a block draws it again: a bubble keeps its corners and an arrow its head. All other commands stay as they are. */
export function redrawn(session: Session, command: Command, doc: Doc): Command {
  if (command.op !== "resize") return command;
  const el = findElement(doc, command.id)?.el;
  const from = keptOf(el) && !el!.matrix ? command.from ?? session.frameOf(command.id, doc) : null;
  if (!el || !from) return command;
  // The turn of an element goes along with its size. A rectangle in its place shows where both end up.
  const probe: Element = { type: "rect", id: "it", x: from.x, y: from.y, w: from.w, h: from.h, ...(el.transform ? { transform: el.transform } : {}) };
  const [end] = applyCommand({ version: 1, pages: [{ elements: [probe] }] }, { ...command, id: "it" }).pages[0].elements;
  const box = { x: number(end.x), y: number(end.y), w: number(end.w), h: number(end.h) };
  const next = redraw(session, el, from, { box, transform: el.transform ? end.transform : undefined });
  return next && !(next instanceof Promise) ? next : command;
}

/** Words that people type in a text of a block belong to its data, and the block grows with them. Null for any other text. */
export function retyped(session: Session, doc: Doc, id: string, patch: Record<string, Json>): Command | null {
  const el = blockAround(doc, id);
  const text = findElement(doc, id)?.el;
  const field = fieldOf(text);
  if (!el || !field) return null;
  const now = { ...text!, ...patch } as Element;
  // A paragraph with nothing but words has no look of its own.
  const marked = elementParagraphs(now).some(({ runs, ...own }) => Object.keys(own).length > 0 || runs.some((run) => Object.keys(run).length > 1));
  const kept = keptOf(el)!;
  const command = redraw(session, el, session.frameOf(el.id!, doc)!, { data: write(kept.data as unknown as Json, field, wordsOf(now)) as unknown as Data, marks: { [field]: marked ? (now.paragraphs ?? null) : null } });
  if (!command || command instanceof Promise || command.op !== "patch") return null;
  // A block may leave out a text without words. While people type in it, it stays.
  const { elements } = command.patch as unknown as { elements?: Element[] };
  if (elements && !elements.flatMap(wordsInside).some((one) => one.id === id)) command.patch.elements = [...elements, now] as unknown as Json;
  return command;
}

/** Makes ordinary elements of a block. */
export function apart(el: Element): Command[] {
  const rooms = kidsOf(el).filter((kid) => metaOf(kid).room).map((kid) => kid.id!);
  return [
    ...(keptOf(el) ? [{ op: "patch" as const, id: el.id!, patch: { meta: null } }] : []),
    ...(rooms.length ? [{ op: "delete" as const, ids: rooms }] : []),
    ...(isGroup(el) ? [{ op: "ungroup" as const, id: el.id! }] : []),
  ];
}
