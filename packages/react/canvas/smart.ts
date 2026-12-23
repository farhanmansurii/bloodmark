/** What a drag lines up with: sides and middles, the same space, the same size, and the margins of the page. */

import { MM, snap, type Line, type Point, type Rect } from "../geometry.ts";

type Axis = "x" | "y";
/** Which lines of the box can move, as shares of its size. */
export type Own = Record<Axis, number[]>;
export type Around = { page: Rect; margin: Rect; others: Rect[] };
type Gap = { before: Rect; after: Rect };

const SIZE = { x: "w", y: "h" } as const;
const CROSS = { x: "y", y: "x" } as const;
const AXES = ["x", "y"] as const;
const ANY: Own = { x: [0, 0.5, 1], y: [0, 0.5, 1] };
/** Points that nobody sees. */
const SAME = 0.02;
/** A smaller space is no space. */
const LEAST = 1;
/** So many equal spaces still help. A chart can have thirty. */
const MOST = 5;

const end = (box: Rect, axis: Axis) => box[axis] + box[SIZE[axis]];
const mid = (box: Rect, axis: Axis) => box[axis] + box[SIZE[axis]] / 2;
const spaceIn = ({ before, after }: Gap, axis: Axis) => after[axis] - end(before, axis);
const isSame = (a: number, b: number) => Math.abs(a - b) < SAME;

/** The margin that most elements of the document keep at the left. An empty document gets a common one. */
export function marginOf(lefts: number[], { w, h }: { w: number; h: number }): number {
  const count = new Map<number, number>();
  for (const x of lefts) if (x >= 2 * MM && x < w / 4) count.set(x, (count.get(x) ?? 0) + 1);
  const [best] = [...count].sort((a, b) => b[1] - a[1] || a[0] - b[0]);
  return best && best[1] > 1 ? best[0] : Math.max(3, Math.round((15 * Math.min(w, h)) / 595)) * MM;
}

/** The free spaces in the row or column that a box stands in. What lies under the box has no space beside it. */
function row(box: Rect, others: Rect[], axis: Axis, reach: number): { own: Gap[]; rest: Gap[]; before?: Rect; after?: Rect } {
  const cross = CROSS[axis];
  const beside = others.filter((one) => one[cross] < end(box, cross) && end(one, cross) > box[cross]).sort((a, b) => a[axis] - b[axis]);
  // Elements that touch each other, such as a card and its words, count as one.
  const gapsOf = (list: Rect[]): { gaps: Gap[]; first?: Rect; last?: Rect } => {
    const gaps: Gap[] = [];
    let last = list[0];
    for (const one of list) {
      if (one[axis] - end(last, axis) >= LEAST) gaps.push({ before: last, after: one });
      if (end(one, axis) > end(last, axis)) last = one;
    }
    return { gaps, first: list[0], last };
  };
  const lower = gapsOf(beside.filter((one) => end(one, axis) <= box[axis] + reach && mid(one, axis) < mid(box, axis)));
  const upper = gapsOf(beside.filter((one) => one[axis] >= end(box, axis) - reach && mid(one, axis) > mid(box, axis)));
  const [before, after] = [lower.last, upper.first];
  return { before, after, rest: [...lower.gaps, ...upper.gaps], own: [...(before ? [{ before, after: box }] : []), ...(after ? [{ before: box, after }] : [])] };
}

/** How far a box goes along an axis to stand with the same space as others. */
function toSameSpace(box: Rect, others: Rect[], axis: Axis, reach: number): number[] {
  const { before, after, rest } = row(box, others, axis, reach);
  const size = box[SIZE[axis]];
  const places = rest.flatMap((gap) => [...(before ? [end(before, axis) + spaceIn(gap, axis)] : []), ...(after ? [after[axis] - spaceIn(gap, axis) - size] : [])]);
  if (before && after && after[axis] - end(before, axis) >= size + 2 * LEAST) places.push((end(before, axis) + after[axis] - size) / 2);
  return places.map((place) => place - box[axis]);
}

/** A measure between two boxes in a row, at a height where both of them are. */
function measure({ before, after }: Gap, axis: Axis, box: Rect): Line {
  const cross = CROSS[axis];
  const low = Math.max(before[cross], after[cross], box[cross]);
  const high = Math.min(end(before, cross), end(after, cross), end(box, cross));
  return { axis: cross, at: low < high ? (low + high) / 2 : mid(box, cross), from: end(before, axis), to: after[axis], gap: true };
}
function sameSpaces(box: Rect, others: Rect[], axis: Axis): Line[] {
  const { own, rest } = row(box, others, axis, SAME);
  const all = [...own, ...rest].filter((gap) => spaceIn(gap, axis) >= LEAST);
  const isEqual = (a: Gap, b: Gap) => isSame(spaceIn(a, axis), spaceIn(b, axis));
  return all.filter((gap) => own.some((mine) => isEqual(mine, gap) && all.some((other) => other !== mine && isEqual(mine, other)))).slice(0, MOST).map((gap) => measure(gap, axis, box));
}

/** The nearest element of the same size has a measure along its side. The box itself says its size already. */
function sameSize(box: Rect, others: Rect[], axis: Axis): Line[] {
  const far = (one: Rect) => Math.hypot(mid(one, "x") - mid(box, "x"), mid(one, "y") - mid(box, "y"));
  const [twin] = others.filter((one) => isSame(one[SIZE[axis]], box[SIZE[axis]])).sort((a, b) => far(a) - far(b));
  return twin ? [{ axis: CROSS[axis], at: end(twin, CROSS[axis]), from: twin[axis], to: end(twin, axis), gap: true }] : [];
}

/** How far it is to the nearest elements on the same line. One line of each direction is enough. */
function alongLines(box: Rect, others: Rect[], lines: Line[]): Line[] {
  return AXES.flatMap((axis) => {
    const cross = CROSS[axis];
    for (const { at } of lines.filter((line) => line.axis === axis)) {
      const on = others.filter((one) => [one[axis], mid(one, axis), end(one, axis)].some((place) => isSame(place, at)));
      const before = on.filter((one) => end(one, cross) <= box[cross] - LEAST).sort((a, b) => end(b, cross) - end(a, cross))[0];
      const after = on.filter((one) => one[cross] >= end(box, cross) + LEAST).sort((a, b) => a[cross] - b[cross])[0];
      const found: Line[] = [
        ...(before ? [{ axis, at, from: end(before, cross), to: box[cross], gap: true }] : []),
        ...(after ? [{ axis, at, from: end(box, cross), to: after[cross], gap: true }] : []),
      ];
      if (found.length) return found;
    }
    return [];
  });
}

/**
 * Pulls a box to the nearest place where it lines up, and says why: the lines, and the spaces with their size.
 * A `move` also finds the same space as between others. A `size` finds the same width and height.
 */
export function lineUp(box: Rect, { page, margin, others }: Around, reach: number, { how = "move", own = ANY }: { how?: "move" | "size"; own?: Own } = {}): Point & { lines: Line[] } {
  const all = [page, margin, ...others];
  const near = snap(box, all, reach, own);
  const by: Point = { x: near.x, y: near.y };
  for (const axis of AXES) {
    if (!own[axis].length) continue;
    const size = SIZE[axis];
    const ways = how === "move" ? toSameSpace(box, others, axis, reach) : others.filter((one) => one[size] >= LEAST).map((one) => (own[axis][0] ? one[size] - box[size] : box[size] - one[size]));
    const least = near.lines.some((line) => line.axis === axis) ? Math.abs(near[axis]) - SAME : reach;
    const [best] = ways.filter((way) => Math.abs(way) < least).sort((a, b) => Math.abs(a) - Math.abs(b));
    if (best !== undefined) by[axis] = best;
  }
  const there = { ...box };
  for (const axis of AXES) {
    const [size, way] = [SIZE[axis], by[axis]];
    if (how === "move" || !own[axis][0]) there[axis] += way;
    if (how === "size" && own[axis].length) there[size] += own[axis][0] ? way : -way;
  }

  // When both sides meet others, the middle says nothing new.
  const lines = snap(there, all, SAME, own).lines.filter(({ axis, at }, _, found) => !isSame(at, mid(there, axis)) || found.filter((one) => one.axis === axis).length < 3);
  const spaces: Line[] = [];
  for (const axis of AXES) if (own[axis].length) spaces.push(...(how === "move" ? sameSpaces : sameSize)(there, others, axis));
  // The number of the margin stands between the box and the edge of the page.
  for (const axis of AXES) for (const share of own[axis]) {
    const cross = CROSS[axis];
    if (share === 0 && isSame(there[axis], margin[axis])) spaces.push({ axis: cross, at: mid(there, cross), from: page[axis], to: margin[axis], gap: true });
    if (share === 1 && isSame(end(there, axis), end(margin, axis))) spaces.push({ axis: cross, at: mid(there, cross), from: end(margin, axis), to: end(page, axis), gap: true });
  }
  const more = how === "move" ? alongLines(there, others, lines).filter((line) => !spaces.some((space) => space.axis === line.axis)) : [];
  return { ...by, lines: [...lines, ...spaces, ...more] };
}

/** The space between two boxes. When one lies in the other or over it, the space from side to side. */
export function distances(own: Rect, other: Rect): Line[] {
  const between = (axis: Axis): [number, number] | null => (other[axis] >= end(own, axis) ? [end(own, axis), other[axis]] : own[axis] >= end(other, axis) ? [own[axis], end(other, axis)] : null);
  const apart = { x: between("x"), y: between("y") };
  return AXES.flatMap((axis) => {
    const cross = CROSS[axis];
    const pairs = apart[axis] ? [apart[axis]] : apart[cross] ? [] : [[own[axis], other[axis]], [end(own, axis), end(other, axis)]];
    const low = Math.max(own[cross], other[cross]);
    const high = Math.min(end(own, cross), end(other, cross));
    const at = low < high ? (low + high) / 2 : mid(own, cross);
    return pairs.flatMap(([from, to]): Line[] => {
      if (Math.abs(to - from) < SAME) return [];
      const space = { axis: cross, at, from: Math.min(from, to), to: Math.max(from, to), gap: true };
      if (low < high) return [space];
      // The other one stands higher or lower. A thin line brings its side to the height of the measure.
      const side = at < other[cross] ? other[cross] : end(other, cross);
      return [space, { axis, at: to, from: Math.min(at, side), to: Math.max(at, side), thin: true }];
    });
  });
}
