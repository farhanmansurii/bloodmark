/** Headless editor. Document mutations go through serializable commands. */

import {
  ActionRegistry,
  RendererRegistry,
  canSelectElement,
  guardCommand,
  resolveSelectionId,
  type ConstraintPolicy,
  type MentionHooks,
  type Plugin,
  type SelectionPolicy,
  selectionHandles,
} from "./policy.ts";

export * from "./policy.ts";
export * from "./richtext.ts";

export type Json = null | boolean | number | string | Json[] | { [key: string]: Json };

export type Element = {
  type: string;
  id?: string;
  [key: string]: Json | undefined;
};

export type Page = {
  size?: string;
  id?: string;
  elements: Element[];
  [key: string]: Json | Element[] | undefined;
};

export type Doc = {
  version: number;
  pages: Page[];
  [key: string]: Json | Page[] | undefined;
};

export type Command =
  | { op: "move"; ids: string[]; dx: number; dy: number }
  | { op: "resize"; id: string; x: number; y: number; w: number; h: number }
  | { op: "rotate"; id: string; rotate: number; origin_x: number; origin_y: number }
  | { op: "delete"; ids: string[] }
  | { op: "duplicate"; ids: string[] }
  | { op: "group"; ids: string[]; groupId?: string }
  | { op: "ungroup"; id: string }
  | { op: "reorder"; id: string; dir: "front" | "back" | "forward" | "backward" }
  | { op: "place"; id: string; index: number }
  | { op: "restore"; items: { page: number; parent: string | null; index: number; element: Element }[] }
  | { op: "patch"; id: string; patch: Record<string, Json> }
  | { op: "add"; page: number; element: Element }
  | { op: "addPage" }
  | { op: "removePage"; index: number }
  | { op: "replace"; doc: Doc };

export type Bounds = { id: string; x: number; y: number; w: number; h: number };

let seq = 1;
export function newId(prefix = "el"): string {
  seq += 1;
  return `${prefix}_${seq.toString(36)}`;
}

export function cloneDoc(doc: Doc): Doc {
  return JSON.parse(JSON.stringify(doc)) as Doc;
}

export function assignIds(doc: Doc): Doc {
  const next = cloneDoc(doc);
  const walk = (els: Element[]) => {
    for (const el of els) {
      if (!el.id) el.id = newId(el.type || "el");
      if (Array.isArray(el.elements)) walk(el.elements as Element[]);
    }
  };
  next.pages.forEach((page, i) => {
    if (!page.id) page.id = `page_${i + 1}`;
    walk(page.elements || []);
  });
  return next;
}

type Found = { list: Element[]; index: number; el: Element; parent: Element | null };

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
  for (const page of doc.pages) {
    const hit = walk(page.elements, null);
    if (hit) return hit;
  }
  return null;
}

function shiftElement(el: Element, dx: number, dy: number) {
  const bump = (key: string, d: number) => {
    if (typeof el[key] === "number") el[key] = (el[key] as number) + d;
  };
  bump("x", dx);
  bump("y", dy);
  bump("x1", dx);
  bump("y1", dy);
  bump("x2", dx);
  bump("y2", dy);
  bump("cx", dx);
  bump("cy", dy);
  if (typeof el.d === "string" && (el.type === "path")) {
    el.d = translatePath(el.d, dx, dy);
  }
  if (Array.isArray(el.points)) {
    el.points = (el.points as number[][]).map((p) => [p[0] + dx, p[1] + dy]);
  }
  if (Array.isArray(el.elements)) {
    for (const child of el.elements as Element[]) shiftElement(child, dx, dy);
  }
}

function translatePath(d: string, dx: number, dy: number): string {
  const tokens = d.match(/[A-Za-z]|-?\d*\.?\d+(?:e[-+]?\d+)?/g) || [];
  let i = 0;
  let cmd = "";
  const out: string[] = [];
  const numsFor = (c: string) => {
    const u = c.toUpperCase();
    if (u === "H" || u === "V") return 1;
    if (u === "M" || u === "L" || u === "T") return 2;
    if (u === "Q" || u === "S") return 4;
    if (u === "C") return 6;
    if (u === "A") return 7;
    return 0;
  };
  while (i < tokens.length) {
    const t = tokens[i];
    if (/^[A-Za-z]$/.test(t)) {
      cmd = t;
      out.push(t);
      i += 1;
      continue;
    }
    const n = numsFor(cmd);
    const chunk = tokens.slice(i, i + n).map(Number);
    const rel = cmd === cmd.toLowerCase();
    if (!rel) {
      const u = cmd.toUpperCase();
      if (u === "H") chunk[0] += dx;
      else if (u === "V") chunk[0] += dy;
      else if (u === "A") {
        chunk[5] += dx;
        chunk[6] += dy;
      } else {
        for (let k = 0; k < chunk.length; k += 2) {
          chunk[k] += dx;
          chunk[k + 1] += dy;
        }
      }
    }
    out.push(...chunk.map((v) => String(Math.round(v * 1000) / 1000)));
    i += n;
  }
  return out.join(" ");
}

function reId(el: Element) {
  el.id = newId(el.type || "el");
  if (Array.isArray(el.elements)) {
    for (const child of el.elements as Element[]) reId(child);
  }
}

export function applyCommand(doc: Doc, cmd: Command): Doc {
  const next = cloneDoc(doc);
  if (cmd.op === "replace") return assignIds(cmd.doc);
  if (cmd.op === "addPage") {
    next.pages.push({ size: "A4", id: newId("page"), elements: [] });
    return next;
  }
  if (cmd.op === "removePage") {
    if (next.pages.length > 1) next.pages.splice(cmd.index, 1);
    return next;
  }
  if (cmd.op === "add") {
    const page = next.pages[cmd.page];
    if (page) page.elements.push(JSON.parse(JSON.stringify(cmd.element)));
    return next;
  }
  if (cmd.op === "move") {
    for (const id of cmd.ids) {
      const found = findElement(next, id);
      if (found) shiftElement(found.el, cmd.dx, cmd.dy);
    }
    return next;
  }
  if (cmd.op === "delete") {
    const ids = new Set(cmd.ids);
    const strip = (list: Element[]): Element[] =>
      list.filter((el) => !ids.has(el.id || "")).map((el) => {
        if (Array.isArray(el.elements)) (el as Element).elements = strip(el.elements as Element[]);
        return el;
      });
    for (const page of next.pages) page.elements = strip(page.elements);
    return next;
  }
  if (cmd.op === "restore") {
    const items = [...cmd.items].sort((a, b) => a.index - b.index);
    for (const item of items) {
      const copy = JSON.parse(JSON.stringify(item.element)) as Element;
      if (item.parent) {
        const parent = findElement(next, item.parent);
        if (!parent) continue;
        const kids = Array.isArray(parent.el.elements) ? (parent.el.elements as Element[]) : [];
        kids.splice(Math.min(item.index, kids.length), 0, copy);
        parent.el.elements = kids;
      } else {
        const page = next.pages[item.page];
        if (!page) continue;
        page.elements.splice(Math.min(item.index, page.elements.length), 0, copy);
      }
    }
    return next;
  }
  if (cmd.op === "duplicate") {
    for (const id of cmd.ids) {
      const found = findElement(next, id);
      if (!found) continue;
      const copy = JSON.parse(JSON.stringify(found.el)) as Element;
      reId(copy);
      shiftElement(copy, 12, 12);
      found.list.splice(found.index + 1, 0, copy);
    }
    return next;
  }
  if (cmd.op === "group") {
    if (cmd.ids.length < 2 && !cmd.groupId) return next;
    const first = findElement(next, cmd.ids[0]);
    if (!first) return next;
    const list = first.list;
    const picked: Element[] = [];
    const remain: Element[] = [];
    for (const el of list) {
      if (cmd.ids.includes(el.id || "")) picked.push(el);
      else remain.push(el);
    }
    if (picked.length < 1 || (picked.length < 2 && !cmd.groupId)) return next;
    const group: Element = { type: "group", id: cmd.groupId || newId("group") };
    group.elements = picked;
    const at = Math.min(...picked.map((el) => list.indexOf(el)));
    remain.splice(at, 0, group);
    // replace the list contents
    list.splice(0, list.length, ...remain);
    return next;
  }
  if (cmd.op === "ungroup") {
    const found = findElement(next, cmd.id);
    if (!found || found.el.type !== "group") return next;
    const kids = (found.el.elements as Element[]) || [];
    found.list.splice(found.index, 1, ...kids);
    return next;
  }
  if (cmd.op === "reorder") {
    const found = findElement(next, cmd.id);
    if (!found) return next;
    const { list, index } = found;
    const [el] = list.splice(index, 1);
    let to = index;
    if (cmd.dir === "front") to = list.length;
    else if (cmd.dir === "back") to = 0;
    else if (cmd.dir === "forward") to = Math.min(list.length, index + 1);
    else to = Math.max(0, index - 1);
    list.splice(to, 0, el);
    return next;
  }
  if (cmd.op === "place") {
    const found = findElement(next, cmd.id);
    if (!found) return next;
    const { list, index } = found;
    const [el] = list.splice(index, 1);
    list.splice(Math.max(0, Math.min(cmd.index, list.length)), 0, el);
    return next;
  }
  const found = findElement(next, "id" in cmd ? cmd.id : "");
  if (!found) return next;
  if (cmd.op === "patch") {
    Object.assign(found.el, cmd.patch);
    return next;
  }
  if (cmd.op === "resize") {
    const el = found.el;
    if (el.type === "line") {
      el.x1 = cmd.x;
      el.y1 = cmd.y;
      el.x2 = cmd.x + cmd.w;
      el.y2 = cmd.y + cmd.h;
    } else if (el.type === "star") {
      el.cx = cmd.x + cmd.w / 2;
      el.cy = cmd.y + cmd.h / 2;
      el.r = Math.max(cmd.w, cmd.h) / 2;
    } else if (el.type === "text") {
      el.x = cmd.x;
      el.y = cmd.y;
      el.max_width = cmd.w;
    } else {
      el.x = cmd.x;
      el.y = cmd.y;
      el.w = cmd.w;
      el.h = cmd.h;
    }
    return next;
  }
  if (cmd.op === "rotate") {
    const prev = (found.el.transform && typeof found.el.transform === "object" && !Array.isArray(found.el.transform))
      ? (found.el.transform as Record<string, Json>)
      : {};
    found.el.transform = {
      ...prev,
      rotate: cmd.rotate,
      origin_x: cmd.origin_x,
      origin_y: cmd.origin_y,
    };
    return next;
  }
  return next;
}

function pageIndexOf(doc: Doc, id: string): number {
  for (let i = 0; i < doc.pages.length; i++) {
    const walk = (list: Element[]): boolean => {
      for (const el of list) {
        if (el.id === id) return true;
        if (Array.isArray(el.elements) && walk(el.elements as Element[])) return true;
      }
      return false;
    };
    if (walk(doc.pages[i].elements)) return i;
  }
  return 0;
}

function removedItems(before: Doc, ids: string[]): { page: number; parent: string | null; index: number; element: Element }[] {
  const want = new Set(ids);
  const items: { page: number; parent: string | null; index: number; element: Element }[] = [];
  const walk = (list: Element[], page: number, parent: string | null) => {
    list.forEach((el, index) => {
      if (want.has(el.id || "")) {
        items.push({ page, parent, index, element: JSON.parse(JSON.stringify(el)) as Element });
        return;
      }
      if (Array.isArray(el.elements)) walk(el.elements as Element[], page, el.id || null);
    });
  };
  before.pages.forEach((page, i) => walk(page.elements, i, null));
  return items;
}

function previousPatch(el: Element, patch: Record<string, Json>): Record<string, Json> {
  const prev: Record<string, Json> = {};
  for (const key of Object.keys(patch)) {
    prev[key] = (el[key] === undefined ? null : el[key]) as Json;
  }
  return prev;
}

export function invertCommand(before: Doc, cmd: Command, after?: Doc): Command {
  if (cmd.op === "move") return { op: "move", ids: cmd.ids, dx: -cmd.dx, dy: -cmd.dy };
  if (cmd.op === "replace") return { op: "replace", doc: cloneDoc(before) };
  if (cmd.op === "addPage") return { op: "removePage", index: before.pages.length };
  if (cmd.op === "removePage") {
    const page = before.pages[cmd.index];
    if (!page) return { op: "replace", doc: cloneDoc(before) };
    return { op: "replace", doc: cloneDoc(before) };
  }
  if (cmd.op === "add") return { op: "delete", ids: [cmd.element.id || ""] };
  if (cmd.op === "delete") return { op: "restore", items: removedItems(before, cmd.ids) };
  if (cmd.op === "restore") {
    const ids = cmd.items.map((item) => item.element.id || "").filter(Boolean);
    return { op: "delete", ids };
  }
  if (cmd.op === "duplicate") {
    const created: string[] = [];
    if (after) {
      for (const id of cmd.ids) {
        const was = findElement(before, id);
        const now = findElement(after, id);
        if (!was || !now) continue;
        const copy = now.list[now.index + 1];
        if (copy?.id && !findElement(before, copy.id)) created.push(copy.id);
      }
    }
    return { op: "delete", ids: created };
  }
  if (cmd.op === "group") {
    const groupId = cmd.groupId || (after ? findElement(after, cmd.ids[0])?.parent?.id : "") || "";
    return { op: "ungroup", id: groupId };
  }
  if (cmd.op === "ungroup") {
    const found = findElement(before, cmd.id);
    const kids = found && Array.isArray(found.el.elements) ? (found.el.elements as Element[]) : [];
    return { op: "group", ids: kids.map((el) => el.id || "").filter(Boolean), groupId: cmd.id };
  }
  if (cmd.op === "reorder" || cmd.op === "place") {
    const found = findElement(before, cmd.id);
    return { op: "place", id: cmd.id, index: found ? found.index : 0 };
  }
  if (cmd.op === "patch") {
    const found = findElement(before, cmd.id);
    if (!found) return { op: "patch", id: cmd.id, patch: {} };
    return { op: "patch", id: cmd.id, patch: previousPatch(found.el, cmd.patch) };
  }
  if (cmd.op === "resize") {
    const found = findElement(before, cmd.id);
    if (!found) return cmd;
    const el = found.el;
    if (el.type === "line") {
      const x1 = Number(el.x1 ?? 0), y1 = Number(el.y1 ?? 0), x2 = Number(el.x2 ?? 0), y2 = Number(el.y2 ?? 0);
      return { op: "resize", id: cmd.id, x: Math.min(x1, x2), y: Math.min(y1, y2), w: Math.abs(x2 - x1), h: Math.abs(y2 - y1) };
    }
    if (el.type === "star") {
      const r = Number(el.r ?? 0);
      return { op: "resize", id: cmd.id, x: Number(el.cx ?? 0) - r, y: Number(el.cy ?? 0) - r, w: r * 2, h: r * 2 };
    }
    if (el.type === "text") {
      return { op: "resize", id: cmd.id, x: Number(el.x ?? 0), y: Number(el.y ?? 0), w: Number(el.max_width ?? el.width ?? 0), h: Number(el.font_size ?? 12) };
    }
    return { op: "resize", id: cmd.id, x: Number(el.x ?? 0), y: Number(el.y ?? 0), w: Number(el.w ?? el.width ?? 0), h: Number(el.h ?? el.height ?? 0) };
  }
  if (cmd.op === "rotate") {
    const found = findElement(before, cmd.id);
    const prev = found?.el.transform && typeof found.el.transform === "object" && !Array.isArray(found.el.transform)
      ? (found.el.transform as Record<string, Json>)
      : {};
    return {
      op: "rotate",
      id: cmd.id,
      rotate: Number(prev.rotate ?? 0),
      origin_x: Number(prev.origin_x ?? cmd.origin_x),
      origin_y: Number(prev.origin_y ?? cmd.origin_y),
    };
  }
  return { op: "replace", doc: cloneDoc(before) };
}

export function pageOf(doc: Doc, id: string): number {
  return pageIndexOf(doc, id);
}

export class Editor {
  doc: Doc;
  selection: string[] = [];
  past: { cmd: Command; inverse: Command }[] = [];
  future: { cmd: Command; inverse: Command }[] = [];
  page = 0;
  zoom = 1;
  panX = 0;
  panY = 0;
  mentionTriggers = [
    { trigger: "@", kind: "person" },
    { trigger: "#", kind: "tag" },
    { trigger: "{{", kind: "field" },
  ];
  mentionProvider: ((query: string, kind: string) => { id: string; label: string; kind: string; meta?: string; icon?: string }[] | Promise<{ id: string; label: string; kind: string; meta?: string; icon?: string }[]>) | null = null;
  mentionHooks: MentionHooks = {};
  selectionPolicy: SelectionPolicy = {};
  constraints: ConstraintPolicy = {};
  actions = new ActionRegistry();
  renderers = new RendererRegistry();
  bounds: Bounds[] = [];

  constructor(doc: Doc) {
    this.doc = assignIds(doc);
  }

  use(plugin: Plugin) {
    plugin.setup({
      actions: this.actions,
      renderers: this.renderers,
      mentionHooks: this.mentionHooks,
      selectionPolicy: this.selectionPolicy,
      constraints: this.constraints,
    });
  }

  dispatch(cmd: Command) {
    const guarded = guardCommand(this.doc, cmd, this.constraints, this.bounds);
    if (!guarded) return false;
    const before = this.doc;
    const next = applyCommand(before, guarded);
    const inverse = invertCommand(before, guarded, next);
    this.doc = next;
    this.past.push({ cmd: guarded, inverse });
    this.future = [];
    this.selection = this.selection.filter((id) => findElement(this.doc, id));
    return true;
  }

  undo() {
    const item = this.past.pop();
    if (!item) return;
    this.doc = applyCommand(this.doc, item.inverse);
    this.future.push(item);
  }

  redo() {
    const item = this.future.pop();
    if (!item) return;
    this.doc = applyCommand(this.doc, item.cmd);
    this.past.push(item);
  }

  select(ids: string[], additive = false) {
    const deep = this.selectionPolicy.deepSelect !== false;
    const resolved = ids
      .map((id) => resolveSelectionId(this.doc, id, deep))
      .filter((id) => canSelectElement(this.doc, id, this.selectionPolicy));
    const next = this.selectionPolicy.filter ? this.selectionPolicy.filter(resolved) : resolved;
    if (!additive) this.selection = [...next];
    else {
      for (const id of next) {
        if (this.selection.includes(id)) this.selection = this.selection.filter((x) => x !== id);
        else this.selection.push(id);
      }
    }
    this.selectionPolicy.onSelectionChange?.(this.selection.slice());
  }

  clearSelection() {
    this.selection = [];
    this.selectionPolicy.onSelectionChange?.([]);
  }

  selected(): string[] {
    return this.selection.slice();
  }

  selectAll() {
    const ids: string[] = [];
    const walk = (list: Element[]) => {
      for (const el of list) {
        if (el.id) ids.push(el.id);
        if (Array.isArray(el.elements)) walk(el.elements as Element[]);
      }
    };
    const page = this.doc.pages[this.page];
    if (page) walk(page.elements);
    this.select(ids);
  }

  handles(box: Bounds) {
    return selectionHandles(this.selectionPolicy, this.selection, box);
  }

  noteMentionInsert(mention: { kind: string; id: string; label: string; elementId: string }) {
    return this.mentionHooks.onMentionInsert?.(mention);
  }

  noteMentionRemove(mention: { kind: string; id: string; label: string; elementId: string }) {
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
  let x1 = Infinity, y1 = Infinity, x2 = -Infinity, y2 = -Infinity;
  for (const b of boxes) {
    x1 = Math.min(x1, b.x);
    y1 = Math.min(y1, b.y);
    x2 = Math.max(x2, b.x + b.w);
    y2 = Math.max(y2, b.y + b.h);
  }
  return { id: "selection", x: x1, y: y1, w: x2 - x1, h: y2 - y1 };
}
