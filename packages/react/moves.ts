/** The commands that move, resize and turn elements. */

import { newId, type Command, type Element, type Json } from "@bloodmark/editor";
import { kidsOf, type Frame } from "./draw.ts";
import { keptOf } from "./insert/make.ts";
import { angleOf, around, between, carry, center, corners, inverse, map, matrixOf, number, round, times, type Handle, type Matrix, type Point, type Rect } from "./geometry.ts";

const TURN = ["rotate", "origin_x", "origin_y"];

/** True when nothing but a plain turn changes the element. Then it has sides of its own that people can pull. */
function hasSides({ transform, matrix }: Element): boolean {
  if (matrix) return false;
  return !transform || (typeof transform === "object" && !Array.isArray(transform) && Object.keys(transform).every((key) => TURN.includes(key)));
}

export const canTurn = (el: Element) => hasSides(el) && el.type !== "table";
/** A line that has its two ends for itself. */
export const isPlainLine = (el: Element) => el.type === "line" && !el.transform && !el.matrix;
export const endsOf = (el: Element): [Point, Point] => [{ x: number(el.x1, number(el.x)), y: number(el.y1, number(el.y)) }, { x: number(el.x2), y: number(el.y2) }];
export const endsTo = (el: Element, [a, b]: Point[]): Command => ({ op: "patch", id: el.id!, patch: { x1: round(a.x), y1: round(a.y), x2: round(b.x), y2: round(b.y), x: null, y: null } });
/** How far an element is turned in the space around it, in degrees. A line goes from its first end to its second. */
export function turnOf(el: Element): number {
  const [a, b] = endsOf(el);
  return isPlainLine(el) ? (Math.atan2(b.y - a.y, b.x - a.x) * 180) / Math.PI : angleOf(matrixOf(el));
}

/** The box that the handles hold, and how it lies on the page. */
export function gripOf(frame: Frame): { box: Rect; m: Matrix } {
  const { x, y, w, h, el, m, up } = frame;
  if (hasSides(el)) return { box: { x, y, w, h }, m };
  return { box: around(corners(frame, matrixOf(el))), m: up };
}

/** The same element with ids of its own, and free to move. */
export function fresh({ locked: _, ...el }: Element): Element {
  const twin = structuredClone(el) as Element;
  const name = (one: Element) => { one.id = newId(one.type); kidsOf(one).forEach(name); };
  name(twin);
  return twin;
}

export function moveBy(frames: Frame[], dx: number, dy: number): Command[] {
  const moves = new Map<string, Command & { op: "move" }>();
  for (const { el, up } of frames) {
    // In a turned group an element moves along the sides of that group.
    const [a, b, c, d] = inverse(up);
    const [x, y] = [round(a * dx + c * dy), round(b * dx + d * dy)];
    const same = moves.get(`${x} ${y}`);
    if (same) same.ids.push(el.id!);
    else if (x || y) moves.set(`${x} ${y}`, { op: "move", ids: [el.id!], dx: x, dy: y });
  }
  return [...moves.values()];
}

/** `to` is in the same space as the box of `gripOf`. */
export function sizeTo(frame: Frame, to: Rect): Command[] {
  const { el } = frame;
  const id = el.id!;
  const patch = (change: Record<string, Json>): Command => ({ op: "patch", id, patch: change });
  const resize: Command = { op: "resize", id, x: round(to.x), y: round(to.y), w: round(to.w), h: round(to.h), from: gripOf(frame).box };
  if (el.type === "text") return [...(el.auto_grow || el.wrap === false ? [patch({ auto_grow: null, wrap: null })] : []), resize];
  if (!el.transform || !hasSides(el)) return [resize];
  const { rotate, origin_x, origin_y } = el.transform as { rotate?: number; origin_x?: number; origin_y?: number };
  // Resize it as if it were not turned. The turn point stays, so the side across from the handle stays too.
  return [patch({ transform: null }), resize, patch({ transform: { rotate: number(rotate), origin_x: number(origin_x, number(el.x)), origin_y: number(origin_y, number(el.y)) } })];
}

type Keys = Record<string, Json | undefined>;
const grown = (from: Keys, keys: string[], by: number) => Object.fromEntries(keys.filter((key) => typeof from[key] === "number").map((key) => [key, round((from[key] as number) * by)]));

/** What grows with the letters of a text or a table. */
function letters(el: Element, by: number): Record<string, Json> {
  const at = (key: string, other: number) => ({ [key]: round(number(el[key], other) * by) });
  if (el.type === "table") return { ...at("font_size", 9), ...at("row_height", 18), ...at("cell_padding", 4) };
  // A line height up to 4 counts in lines, so it grows on its own.
  const line = (from: Keys) => (number(from.line_height) > 4 ? grown(from, ["line_height"], by) : {});
  const paragraphs = (el.paragraphs as { runs: Record<string, Json>[] }[] | undefined)?.map((one) => ({ ...one, ...line(one), runs: one.runs.map((run) => ({ ...run, ...grown(run, ["size"], by) })) }));
  return { ...line(el), ...(paragraphs ? { paragraphs: paragraphs as unknown as Json } : {}), ...at("font_size", number(el.size, 12)), size: null };
}

/** Gives the letters of a text another size. The box keeps its width, so the words wrap again. */
export function lettersTo(el: Element, size: number): Command {
  return { op: "patch", id: el.id!, patch: { ...letters(el, size / number(el.font_size, number(el.size, el.type === "table" ? 9 : 12))), font_size: size } };
}

/** Makes the letters of a text larger or smaller. The corner across from the handle stays. */
export function growText({ el, x, y, w, h }: Frame, handle: Handle, by: number): Command[] {
  const before = number(el.font_size, number(el.size, 12));
  const size = between(round(before * by, 1), 2, 400);
  const s = size / before;
  return [{
    op: "patch", id: el.id!, patch: {
      ...grown(el, ["max_width", "width"], s), ...letters(el, s), font_size: size,
      x: round(x + (handle.includes("w") ? w * (1 - s) : 0)), y: round(y + (handle.includes("n") ? h * (1 - s) : 0)),
    },
  }];
}

/** The texts and tables among elements, also the ones in groups. A block draws its own words again. */
export const wordsIn = (list: Element[]): Element[] => list.flatMap((el) => (keptOf(el) ? [] : el.type === "text" || el.type === "table" ? [el] : wordsIn(kidsOf(el))));
export const growWords = (list: Element[], by: number): Command[] => wordsIn(list).map((el) => ({ op: "patch", id: el.id!, patch: letters(el, by) }));

/** Resizes several elements together. Each one keeps its share of the box around them. With `words` all grow like one picture. */
export function sizeAll(frames: Frame[], from: Rect, to: Rect, words = false): Command[] {
  const by = to.w / (from.w || 1);
  return frames.flatMap((frame) => {
    const { box, m } = gripOf(frame);
    const now = around(corners(box, m));
    const next = carry(now, from, to);
    const upright = Math.abs(m[1]) < 1e-6 && m[0] > 0;
    const text = words ? growWords([frame.el], by) : [];
    if (upright && (frame.el.type !== "text" || frame.el.max_width || frame.el.width)) return [...sizeTo(frame, around(corners(next, inverse(m)))), ...text];
    // A text without a width has none to change. A turned element can grow, but it has no sides along the box.
    const [a, b] = upright ? [now, next] : [center(now), center(next)];
    const own = center(box);
    const size = upright || !words ? [] : sizeTo(frame, { x: own.x - (box.w * by) / 2, y: own.y - (box.h * by) / 2, w: box.w * by, h: box.h * by });
    return [...size, ...text, ...moveBy([frame], b.x - a.x, b.y - a.y)];
  });
}

/** Turns an element around its middle. The middle can go to another place at the same time: `p`, in the space around the element. */
export function turnTo(frame: Frame, angle: number, p = map(matrixOf(frame.el), center(frame))): Command[] {
  const { el } = frame;
  const id = el.id!;
  if (isPlainLine(el)) {
    const [a, b] = endsOf(el);
    const half = Math.hypot(b.x - a.x, b.y - a.y) / 2;
    const [x, y] = [Math.cos((angle * Math.PI) / 180) * half, Math.sin((angle * Math.PI) / 180) * half];
    return [endsTo(el, [{ x: p.x - x, y: p.y - y }, { x: p.x + x, y: p.y + y }])];
  }
  const own = center(frame);
  const turn = round(((angle % 360) + 360) % 360);
  const steps: Command[] = [];
  if (el.transform) steps.push({ op: "patch", id, patch: { transform: null } });
  if (Math.hypot(p.x - own.x, p.y - own.y) > 0.01) steps.push({ op: "move", ids: [id], dx: p.x - own.x, dy: p.y - own.y });
  if (turn) steps.push({ op: "rotate", id, rotate: turn, origin_x: round(p.x), origin_y: round(p.y) });
  return steps;
}

/** Turns elements together around one point of the page, as one picture. */
export function turnAll(frames: Frame[], middle: Point, by: number): Command[] {
  if (!(by % 360)) return [];
  const angle = (by * Math.PI) / 180;
  const [cos, sin] = [Math.cos(angle), Math.sin(angle)];
  const turn = times([cos, sin, -sin, cos, middle.x, middle.y], [1, 0, 0, 1, -middle.x, -middle.y]);
  return frames.flatMap((frame) => turnTo(frame, turnOf(frame.el) + by, map(times(inverse(frame.up), times(turn, frame.m)), center(frame))));
}
