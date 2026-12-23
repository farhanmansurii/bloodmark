/**
 * Draws pages while people drag things over them.
 *
 * The engine draws each element once and again only when it changes: the paper, then what stands on every page, then
 * the page. It never sees the photos: they are decoded once by the browser and laid into the frame that the engine draws for them.
 */

import { readPicture, type Engine, type Files, type Picture, type TableParts } from "@bloodmark/core";
import type { Doc, Element, Page } from "@bloodmark/editor";
import { decode, isDrawing, type Photo } from "./files.ts";
import { around, corners, inside, inverse, map, matrixOf, number, pathBox, photoPlace, STILL, times, type Matrix, type Point, type Rect } from "./geometry.ts";
import { countsOf, written, type Count } from "./pages/numbers.ts";
import { heightOf, layOut, lettersIn, paragraphsOf, widthOf, type Printed } from "./words.ts";

type Op = Picture["pages"][number]["ops"][number];
type Box = Rect & { printed?: Printed[] };
type Ink = { ops: Op[]; gradients: Picture["gradients"]; bitmaps: Picture["bitmaps"]; bad?: boolean; box?: Box };
/** The same element is another drawing on a page of another size, so `key` counts the page too. */
type Leaf = { el: Element; m: Matrix; json: string; key: string; ink: Ink; hidden: boolean };

export type Frame = Rect & {
  el: Element;
  /** Maps the own points of the element to the page. */
  m: Matrix;
  /** The same for the group around it. */
  up: Matrix;
  group: string | null;
  /** It stands on every page. */
  every: boolean;
  /** Left out of the print, by itself or with the group around it. */
  hidden: boolean;
  /** The printed part, upright, on the page. */
  ink: Rect;
  /** What the engine printed of a text. */
  printed?: Printed[];
};
export type Drawn = { w: number; h: number; picture: Picture; frames: Map<string, Frame>; leaves: Leaf[] };
/** A page without its elements. `look` stands in front of the elements for the engine. It has only the size, because the engine would lay the paper over what lies below an element. */
type Sheet = { w: number; h: number; look: string; paper: Ink };

const SAVE = 10, RESTORE = 11, CLIP = 12, FILL = 13, STROKE = 14, IMAGE = 8, TEXT = 9;
/** One grey pixel. It stands in for a photo when the engine draws the frame. */
const PIXEL = "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAIAAACQd1PeAAAADElEQVR42mN48vwVAAVoArbYBLGnAAAAAElFTkSuQmCC";
const BLANK: Ink = { ops: [], gradients: [], bitmaps: [], bad: true };
const NO_LOOK = '{"elements":[';

export const isGroup = (el: Element) => Array.isArray(el.elements);
export const kidsOf = (el: Element) => (Array.isArray(el.elements) ? (el.elements as Element[]) : []);

/** Keeps what was used lately. */
class Memory<T> {
  #room: number;
  #now = new Map<string, T>();
  #before = new Map<string, T>();
  constructor(room: number) { this.#room = room; }
  get(key: string): T | undefined {
    const found = this.#now.get(key) ?? this.#before.get(key);
    if (found) this.set(key, found);
    return found;
  }
  set(key: string, value: T) {
    if (this.#now.size >= this.#room && !this.#now.has(key)) {
      this.#before = this.#now;
      this.#now = new Map();
    }
    this.#now.set(key, value);
  }
}

/** What the engine drew for one page of a picture, with its own lists of gradients and bitmaps. */
function inkOf(picture: Picture, page: number): Ink {
  const gradients: Ink["gradients"] = [];
  const bitmaps: Ink["bitmaps"] = [];
  const ops = picture.pages[page].ops.map((op) => {
    if (op.gradient) return { ...op, gradient: gradients.push(picture.gradients[op.gradient - 1]) };
    return op.kind === IMAGE ? { ...op, image: bitmaps.push(picture.bitmaps[op.image]) - 1 } : op;
  });
  return { ops, gradients, bitmaps };
}

/** Lays a photo into the frame that the engine drew. */
function photoInk(ink: Ink, el: Element, photo: Photo | undefined): Ink {
  const bitmaps = photo ? [photo.canvas] : [];
  const ops = ink.ops.flatMap((op): Op[] => {
    if (op.kind !== IMAGE) return [op];
    // The unit square of the frame, with y up.
    const at = (x: number, y: number) => [op.m[4] + op.m[0] * x + op.m[2] * y, op.m[5] + op.m[1] * x + op.m[3] * y];
    const frame = [[0, 0], [1, 0], [1, 1], [0, 1]].map(([x, y], i) => ({ kind: i ? 2 : 1, p: at(x, y) }));
    const path = [...frame, { kind: 4, p: [] }];
    if (!photo) return [{ ...op, kind: FILL, color: "#e4e7ea", path }];
    const { x, y, w, h } = photoPlace(el.fit, photo, { w: number(el.w, number(el.width)), h: number(el.h, number(el.height)) }, el.focus);
    const [e, f] = at(x, 1 - y - h);
    const image = { ...op, image: 0, m: [op.m[0] * w, op.m[1] * w, op.m[2] * h, op.m[3] * h, e, f] };
    return el.fit === "cover" ? [{ ...op, kind: SAVE }, { ...op, kind: CLIP, path }, image, { ...op, kind: RESTORE }] : [image];
  });
  return { ...ink, ops, bitmaps };
}

function merge(inks: Ink[], w: number, h: number): Picture {
  const ops: Op[] = [];
  const gradients: Ink["gradients"] = [];
  const bitmaps: Ink["bitmaps"] = [];
  for (const ink of inks) {
    const [g, b] = [gradients.length, bitmaps.length];
    for (const op of ink.ops) {
      if (op.gradient && g) ops.push({ ...op, gradient: op.gradient + g });
      else ops.push(op.kind === IMAGE && b ? { ...op, image: op.image + b } : op);
    }
    gradients.push(...ink.gradients);
    bitmaps.push(...ink.bitmaps);
  }
  return { pages: [{ w, h, ops }], gradients, bitmaps };
}

/** Only some of the elements, on no paper. */
export function pictureOf({ frames, leaves, w, h }: Drawn, ids: string[]): Picture {
  const isIn = (id: string | null): boolean => id !== null && (ids.includes(id) || isIn(frames.get(id)!.group));
  return merge(leaves.filter(({ el, hidden }) => !hidden && isIn(el.id!)).map((leaf) => leaf.ink), w, h);
}

/** The letters of a font file are shapes, which know what words they are. */
const isWords = (op: Op) => (op.kind === TEXT || op.kind === FILL) && op.text !== "";
/** The printed lines of a text, in its own points. So they can also lie on the page in another direction. */
const linesOf = ({ ink: { ops }, m }: Leaf, h: number): Rect[] => {
  const back = inverse(m);
  return ops.filter(isWords).map((op) => {
    const { x, y } = map(back, { x: op.x, y: h - op.y });
    return { x, y: y - op.size * 0.8, w: op.w, h: op.size * 1.05 };
  });
};

/** What the engine printed in one part of an element, such as a cell. The box and the places count in the own points of the element. */
export function printedIn({ leaves, h }: Drawn, { el, m }: Frame, box: Rect): Printed[] {
  const own = times(inverse(m), [1, 0, 0, -1, 0, h]);
  return leaves.find((leaf) => leaf.el === el)!.ink.ops.filter(isWords).flatMap((op) => {
    const at = map(own, op);
    return inside(box, at) ? [{ x: at.x - box.x, low: at.y - box.y, letters: lettersIn(op.text) }] : [];
  });
}

/** The box that people pull at, in the element's own points. */
function boxOf(el: Element, ops: Op[], m: Matrix, h: number): Box {
  const [x, y] = [number(el.x), number(el.y)];
  const own = times(inverse(m), [1, 0, 0, -1, 0, h]);
  const paths = () => ops.filter((op) => op.kind === FILL || op.kind === STROKE).map((op) => op.path);
  if (el.type === "text") {
    const pieces = ops.filter(isWords).map((op) => ({ ...map(own, op), w: op.w, letters: lettersIn(op.text) }));
    const right = Math.max(x, ...pieces.map((piece) => piece.x + piece.w));
    const printed = pieces.map((piece) => ({ x: piece.x - x, low: piece.y - y, letters: piece.letters }));
    return { x, y, w: widthOf(el) || right - x, h: heightOf(layOut(el, paragraphsOf(el), printed)), printed };
  }
  if (el.type === "line") return around([{ x: number(el.x1, x), y: number(el.y1, y) }, { x: number(el.x2), y: number(el.y2) }]);
  if (el.type === "star") return { x: number(el.cx) - number(el.r, 20), y: number(el.cy) - number(el.r, 20), w: 2 * number(el.r, 20), h: 2 * number(el.r, 20) };
  if (el.type === "path" || el.type === "polygon") return pathBox(paths(), own) ?? { x, y, w: 0, h: 0 };
  const [wide, high] = [number(el.w, number(el.width)), number(el.h, number(el.height))];
  return { x, y, w: wide, h: high || (el.type === "table" ? pathBox(paths(), own)?.h ?? 0 : el.type === "qr" ? wide : 0) };
}

export class Painter {
  photos = new Map<string, Photo | null>();
  #engine: Engine;
  #onPhoto: () => void;
  #wanted = new Set<string>();
  #inks = new Memory<Ink>(1500);
  #pages = new Memory<Drawn>(60);
  #parts = new Memory<TableParts>(200);
  #sheets = new Memory<Sheet>(200);
  #ruler = document.createElement("canvas").getContext("2d")!;

  /** `onPhoto` runs when a photo is ready, so the page can be drawn again. */
  constructor(engine: Engine, onPhoto: () => void) {
    this.#engine = engine;
    this.#onPhoto = onPhoto;
  }

  /** Decodes the photos that a document needs. */
  async load(files: Files): Promise<void> {
    const names = Object.keys(files).filter((name) => files[name].startsWith("data:image/") && !isDrawing(files[name]) && !this.#wanted.has(name));
    if (!names.length) return;
    await Promise.all(names.map(async (name) => {
      this.#wanted.add(name);
      this.photos.set(name, await decode(files[name]).catch(() => null));
    }));
    this.#onPhoto();
  }
  forget() {
    this.photos.clear();
    this.#wanted.clear();
    this.#pages = new Memory(60);
    this.#inks = new Memory(1500);
    this.#parts = new Memory(200);
  }

  /** The element as the engine gets it: alone, inside copies of the groups around it, and with the numbers of its page. A hidden one too, because its frame still shows where it is. */
  #json(el: Element, groups: Element[], files: Files, count: Count): string {
    const { id, locked, selectable, hidden, name, meta, ...look } = el;
    let only: Record<string, unknown> = look;
    if (el.type === "image") {
      const { src, fit, focus, ...frame } = look;
      const uri = files[src as string];
      only = uri && isDrawing(uri) ? { ...look, data: uri } : { ...frame, data: PIXEL };
    }
    return written(JSON.stringify(groups.reduceRight((inner, { id: _, elements, hidden, name, meta, ...group }) => ({ ...group, elements: [inner] }), only as object)), count);
  }

  /** A document with these elements only, each on a page of its own, and the fonts that they need. */
  #only({ pages, every_page, assets, font_files, ...root }: Doc, look: string, files: Files, elements: string[]): [string, Files | undefined] {
    const list = elements.join();
    const fonts = ((font_files ?? []) as { name: string; src?: string }[]).filter((font) => list.includes(JSON.stringify(font.name)));
    const start = JSON.stringify({ ...root, kind: "document", ...(fonts.length ? { font_files: fonts } : {}) }).slice(0, -1);
    return [`${start},"pages":[${elements.map((json) => `${look}${json}]}`)}]}`, fonts.length ? Object.fromEntries(fonts.map((font) => [font.src, files[font.src!]])) : undefined];
  }
  #draw(doc: Doc, look: string, files: Files, leaves: Leaf[]) {
    const render = (some: Leaf[]) => {
      const picture = readPicture(this.#engine.render(...this.#only(doc, look, files, some.map((leaf) => leaf.json))));
      if (picture.pages.length !== some.length) throw new Error("An element goes over the end of its page.");
      return picture;
    };
    try {
      const picture = render(leaves);
      leaves.forEach((leaf, i) => this.#inks.set(leaf.key, inkOf(picture, i)));
    } catch {
      // One element stops them all. Draw them one by one, so only that one stays out.
      for (const leaf of leaves) {
        try {
          this.#inks.set(leaf.key, inkOf(render([leaf]), 0));
        } catch {
          this.#inks.set(leaf.key, BLANK);
        }
      }
    }
  }

  /** The rows make the height of a table, also the ones that print no line. */
  #highOf(doc: Doc, el: Element, files: Files): number | undefined {
    const { y } = this.parts(doc, el, files) ?? {};
    return y && y.at(-1)! - y[0];
  }
  /** Where the lines between the cells of a table stand, in its own points. */
  parts(doc: Doc, el: Element, files: Files): TableParts | null {
    const { transform, matrix, h, ...own } = el;
    const json = this.#json(own as Element, [], files, { page: 1, pages: 1 });
    let parts = this.#parts.get(json) ?? null;
    if (!parts) {
      const [only, fonts] = this.#only(doc, NO_LOOK, files, [json]);
      try { parts = this.#engine.parts(only, "p0.0", fonts); } catch { return null; }
      if (parts) this.#parts.set(json, parts);
    }
    return parts;
  }

  /** The size of a page and its paper. One that the engine cannot read is a white A4 page. */
  sheet({ size, landscape, fill }: Page): Sheet {
    const json = JSON.stringify({ size, landscape, fill, elements: [] });
    let sheet = this.#sheets.get(json);
    if (!sheet) {
      const read = (page: string, look: string): Sheet => {
        const picture = readPicture(this.#engine.render(`{"version":1,"kind":"document","pages":[${page}]}`));
        const [{ w, h }] = picture.pages;
        return { w, h, look, paper: inkOf(picture, 0) };
      };
      try { sheet = read(json, JSON.stringify({ size, landscape, elements: [] }).slice(0, -2)); } catch { sheet = read(`${NO_LOOK}]}`, NO_LOOK); }
      this.#sheets.set(json, sheet);
    }
    return sheet;
  }

  /** One page, ready for `paintPage`. `hide` leaves out the text that people type in right now. */
  page(doc: Doc, index: number, files: Files, hide: string | null = null): Drawn {
    const page = doc.pages[index];
    const count = countsOf(doc.pages)[index];
    const every = page.plain ? [] : doc.every_page?.elements ?? [];
    // The words that people type in are not in the drawing, so it stays the same with every letter.
    const key = `${this.photos.size} ${hide} ${written(JSON.stringify([page, every], hide ? (_, value) => (value?.id === hide ? hide : value) : undefined), count)}`;
    const known = this.#pages.get(key);
    if (known) return known;

    const { w, h, look, paper } = this.sheet(page);

    const leaves: Leaf[] = [];
    const collect = (list: Element[], up: Matrix, groups: Element[], away = false) => {
      for (const el of list) {
        const m = times(up, matrixOf(el));
        const hidden = away || el.hidden === true;
        if (isGroup(el)) collect(kidsOf(el), m, [...groups, el], hidden);
        else {
          const json = this.#json(el, groups, files, count);
          leaves.push({ el, m, json, key: look + json, ink: BLANK, hidden });
        }
      }
    };
    collect(every, STILL, []);
    collect(page.elements, STILL, []);
    const missing = leaves.filter((leaf) => !this.#inks.get(leaf.key));
    if (missing.length) this.#draw(doc, look, files, missing);
    for (const leaf of leaves) {
      const ink = this.#inks.get(leaf.key) ?? BLANK;
      const uri = leaf.el.type === "image" ? files[leaf.el.src as string] : "";
      leaf.ink = leaf.el.type === "image" && !(uri && isDrawing(uri)) ? photoInk(ink, leaf.el, this.photos.get(leaf.el.src as string) ?? undefined) : ink;
    }

    const frames = new Map<string, Frame>();
    let next = 0;
    const place = (list: Element[], up: Matrix, group: string | null, every: boolean, away = false): Frame[] => list.map((el) => {
      const m = times(up, matrixOf(el));
      const hidden = away || el.hidden === true;
      let box: Box = { x: 0, y: 0, w: 0, h: 0 };
      let ink: Rect | null = null;
      if (isGroup(el)) {
        const kids = place(kidsOf(el), m, el.id!, every, hidden);
        if (kids.length) box = around(kids.flatMap((kid) => corners(kid, times(inverse(m), kid.m))));
      } else {
        const leaf = leaves[next++];
        const own = leaf.ink;
        const { ops } = own;
        // The same drawing has the same box. Only the empty one stands for many elements.
        box = own.box ?? boxOf(el, ops, m, h);
        if (el.type === "table" && !own.box && !own.bad) box.h = this.#highOf(doc, el, files) ?? box.h;
        if (!own.bad) own.box = box;
        const lines = el.type === "text" ? linesOf(leaf, h) : [];
        if (lines.length) ink = around(lines.flatMap((line) => corners(line, m)));
      }
      const frame = { ...box, el, m, up, group, every, hidden, ink: ink ?? around(corners(box, m)) };
      frames.set(el.id!, frame);
      return frame;
    });
    place(every, STILL, null, true);
    place(page.elements, STILL, null, false);

    const drawn = { w, h, frames, leaves, picture: merge([paper, ...leaves.filter((leaf) => !leaf.hidden && (!hide || leaf.el.id !== hide)).map((leaf) => leaf.ink)], w, h) };
    this.#pages.set(key, drawn);
    return drawn;
  }

  #touches(leaf: Leaf, frame: Frame, h: number, p: Point, slack: number): boolean {
    const { el, ink: { ops } } = leaf;
    if (el.type === "text" || el.type === "table") {
      const lines = linesOf(leaf, h);
      const own = map(inverse(leaf.m), p);
      return lines.some((line) => inside(line, own, slack)) || ((el.type === "table" || !lines.length) && inside(frame, own, slack));
    }
    const ctx = this.#ruler;
    const y = h - p.y;
    const trace = ({ path }: Op) => {
      const shape = new Path2D();
      for (const { kind, p: q } of path) {
        if (kind === 1) shape.moveTo(q[0], q[1]);
        else if (kind === 2) shape.lineTo(q[0], q[1]);
        else if (kind === 3) shape.bezierCurveTo(q[0], q[1], q[2], q[3], q[4], q[5]);
        else shape.closePath();
      }
      return shape;
    };
    const rule = (op: Op) => (op.rule === 1 ? "evenodd" as const : "nonzero" as const);
    for (const op of ops) {
      if (op.kind === CLIP && !ctx.isPointInPath(trace(op), p.x, y, rule(op))) return false;
      if (op.kind === FILL && ctx.isPointInPath(trace(op), p.x, y, rule(op))) return true;
      if (op.kind === STROKE) {
        ctx.lineWidth = op.stroke + 2 * slack;
        if (ctx.isPointInStroke(trace(op), p.x, y)) return true;
      }
      if (op.kind === IMAGE) {
        const q = map(inverse(op.m as Matrix), { x: p.x, y });
        if (q.x >= 0 && q.x <= 1 && q.y >= 0 && q.y <= 1) return true;
      }
    }
    return false;
  }

  /** The element under a point: what is printed there, then a box around empty space, then a background. */
  at({ w, h, frames, leaves }: Drawn, p: Point, slack: number): string | null {
    if (p.x < -slack || p.y < -slack || p.x > w + slack || p.y > h + slack) return null;
    const top = leaves.toReversed().filter(({ el, hidden }) => !hidden && el.selectable !== false);
    const isBackground = ({ el }: Leaf) => frames.get(el.id!)!.w * frames.get(el.id!)!.h > w * h * 0.9;
    const front = top.filter((leaf) => !isBackground(leaf));
    const found = front.find((leaf) => this.#touches(leaf, frames.get(leaf.el.id!)!, h, p, slack / 4))
      ?? front.find((leaf) => this.#touches(leaf, frames.get(leaf.el.id!)!, h, p, slack))
      ?? front.find(({ el, m }) => inside(frames.get(el.id!)!, map(inverse(m), p)))
      ?? top.find((leaf) => isBackground(leaf) && this.#touches(leaf, frames.get(leaf.el.id!)!, h, p, 0));
    return found?.el.id ?? null;
  }
  /** Everything at a point, the top one first. */
  under({ h, frames, leaves }: Drawn, p: Point, slack: number): string[] {
    const isAt = (leaf: Leaf) => {
      const frame = frames.get(leaf.el.id!)!;
      return this.#touches(leaf, frame, h, p, slack) || (!leaf.ink.ops.some((op) => op.kind === FILL) && inside(frame, map(inverse(leaf.m), p)));
    };
    return leaves.toReversed().flatMap((leaf) => (!leaf.hidden && leaf.el.selectable !== false && isAt(leaf) ? [leaf.el.id!] : []));
  }
}
