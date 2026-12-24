/** Makes a document that was read from a PDF easy to change by hand. It prints the same as before. */

import { handOver } from "../handoff.ts";

type Element = { type: string; [key: string]: unknown };
type Box = [left: number, top: number, right: number, bottom: number];
type Page = { size?: unknown; elements: Element[] };

const DRAWN = ["rect", "ellipse", "path", "line", "polygon"];
/** Parts of one drawing lie this close, in points. */
const NEAR = 3;

const around = (xs: number[], ys: number[]): Box | null => {
  const box: Box = [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)];
  return box.every(Number.isFinite) ? box : null;
};
/** Where a drawing lies. Null when that is not plain to see. */
function boxOf(el: Element): Box | null {
  const n = (key: string) => Number(el[key]);
  if (el.transform || el.matrix) return null;
  if (el.type === "rect" || el.type === "ellipse") return around([n("x"), n("x") + n("w")], [n("y"), n("y") + n("h")]);
  if (el.type === "line") return around([n("x1"), n("x2")], [n("y1"), n("y2")]);
  if (el.type === "polygon" && Array.isArray(el.points)) return around(el.points.map((point) => Number(point[0])), el.points.map((point) => Number(point[1])));
  // The reader writes only M, L, C and Z, so all numbers are pairs.
  if (el.type === "path" && !/[^MLCZ\d\s.,+-]/.test(String(el.d))) {
    const all = (String(el.d).match(/[-+]?[\d.]+/g) ?? []).map(Number);
    return around(all.filter((_, i) => i % 2 === 0), all.filter((_, i) => i % 2 === 1));
  }
  return null;
}
const touch = (a: Box, b: Box) => a[0] <= b[2] + NEAR && b[0] <= a[2] + NEAR && a[1] <= b[3] + NEAR && b[1] <= a[3] + NEAR;

/** What a page-size sheet of plain colour covers can never be seen, but people would click it. */
function uncovered(list: Element[], w: number, h: number): Element[] {
  const cover = list.findLastIndex((el) => {
    const box = el.type === "rect" && /^#[\da-f]{6}$/i.test(String(el.fill)) && !["opacity", "fill_opacity", "clip", "blend", "radius", "radii", "mask"].some((key) => key in el) && boxOf(el);
    return box && box[0] <= 0.5 && box[1] <= 0.5 && box[2] >= w - 0.5 && box[3] >= h - 0.5;
  });
  return cover > 0 ? list.slice(cover) : list;
}

/** Neighbours in the list that touch become one drawing. What lies apart does not overlap, so its order does not matter. */
function gathered(run: { el: Element; box: Box }[]): Element[] {
  const heads = run.map((_, i) => i);
  const head = (i: number): number => (heads[i] === i ? i : (heads[i] = head(heads[i])));
  run.forEach(({ box }, i) => { for (let k = 0; k < i; k++) if (touch(box, run[k].box)) heads[head(i)] = head(k); });
  const sets = new Map<number, Element[]>();
  run.forEach(({ el }, i) => sets.set(head(i), [...(sets.get(head(i)) ?? []), el]));
  return [...sets.values()].map((elements) => (elements.length > 1 ? { type: "group", name: "Drawing", elements } : elements[0]));
}

/** An illustration of 300 shapes becomes one group, and the texts and photos stay on their own. */
export function byHand<T extends object>(document: T): T {
  const pages = (document as { pages: Page[] }).pages.map((page) => {
    if (!Array.isArray(page.size)) return page;
    const [w, h] = page.size as number[], elements: Element[] = [];
    let run: { el: Element; box: Box }[] = [];
    const end = () => { elements.push(...gathered(run)); run = []; };
    for (const el of uncovered(page.elements, w, h)) {
      const box = DRAWN.includes(el.type) ? boxOf(el) : null;
      // A panel behind the texts is not a part of the drawing that lies on it.
      if (box && box[2] - box[0] < w * 0.9 && (box[2] - box[0]) * (box[3] - box[1]) < w * h * 0.2) run.push({ el, box });
      else { end(); elements.push(el); }
    }
    end();
    return { ...page, elements };
  });
  return { ...document, pages };
}

/** Opens the pages in the editor. */
export const editByHand = (name: string, document: object) =>
  handOver("bloodmark:handoff", { name, document: byHand(document), files: {}, notice: "This is a copy. Your PDF stays as it is until you export a new one." }, "editor.html");
