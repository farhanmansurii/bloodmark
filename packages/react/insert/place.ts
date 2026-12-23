/** Finds a free place for something new. */

import type { Drawn } from "../draw.ts";
import { between, meets, type Point, type Rect } from "../geometry.ts";

/** Points between two things that are not meant to touch, and between a thing and the edge of the page. */
const GAP = 12;
export const EDGE = 28;

/**
 * The place next to the middle of `seen` where nothing lies yet. `lines` are left edges that a text would like to stand on.
 * When all is full, it is the middle.
 */
export function freePlace({ w: wide, h: high, frames }: Pick<Drawn, "w" | "h" | "frames">, seen: Rect, size: { w: number; h: number }, lines: number[] = []): Point {
  const { w, h } = size;
  const taken = [...frames.values()].filter(({ ink }) => ink.w * ink.h < wide * high * 0.5).map(({ ink }) => ({ x: ink.x - GAP, y: ink.y - GAP, w: ink.w + 2 * GAP, h: ink.h + 2 * GAP }));
  const middle = { x: between(seen.x + seen.w / 2 - w / 2, 0, Math.max(0, wide - w)), y: between(seen.y + seen.h / 2 - h / 2, 0, Math.max(0, high - h)) };
  const range = (low: number, high: number, step: number) => Array.from({ length: Math.max(0, Math.floor((high - low) / step) + 1) }, (_, i) => low + i * step);
  const [left, right] = [Math.max(EDGE, seen.x), Math.min(wide - EDGE, seen.x + seen.w) - w];
  const [top, bottom] = [Math.max(EDGE, seen.y), Math.min(high - EDGE, seen.y + seen.h) - h];
  // A place on a line that the page has already looks chosen, so it may be a bit further away. Without lines, that is the middle of the page.
  const good = (lines.length ? lines : [(wide - w) / 2]).filter((x) => x >= left - 0.01 && x <= right + 0.01);
  let best: (Point & { far: number }) | null = null;
  for (const y of range(top, bottom, 6)) for (const x of [...good, ...range(left, right, 12)]) {
    const far = Math.hypot(x - middle.x, (y - middle.y) * 0.8) + (good.includes(x) ? 0 : 60);
    if ((!best || far < best.far) && !taken.some((box) => meets(box, { x, y, w: Math.max(1, w), h: Math.max(1, h) }))) best = { x, y, far };
  }
  if (best) return { x: best.x, y: best.y };
  // On a full page each new thing lies a bit lower, so that none hides the one before.
  let by = 0;
  while ([...frames.values()].some(({ x, y }) => Math.abs(x - middle.x - by) < 1 && Math.abs(y - middle.y - by) < 1)) by += 12;
  return { x: middle.x + by, y: middle.y + by };
}
