/** Boxes and matrices on a page. Points from the top left with y down, as in the document. */

import type { Element } from "@bloodmark/editor";

export type Point = { x: number; y: number };
export type Rect = Point & { w: number; h: number };
/** The same six numbers as CSS `matrix()`. */
export type Matrix = [number, number, number, number, number, number];
export type Handle = "nw" | "n" | "ne" | "e" | "se" | "s" | "sw" | "w";
export type Edge = "left" | "center" | "right" | "top" | "middle" | "bottom";

export const between = (value: number, low: number, high: number) => Math.min(high, Math.max(low, value));
/** Two decimals are finer than any printer. */
export const round = (value: number, digits = 2) => Math.round(value * 10 ** digits) / 10 ** digits;
/** Points in one millimetre. */
export const MM = 72 / 25.4;
export const number = (value: unknown, other = 0) => (typeof value === "number" && Number.isFinite(value) ? value : other);

export const STILL: Matrix = [1, 0, 0, 1, 0, 0];
export const times = ([a, b, c, d, e, f]: Matrix, [g, h, i, j, k, l]: Matrix): Matrix =>
  [a * g + c * h, b * g + d * h, a * i + c * j, b * i + d * j, a * k + c * l + e, b * k + d * l + f];
export const map = ([a, b, c, d, e, f]: Matrix, { x, y }: Point): Point => ({ x: a * x + c * y + e, y: b * x + d * y + f });
export function inverse([a, b, c, d, e, f]: Matrix): Matrix {
  const det = a * d - b * c || 1e-9;
  return [d / det, -b / det, -c / det, a / det, (c * f - d * e) / det, (b * e - a * f) / det];
}
/** The turn in degrees, clockwise. */
export const angleOf = ([a, b]: Matrix) => (Math.atan2(b, a) * 180) / Math.PI;

/** How the engine moves an element that has a `transform` or a `matrix`. */
export function matrixOf(el: Element): Matrix {
  let own = STILL;
  const t = el.transform;
  if (Array.isArray(t)) own = t as Matrix;
  else if (t && typeof t === "object") {
    const x = number(t.origin_x, number(el.x));
    const y = number(t.origin_y, number(el.y));
    const [sx, sy] = Array.isArray(t.scale) ? t.scale.map(Number) : [number(t.scale, 1), number(t.scale_y, number(t.scale, 1))];
    const angle = (number(t.rotate) * Math.PI) / 180;
    const [cos, sin] = [Math.cos(angle), Math.sin(angle)];
    own = times([cos, sin, -sin, cos, x + number(t.translate_x), y + number(t.translate_y)], [sx, 0, 0, sy, -sx * x, -sy * y]);
  }
  return Array.isArray(el.matrix) ? times(own, el.matrix as Matrix) : own;
}

export const center = ({ x, y, w, h }: Rect): Point => ({ x: x + w / 2, y: y + h / 2 });
export const inside = ({ x, y, w, h }: Rect, p: Point, slack = 0) => p.x >= x - slack && p.x <= x + w + slack && p.y >= y - slack && p.y <= y + h + slack;
export const meets = (a: Rect, b: Rect) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
export const corners = ({ x, y, w, h }: Rect, m: Matrix = STILL): Point[] =>
  [{ x, y }, { x: x + w, y }, { x: x + w, y: y + h }, { x, y: y + h }].map((p) => map(m, p));
/** The upright box around points. */
export function around(points: Point[]): Rect {
  const xs = points.map((p) => p.x);
  const ys = points.map((p) => p.y);
  const x = Math.min(...xs);
  const y = Math.min(...ys);
  return { x, y, w: Math.max(...xs) - x, h: Math.max(...ys) - y };
}
export const union = (boxes: Rect[]) => around(boxes.flatMap((box) => corners(box)));

/**
 * The box after someone pulls a handle. `keep` keeps the proportions.
 * With `least` the box stops at that size, without it the box can be pulled through itself.
 */
export function pull(box: Rect, handle: Handle, dx: number, dy: number, keep = false, least = 0): Rect {
  const across = handle.includes("e") ? 1 : handle.includes("w") ? -1 : 0;
  const down = handle.includes("s") ? 1 : handle.includes("n") ? -1 : 0;
  let w = box.w + across * dx;
  let h = box.h + down * dy;
  if (least) w = Math.max(Math.min(least, box.w), w);
  if (least && down) h = Math.max(Math.min(least, box.h), h);
  if (keep && box.w && box.h) {
    const grow = Math.max(across ? Math.abs(w / box.w) : 0, down ? Math.abs(h / box.h) : 0);
    w = box.w * grow * (Math.sign(w) || 1);
    h = box.h * grow * (Math.sign(h) || 1);
  }
  const x = across > 0 ? box.x : across < 0 ? box.x + box.w - w : box.x + (box.w - w) / 2;
  const y = down > 0 ? box.y : down < 0 ? box.y + box.h - h : box.y + (box.h - h) / 2;
  return { x: Math.min(x, x + w), y: Math.min(y, y + h), w: Math.max(1, Math.abs(w)), h: Math.max(1, Math.abs(h)) };
}

/** Puts `part` in the place it has when the box `from` becomes `to`. */
export const carry = (part: Rect, from: Rect, to: Rect): Rect => {
  const sx = to.w / (from.w || 1);
  const sy = to.h / (from.h || 1);
  return { x: to.x + (part.x - from.x) * sx, y: to.y + (part.y - from.y) * sy, w: part.w * sx, h: part.h * sy };
};

/** How far each box moves so that all lie on one line of `all`. */
export function align(boxes: Rect[], edge: Edge, all = union(boxes)): Point[] {
  return boxes.map((box) => ({
    x: edge === "left" ? all.x - box.x : edge === "right" ? all.x + all.w - box.x - box.w : edge === "center" ? center(all).x - center(box).x : 0,
    y: edge === "top" ? all.y - box.y : edge === "bottom" ? all.y + all.h - box.y - box.h : edge === "middle" ? center(all).y - center(box).y : 0,
  }));
}

/** How far each box moves so that the gaps are equal. The first and the last one stay. */
export function spread(boxes: Rect[], axis: "x" | "y"): Point[] {
  const size = axis === "x" ? "w" : "h";
  const order = boxes.map((_, i) => i).sort((a, b) => boxes[a][axis] - boxes[b][axis]);
  const all = union(boxes);
  const gap = (all[size] - boxes.reduce((sum, box) => sum + box[size], 0)) / (boxes.length - 1);
  const moves = boxes.map(() => ({ x: 0, y: 0 }));
  let at = all[axis];
  for (const i of order) {
    moves[i][axis] = at - boxes[i][axis];
    at += boxes[i][size] + gap;
  }
  return moves;
}

type Step = { kind: number; p: number[] };
/** The box around a drawn path. `m` maps its points, `exact` also follows the curves instead of their control points. */
export function pathBox(paths: Step[][], m: Matrix, exact = true): Rect | null {
  const points: Point[] = [];
  for (const path of paths) {
    let from: Point = { x: 0, y: 0 };
    for (const { kind, p } of path) {
      if (kind === 4) continue;
      const to: Point[] = [];
      for (let i = 0; i < p.length; i += 2) to.push(map(m, { x: p[i], y: p[i + 1] }));
      if (kind === 3 && exact) {
        const [a, b, c] = to;
        for (let t = 1 / 16; t < 1; t += 1 / 16) {
          const s = 1 - t;
          const mix = (axis: "x" | "y") => s ** 3 * from[axis] + 3 * s * s * t * a[axis] + 3 * s * t * t * b[axis] + t ** 3 * c[axis];
          points.push({ x: mix("x"), y: mix("y") });
        }
        points.push(c);
      } else points.push(...to);
      from = to[to.length - 1];
    }
  }
  return points.length ? around(points) : null;
}

/** Where a photo lies in its frame, in shares of the frame from the top left. The same sums as in the engine. */
export function photoPlace(fit: unknown, photo: { w: number; h: number }, box: { w: number; h: number }, focus: unknown): Rect {
  const wide = photo.w / photo.h / (box.w / box.h || 1);
  if (fit === "contain") {
    const [w, h] = wide > 1 ? [1, 1 / wide] : [wide, 1];
    return { x: (1 - w) / 2, y: (1 - h) / 2, w, h };
  }
  if (fit === "cover") {
    const [fx, fy] = Array.isArray(focus) ? focus.map((share) => between(number(share, 0.5), 0, 1)) : [0.5, 0.5];
    const [w, h] = wide > 1 ? [wide, 1] : [1, 1 / wide];
    return { x: (1 - w) * fx, y: (1 - h) * fy, w, h };
  }
  if (fit === "none") return { x: 0, y: 0, w: photo.w / (box.w || 1), h: photo.h / (box.h || 1) };
  return { x: 0, y: 0, w: 1, h: 1 };
}

/** A line that two boxes share, from the start of the first one to the end of the last one. A `gap` is a space, with its size as a number. A `thin` one only leads to it. */
export type Line = { axis: "x" | "y"; at: number; from: number; to: number; gap?: boolean; thin?: boolean };

/**
 * Pulls a box to the nearest lines of others: sides to sides, middles to middles.
 * `own` says which lines of the box can move, as shares of its size.
 */
export function snap(box: Rect, others: Rect[], reach: number, own: { x: number[]; y: number[] } = { x: [0, 0.5, 1], y: [0, 0.5, 1] }): Point & { lines: Line[] } {
  const by: Point = { x: 0, y: 0 };
  const lines: Line[] = [];
  const pairs = (axis: "x" | "y", visit: (gap: number, at: number, other: Rect) => void) => {
    const size = axis === "x" ? "w" : "h";
    for (const other of others) for (const share of own[axis]) for (const side of share === 0.5 ? [0.5] : [0, 1]) {
      const at = other[axis] + other[size] * side;
      visit(at - box[axis] - box[size] * share, at, other);
    }
  };
  for (const axis of ["x", "y"] as const) {
    let least = reach;
    pairs(axis, (gap) => {
      if (Math.abs(gap) >= least) return;
      least = Math.abs(gap);
      by[axis] = gap;
    });
    if (least === reach) continue;
    const [side, long] = axis === "x" ? (["y", "h"] as const) : (["x", "w"] as const);
    pairs(axis, (gap, at, other) => {
      if (Math.abs(gap - by[axis]) > 0.01) return;
      const line = lines.find((one) => one.axis === axis && Math.abs(one.at - at) < 0.01) ?? lines[lines.push({ axis, at, from: box[side], to: box[side] + box[long] }) - 1];
      line.from = Math.min(line.from, other[side]);
      line.to = Math.max(line.to, other[side] + other[long]);
    });
  }
  return { ...by, lines };
}
