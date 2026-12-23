/** Where pages go when people move them, and how large they are when all are in view. No DOM in here. */

import type { Point, Rect } from "../geometry.ts";

type One = { id?: string };
type Size = { w: number; h: number };

/** The ids from one page to another one, in the order of the pages. */
export function range(pages: One[], from: string, to: string): string[] {
  const [a, b] = [from, to].map((id) => Math.max(0, pages.findIndex((page) => page.id === id))).sort((x, y) => x - y);
  return pages.slice(a, b + 1).map((page) => page.id!);
}

/** Puts some pages together at a gap. Gap 0 is before the first page. Gaps count in the order of now. */
export function moved<T extends One>(pages: T[], ids: string[], gap: number): T[] {
  const goes = (page: T) => ids.includes(page.id!);
  const stay = (part: T[]) => part.filter((page) => !goes(page));
  return [...stay(pages.slice(0, gap)), ...pages.filter(goes), ...stay(pages.slice(gap))];
}

/** The gap next to a point, and the line that shows it. `across` is for tiles that stand in rows. */
export function gapAt(tiles: Rect[], at: Point, across: boolean): { gap: number; line: Rect } {
  const far = ({ y, h }: Rect) => Math.max(y - at.y, at.y - y - h, 0);
  const nearest = tiles.reduce((best, tile) => (far(tile) < far(best) ? tile : best));
  const row = across ? tiles.filter(({ y }) => y === nearest.y) : tiles;
  const passed = row.filter((tile) => (across ? tile.x + tile.w / 2 < at.x : tile.y + tile.h / 2 < at.y)).length;
  const [before, after] = [row[passed - 1], row[passed]];
  const gap = tiles.indexOf(row[0]) + passed;
  if (across) return { gap, line: { x: before && after ? (before.x + before.w + after.x) / 2 : before ? before.x + before.w : after.x, y: nearest.y, w: 0, h: nearest.h } };
  return { gap, line: { x: nearest.x, y: before && after ? (before.y + before.h + after.y) / 2 : before ? before.y + before.h : after.y, w: nearest.w, h: 0 } };
}

/** The largest scale at which all pages are in view together. `around` is the room that each one needs beside its picture. So many pages that they would be smaller than `least` scroll, in rows as wide as the room. */
export function scaleFor(count: number, page: Size, room: Size, around: Size, [least, most]: [number, number]): number {
  const long = Math.max(page.w, page.h);
  const wide = (columns: number) => (room.w / columns - around.w) / page.w;
  const all = Math.max(...Array.from({ length: count }, (_, i) => Math.min(wide(i + 1), (room.h / Math.ceil(count / (i + 1)) - around.h) / page.h)));
  if (all * long >= least) return Math.min(all, most / long);
  return Math.max(least / long, wide(Math.max(1, Math.floor(room.w / ((least / long) * page.w + around.w)))));
}

/** Reads "1-3, 5" as places in the list of pages. Null when a part of it names no page. */
export function pagesIn(text: string, count: number): number[] | null {
  const parts = text.replace(/\s*[-–—]\s*/g, "-").split(/[\s,;]+/).filter(Boolean);
  const found = new Set<number>();
  for (const part of parts) {
    const [, from, dash, to] = /^(\d*)(-?)(\d*)$/.exec(part) ?? [];
    const [first, last] = [from ? Number(from) : 1, dash ? (to ? Number(to) : count) : Number(from)].sort((a, b) => a - b);
    if (!(from || to) || first < 1 || last > count) return null;
    for (let page = first; page <= last; page += 1) found.add(page - 1);
  }
  return found.size ? [...found].sort((a, b) => a - b) : null;
}
/** The other way round: 0, 1, 2 and 4 are "1-3, 5". */
export function pagesText(pages: number[]): string {
  const runs: number[][] = [];
  for (const page of pages) {
    const run = runs.at(-1);
    if (run && page === run.at(-1)! + 1) run.push(page);
    else runs.push([page]);
  }
  return runs.map((run) => (run.length > 1 ? `${run[0] + 1}-${run.at(-1)! + 1}` : `${run[0] + 1}`)).join(", ");
}
