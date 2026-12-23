/** Headless editor. Document mutations go through serializable commands. */

import { changeElement, ownBox, resizeElement } from "./geometry.ts";
import {
  canSelectElement,
  guardCommand,
  resolveSelectionId,
  type ConstraintPolicy,
  type MentionHooks,
  type MentionRef,
  type SelectionPolicy,
  selectionHandles,
} from "./policy.ts";
import { DEFAULT_MENTION_TRIGGERS, type MentionProvider, type TextRun } from "./richtext.ts";

export { ownBox } from "./geometry.ts";
export * from "./markdown.ts";
export * from "./policy.ts";
export * from "./richtext.ts";
export type { Cell, Column } from "./table.ts";

export type Json = null | boolean | number | string | Json[] | { [key: string]: Json };

export type Element = {
  type: string;
  id?: string;
  hidden?: boolean;
  /** For lists and for programs. They never print, and no command changes them by itself. */
  name?: string;
  meta?: Json;
  [key: string]: Json | undefined;
};

/** Elements that print on every page, below its own. */
export type EveryPage = { elements: Element[] };

export type Page = {
  id?: string;
  /** For lists and for programs, as an element has them. */
  name?: string;
  meta?: Json;
  /** A name such as `A5`, or width and height in points. */
  size?: string | [number, number];
  landscape?: boolean;
  /** Prints without `every_page`. */
  plain?: boolean;
  /** What `{{page}}` prints here. The pages after it count on. */
  number?: number;
  elements: Element[];
  [key: string]: Json | Element[] | undefined;
};

export type Doc = {
  version: number;
  pages: Page[];
  every_page?: EveryPage;
  [key: string]: Json | Page[] | EveryPage | undefined;
};

/** One series of a graph in a document, with a value for each of its `names`. */
export type Series = {
  label?: string;
  /** `null` is a gap. */
  values: (number | null)[];
  format?: string;
  color?: string;
  /** For single values. `null` is the colour of the series. */
  colors?: (string | null)[];
};

export type Command =
  | { op: "move"; ids: string[]; dx: number; dy: number }
  /** Both boxes are in the element's own coordinates, before its transform. `from` is the box it has now, for callers that measured it. */
  | {
      op: "resize";
      id: string;
      x: number;
      y: number;
      w: number;
      h: number;
      from?: Omit<Bounds, "id">;
    }
  | { op: "rotate"; id: string; rotate: number; origin_x: number; origin_y: number }
  | { op: "delete"; ids: string[] }
  | { op: "duplicate"; ids: string[] }
  | { op: "group"; ids: string[] }
  | { op: "ungroup"; id: string }
  | { op: "reorder"; id: string; dir: "front" | "back" | "forward" | "backward" }
  | { op: "place"; id: string; index: number }
  /** Puts elements back as they were. One that still exists is replaced where it stands. */
  | { op: "restore"; items: Place[] }
  /** `null` takes a key away. */
  | { op: "patch"; id: string; patch: Record<string, Json> }
  /** Without a `page` it goes into `every_page`. */
  | { op: "add"; page?: number; element: Element }
  | { op: "addPage" }
  | { op: "removePage"; index: number }
  | { op: "replace"; doc: Doc };

export type Bounds = { id: string; x: number; y: number; w: number; h: number };
/** An element of `every_page` has no `page`. */
export type Place = { page?: number; parent: string | null; index: number; element: Element };

/** Random, so it cannot be an id from an earlier visit. */
export function newId(prefix = "el"): string {
  return `${prefix}_${Math.random().toString(36).slice(2, 10)}`;
}

/** Copies share their text, so the photos in a document are not copied for every step. */
function copy<T>(value: T): T {
  if (Array.isArray(value)) return value.map(copy) as T;
  if (!value || typeof value !== "object") return value;
  return Object.fromEntries(
    Object.entries(value)
      .filter(([, v]) => v !== undefined)
      .map(([key, v]) => [key, copy(v)]),
  ) as T;
}

export function cloneDoc(doc: Doc): Doc {
  return copy(doc);
}

const childrenOf = (el: Element) => (Array.isArray(el.elements) ? (el.elements as Element[]) : []);

function idsIn(list: Element[]): string[] {
  return list.flatMap((el) => [el.id ?? "", ...idsIn(childrenOf(el))]);
}

/** Everything that holds elements: the pages, and after them `every_page`. */
export const sheetsOf = (doc: Doc): EveryPage[] => [
  ...doc.pages,
  ...(doc.every_page ? [doc.every_page] : []),
];

const allIds = (doc: Doc) => sheetsOf(doc).flatMap((sheet) => idsIn(sheet.elements));

/** The number of a sheet as a page. `every_page` has none. */
const pageAt = (doc: Doc, sheet: number) => (sheet < doc.pages.length ? sheet : undefined);

/** The sheet for new elements. Without a page it is `every_page`, which is made when there is none. */
const sheetFor = (doc: Doc, page?: number): EveryPage | undefined =>
  page === undefined ? (doc.every_page ??= { elements: [] }) : doc.pages[page];

/** Gives a new id to every element that has none, or one that is taken. */
function freshIds(list: Element[], taken: Set<string>) {
  for (const el of list) {
    if (typeof el.id !== "string" || !el.id || taken.has(el.id)) el.id = newId(el.type || "el");
    taken.add(el.id);
    freshIds(childrenOf(el), taken);
  }
}

export function assignIds(doc: Doc): Doc {
  const next = cloneDoc(doc);
  const pages = new Set<string>();
  const taken = new Set<string>();
  for (const page of next.pages) {
    if (typeof page.id !== "string" || !page.id || pages.has(page.id)) page.id = newId("page");
    pages.add(page.id);
  }
  for (const sheet of sheetsOf(next)) freshIds((sheet.elements ??= []), taken);
  return next;
}

/** Sizes of paper in points. */
const PAPER: Record<string, [number, number]> = {
  A3: [841.89, 1190.55],
  A4: [595.28, 841.89],
  A5: [419.53, 595.28],
  A6: [297.64, 419.53],
  Letter: [612, 792],
  Legal: [612, 1008],
};

export function pageSize(page?: Page): { w: number; h: number } {
  const size = page?.size ?? "A4";
  const [w, h] = Array.isArray(size) ? size : (PAPER[size] ?? PAPER.A4);
  return page?.landscape ? { w: h, h: w } : { w, h };
}

/** An element of `every_page` has no `page`. */
type Found = {
  page?: number;
  list: Element[];
  index: number;
  el: Element;
  parent: Element | null;
};

export function findElement(doc: Doc, id: string): Found | null {
  const walk = (list: Element[], parent: Element | null): Found | null => {
    for (let i = 0; i < list.length; i++) {
      const el = list[i];
      if (el.id === id) return { list, index: i, el, parent };
      if (Array.isArray(el.elements)) {
        const hit = walk(el.elements as Element[], el);
        if (hit) return hit;
      }
    }
    return null;
  };
  for (const [i, sheet] of sheetsOf(doc).entries()) {
    const hit = walk(sheet.elements, null);
    if (hit) return { ...hit, page: pageAt(doc, i) };
  }
  return null;
}

/** Where these elements are. One inside a group that is in the list too is left out: it goes with its group. */
function locate(doc: Doc, ids: string[]): Place[] {
  const wanted = new Set(ids);
  const places: Place[] = [];
  const walk = (list: Element[], page: number | undefined, parent: string | null) => {
    list.forEach((element, index) => {
      if (wanted.has(element.id ?? "")) places.push({ page, parent, index, element });
      else walk(childrenOf(element), page, element.id ?? null);
    });
  };
  sheetsOf(doc).forEach((sheet, i) => walk(sheet.elements, pageAt(doc, i), null));
  return places;
}

function outermost(doc: Doc, ids: string[]): string[] {
  const kept = new Set(locate(doc, ids).map((place) => place.element.id));
  return [...new Set(ids)].filter((id) => kept.has(id));
}

export function applyCommand(doc: Doc, cmd: Command): Doc {
  if (cmd.op === "replace") return assignIds(cmd.doc);
  const next = cloneDoc(doc);
  if (cmd.op === "addPage") {
    next.pages.push({ size: "A4", id: newId("page"), elements: [] });
    return next;
  }
  if (cmd.op === "removePage") {
    if (next.pages.length > 1) next.pages.splice(cmd.index, 1);
    return next;
  }
  if (cmd.op === "add") {
    const sheet = sheetFor(next, cmd.page);
    if (!sheet) return next;
    const element = copy(cmd.element);
    freshIds([element], new Set(allIds(next)));
    sheet.elements.push(element);
    return next;
  }
  if (cmd.op === "move") {
    for (const { element } of locate(next, cmd.ids))
      changeElement(element, { sx: 1, sy: 1, dx: cmd.dx, dy: cmd.dy });
    return next;
  }
  if (cmd.op === "delete") {
    const ids = new Set(cmd.ids);
    const strip = (list: Element[]): Element[] =>
      list
        .filter((el) => !ids.has(el.id || ""))
        .map((el) => {
          if (Array.isArray(el.elements))
            (el as Element).elements = strip(el.elements as Element[]);
          return el;
        });
    for (const sheet of sheetsOf(next)) sheet.elements = strip(sheet.elements);
    return next;
  }
  if (cmd.op === "restore") {
    const items = [...cmd.items].sort((a, b) => a.index - b.index);
    for (const item of items) {
      const element = copy(item.element);
      const now = findElement(next, element.id ?? "");
      if (now) {
        now.list[now.index] = element;
      } else if (item.parent) {
        const parent = findElement(next, item.parent);
        if (!parent) continue;
        const kids = childrenOf(parent.el);
        kids.splice(Math.min(item.index, kids.length), 0, element);
        parent.el.elements = kids;
      } else {
        const sheet = sheetFor(next, item.page);
        if (!sheet) continue;
        sheet.elements.splice(Math.min(item.index, sheet.elements.length), 0, element);
      }
    }
    return next;
  }
  if (cmd.op === "duplicate") {
    const taken = new Set(allIds(next));
    for (const id of outermost(next, cmd.ids)) {
      const found = findElement(next, id)!;
      const twin = copy(found.el);
      freshIds([twin], taken);
      changeElement(twin, { sx: 1, sy: 1, dx: 12, dy: 12 });
      found.list.splice(found.index + 1, 0, twin);
    }
    return next;
  }
  if (cmd.op === "group") {
    const first = findElement(next, cmd.ids[0]);
    if (!first) return next;
    const list = first.list;
    const picked = list.filter((el) => cmd.ids.includes(el.id || ""));
    if (picked.length < 2) return next;
    const at = list.indexOf(picked[0]);
    const remain = list.filter((el) => !picked.includes(el));
    remain.splice(at, 0, { type: "group", id: newId("group"), elements: picked });
    list.splice(0, list.length, ...remain);
    return next;
  }
  const found = findElement(next, cmd.id);
  if (!found) return next;
  const { list, index, el } = found;
  if (cmd.op === "ungroup") {
    if (el.type === "group") list.splice(index, 1, ...childrenOf(el));
  } else if (cmd.op === "reorder") {
    list.splice(index, 1);
    let to = index;
    if (cmd.dir === "front") to = list.length;
    else if (cmd.dir === "back") to = 0;
    else if (cmd.dir === "forward") to = Math.min(list.length, index + 1);
    else to = Math.max(0, index - 1);
    list.splice(to, 0, el);
  } else if (cmd.op === "place") {
    list.splice(index, 1);
    list.splice(Math.max(0, Math.min(cmd.index, list.length)), 0, el);
  } else if (cmd.op === "patch") {
    for (const [key, value] of Object.entries(cmd.patch)) {
      if (value === null || value === undefined) delete el[key];
      else el[key] = copy(value);
    }
  } else if (cmd.op === "resize") {
    resizeElement(el, cmd.from ?? ownBox(el) ?? cmd, cmd);
  } else {
    const prev =
      el.transform && typeof el.transform === "object" && !Array.isArray(el.transform)
        ? (el.transform as Record<string, Json>)
        : {};
    el.transform = {
      ...prev,
      rotate: cmd.rotate,
      origin_x: cmd.origin_x,
      origin_y: cmd.origin_y,
    };
  }
  return next;
}

/** The command that takes `cmd` back. `after` is the document that `cmd` made of `before`. */
export function invertCommand(
  before: Doc,
  cmd: Command,
  after: Doc = applyCommand(before, cmd),
): Command {
  // Nothing changes a document in place, so the old one can be kept without a copy.
  const old: Command = { op: "replace", doc: before };
  if (Boolean(before.every_page) !== Boolean(after.every_page)) return old;
  if (cmd.op === "move" || cmd.op === "delete")
    return { op: "restore", items: locate(before, cmd.ids) };
  if (cmd.op === "resize" || cmd.op === "rotate")
    return { op: "restore", items: locate(before, [cmd.id]) };
  if (cmd.op === "addPage") return { op: "removePage", index: before.pages.length };
  if (cmd.op === "restore") {
    const ids = cmd.items.map((item) => item.element.id ?? "");
    const there = locate(before, ids);
    if (!there.length) return { op: "delete", ids };
    return there.length === ids.length ? { op: "restore", items: there } : old;
  }
  if (cmd.op === "add" || cmd.op === "duplicate" || cmd.op === "group") {
    const had = new Set(allIds(before));
    const made = allIds(after).filter((id) => !had.has(id));
    if (cmd.op !== "group") return { op: "delete", ids: made };
    const at = locate(
      before,
      idsIn(childrenOf(findElement(after, made[0])?.el ?? { type: "group" })),
    ).map((place) => place.index);
    // Taking a group apart puts its elements next to each other, which is only right when they were.
    return at.length && at[at.length - 1] - at[0] >= at.length
      ? old
      : { op: "ungroup", id: made[0] ?? "" };
  }
  if (cmd.op === "reorder" || cmd.op === "place") {
    return { op: "place", id: cmd.id, index: findElement(before, cmd.id)?.index ?? 0 };
  }
  if (cmd.op === "patch") {
    const el = findElement(before, cmd.id)?.el;
    return {
      op: "patch",
      id: cmd.id,
      patch: Object.fromEntries(Object.keys(cmd.patch).map((key) => [key, el?.[key] ?? null])),
    };
  }
  return old;
}

type Step = { cmd: Command; inverse: Command };

/** Patches that follow each other faster than this, on the same keys, are one undo step. */
const SAME_STEP_MS = 700;

const samePatch = (a: Command, b: Command) =>
  a.op === "patch" &&
  b.op === "patch" &&
  a.id === b.id &&
  Object.keys(a.patch).sort().join() === Object.keys(b.patch).sort().join();

export class Editor {
  doc: Doc;
  selection: string[] = [];
  past: Step[] = [];
  future: Step[] = [];
  page = 0;
  zoom = 1;
  mentionTriggers = DEFAULT_MENTION_TRIGGERS;
  mentionProvider: MentionProvider | null = null;
  mentionHooks: MentionHooks = {};
  selectionPolicy: SelectionPolicy = {};
  constraints: ConstraintPolicy = {};
  bounds: Bounds[] = [];
  private stepOpenUntil = 0;

  constructor(doc: Doc) {
    this.doc = assignIds(doc);
  }

  dispatch(cmd: Command) {
    const guarded = guardCommand(this.doc, cmd, this.constraints, this.bounds);
    if (!guarded) return false;
    const before = this.doc;
    this.show(applyCommand(before, guarded));
    const last = this.past[this.past.length - 1];
    const now = Date.now();
    if (last && now < this.stepOpenUntil && samePatch(last.cmd, guarded)) last.cmd = guarded;
    else this.past.push({ cmd: guarded, inverse: invertCommand(before, guarded, this.doc) });
    this.stepOpenUntil = guarded.op === "patch" ? now + SAME_STEP_MS : 0;
    this.future = [];
    return true;
  }

  /** Ends the open undo step, for example when a text field loses the focus. */
  endStep() {
    this.stepOpenUntil = 0;
  }

  undo() {
    const step = this.past.pop();
    if (!step) return;
    const before = this.doc;
    this.show(applyCommand(before, step.inverse));
    // Running `cmd` again would make new ids, so redo puts back exactly what undo took away.
    this.future.push({ cmd: invertCommand(before, step.inverse, this.doc), inverse: step.inverse });
    this.endStep();
  }

  redo() {
    const step = this.future.pop();
    if (!step) return;
    this.show(applyCommand(this.doc, step.cmd));
    this.past.push(step);
    this.endStep();
  }

  private show(doc: Doc) {
    this.doc = doc;
    this.page = Math.max(0, Math.min(this.page, doc.pages.length - 1));
    this.selection = this.selection.filter((id) => findElement(doc, id));
  }

  select(ids: string[], additive = false) {
    const deep = this.selectionPolicy.deepSelect !== false;
    const resolved = [...new Set(ids.map((id) => resolveSelectionId(this.doc, id, deep)))].filter(
      (id) => canSelectElement(this.doc, id, this.selectionPolicy),
    );
    let next = this.selectionPolicy.filter ? this.selectionPolicy.filter(resolved) : resolved;
    if (additive) {
      const had = this.selection;
      next = [...had.filter((id) => !next.includes(id)), ...next.filter((id) => !had.includes(id))];
    }
    this.selection = outermost(this.doc, next);
    this.selectionPolicy.onSelectionChange?.(this.selection.slice());
  }

  clearSelection() {
    this.selection = [];
    this.selectionPolicy.onSelectionChange?.([]);
  }

  selectAll() {
    this.select(idsIn((this.doc.pages[this.page]?.elements ?? []).filter((el) => !el.hidden)));
  }

  handles(box: Bounds) {
    return selectionHandles(this.selectionPolicy, this.selection, box);
  }

  noteMentionInsert(mention: MentionRef) {
    return this.mentionHooks.onMentionInsert?.(mention);
  }

  noteMentionRemove(mention: MentionRef) {
    this.mentionHooks.onMentionRemove?.(mention);
  }
}

export function snapMove(
  moving: Bounds,
  others: Bounds[],
  pageW: number,
  pageH: number,
  threshold: number,
): { dx: number; dy: number; guides: { x?: number; y?: number }[] } {
  const targetsX = [0, pageW / 2, pageW];
  const targetsY = [0, pageH / 2, pageH];
  for (const o of others) {
    targetsX.push(o.x, o.x + o.w / 2, o.x + o.w);
    targetsY.push(o.y, o.y + o.h / 2, o.y + o.h);
  }
  const edgesX = [moving.x, moving.x + moving.w / 2, moving.x + moving.w];
  const edgesY = [moving.y, moving.y + moving.h / 2, moving.y + moving.h];
  let dx = 0;
  let dy = 0;
  let bestX = threshold + 1;
  let bestY = threshold + 1;
  let guideX: number | undefined;
  let guideY: number | undefined;
  for (const edge of edgesX) {
    for (const t of targetsX) {
      const d = t - edge;
      if (Math.abs(d) < Math.abs(bestX) && Math.abs(d) <= threshold) {
        bestX = d;
        guideX = t;
      }
    }
  }
  for (const edge of edgesY) {
    for (const t of targetsY) {
      const d = t - edge;
      if (Math.abs(d) < Math.abs(bestY) && Math.abs(d) <= threshold) {
        bestY = d;
        guideY = t;
      }
    }
  }
  if (Math.abs(bestX) <= threshold) dx = bestX;
  if (Math.abs(bestY) <= threshold) dy = bestY;
  const guides: { x?: number; y?: number }[] = [];
  if (guideX !== undefined && dx !== 0) guides.push({ x: guideX });
  if (guideY !== undefined && dy !== 0) guides.push({ y: guideY });
  return { dx, dy, guides };
}

export function unionBounds(boxes: Bounds[]): Bounds | null {
  if (!boxes.length) return null;
  let x1 = Infinity,
    y1 = Infinity,
    x2 = -Infinity,
    y2 = -Infinity;
  for (const b of boxes) {
    x1 = Math.min(x1, b.x);
    y1 = Math.min(y1, b.y);
    x2 = Math.max(x2, b.x + b.w);
    y2 = Math.max(y2, b.y + b.h);
  }
  return { id: "selection", x: x1, y: y1, w: x2 - x1, h: y2 - y1 };
}
