/** "Tidy up": boxes that nearly stand in a row, a column or a grid get one line, and the same space between them. */

import { center, inside, MM, type Rect } from "../geometry.ts";

export type Axis = "x" | "y";
/** A column or a row: where it begins, how wide or high it is, and who stands in it. */
export type Track = { at: number; size: number; has: number[] };
/** `x` holds the columns from the left and `y` the rows from the top. A row has one box in each column. */
export type Order = { to: Rect[] } & Record<Axis, Track[]>;

const SIZE = { x: "w", y: "h" } as const;
/** The space when boxes lie on each other, so there is none to share out. */
const LEAST = 3 * MM;
/** Sizes that differ less than this were meant to be the same. */
const NEAR = 1.25;

const end = (box: Rect, axis: Axis) => box[axis] + box[SIZE[axis]];
const add = (list: number[]) => list.reduce((sum, one) => sum + one, 0);
/** One of the values, so that the others go to a place that people chose. */
const median = (list: number[]) => list.toSorted((a, b) => a - b)[(list.length - 1) >> 1];
const range = (list: number[]) => Math.max(...list) - Math.min(...list);

/** What lies on another box belongs to it, such as the words on a card. The first one of each unit holds the others. */
export function unitsOf(boxes: Rect[]): number[][] {
  const units: number[][] = [];
  const area = (i: number) => boxes[i].w * boxes[i].h;
  for (const i of boxes.map((_, i) => i).sort((a, b) => area(b) - area(a))) {
    // A bit of it can stand out.
    const at = (share: number) => ({ x: boxes[i].x + boxes[i].w * share, y: boxes[i].y + boxes[i].h * share });
    const host = units.find(([one]) => inside(boxes[one], at(0.25)) && inside(boxes[one], at(0.75)));
    if (host) host.push(i);
    else units.push([i]);
  }
  // In the order that they came in, so nothing depends on how large they are.
  return units.sort((a, b) => a[0] - b[0]);
}

/** Who stands beside whom: boxes that share at least half of their height, or of their width. From the top, or from the left. */
function bands(boxes: Rect[], axis: Axis): number[][] {
  const found: { from: number; to: number; has: number[] }[] = [];
  for (const i of inOrder(boxes, axis)) {
    const [from, to] = [boxes[i][axis], end(boxes[i], axis)];
    const last = found.at(-1);
    if (last && Math.min(last.to, to) - Math.max(last.from, from) >= Math.min(last.to - last.from, to - from) / 2) {
      last.has.push(i);
      last.from += (from - last.from) / last.has.length;
      last.to += (to - last.to) / last.has.length;
    } else found.push({ from, to, has: [i] });
  }
  return found.map(({ has }) => has);
}
const inOrder = (boxes: Rect[], axis: Axis) => boxes.map((_, i) => i).sort((a, b) => center(boxes[a])[axis] - center(boxes[b])[axis]);

/** Columns and rows, when the boxes nearly stand in some. */
function lay(boxes: Rect[]): Record<Axis, number[][]> | null {
  const [x, y] = [bands(boxes, "x"), bands(boxes, "y")];
  const isRow = y.length === 1 || x.length === boxes.length;
  const isColumn = x.length === 1 || y.length === boxes.length;
  if (isRow || isColumn) {
    const wide = (axis: Axis) => range(boxes.map((box) => center(box)[axis]));
    const all = [boxes.map((_, i) => i)];
    return isRow && (!isColumn || wide("x") >= wide("y")) ? { x: inOrder(boxes, "x").map((i) => [i]), y: all } : { x: all, y: inOrder(boxes, "y").map((i) => [i]) };
  }
  // A grid has one box in each of its places, and most of the places are taken.
  const isTwice = x.some((column) => y.some((row) => row.filter((i) => column.includes(i)).length > 1));
  return isTwice || x.length * y.length > boxes.length * 2 ? null : { x, y };
}

/** Where the boxes go. Null when they are far from any order. With `equal`, sizes that are nearly the same become the same. */
export function tidy(boxes: Rect[], equal = false): Order | null {
  const laid = boxes.length > 1 ? lay(boxes) : null;
  if (!laid) return null;
  const order: Order = { to: boxes.map((box) => ({ ...box })), x: [], y: [] };
  for (const axis of ["x", "y"] as const) {
    const size = SIZE[axis];
    const at = (box: Rect, share: number) => box[axis] + box[size] * share;
    const isOnLine = (share: number) => range(boxes.map((box) => at(box, share))) < 0.1;
    const sizes = boxes.map((box) => box[size]);
    // The bars of a chart stand on one line, and each one is as high as it should be.
    if (equal && Math.max(...sizes) < Math.min(...sizes) * NEAR && !isOnLine(0) && !isOnLine(1)) for (const box of order.to) box[size] = median(sizes);
    // They line up where they nearly do already: at their start, their middle or their end.
    const off = (share: number) => add(laid[axis].map((has) => range(has.map((i) => at(boxes[i], share)))));
    const [share] = [0, 0.5, 1].sort((a, b) => off(a) - off(b));
    const tracks = laid[axis].map((has): Track => {
      const own = Math.max(...has.map((i) => order.to[i][size]));
      return { has, size: own, at: median(has.map((i) => at(boxes[i], share))) - own * share };
    });
    // The two ends stay where they are.
    const [first, last] = [tracks[0], tracks.at(-1)!];
    if (first !== last) {
      if (first.has.length === 1) first.at = boxes[first.has[0]][axis];
      if (last.has.length === 1) last.at = end(boxes[last.has[0]], axis) - last.size;
      const room = (last.at - first.at - add(tracks.slice(0, -1).map((track) => track.size))) / (tracks.length - 1);
      const gap = room < -0.01 ? LEAST : room;
      tracks.reduce((before, track) => { track.at = before.at + before.size + gap; return track; });
    }
    for (const track of tracks) for (const i of track.has) order.to[i][axis] = track.at + (track.size - order.to[i][size]) * share;
    order[axis] = tracks;
  }
  return order;
}

/** The space between columns or rows. Null when there is only one. */
export const gapOf = ([first, second]: Track[]): number | null => (second ? second.at - first.at - first.size : null);
