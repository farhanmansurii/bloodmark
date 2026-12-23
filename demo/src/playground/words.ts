/** The pieces that a page is printed from: where each one stands, and which ones are new after someone typed. */

import type { Picture } from "@bloodmark/core";

type Page = Picture["pages"][number];
export type Area = { x: number; y: number; w: number; h: number };
export const meet = (a: Area, b: Area) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
/** A piece of text on one line, or a filled shape. `look` is the same wherever it stands, `same` only at the same place. */
export type Piece = { box: Area; text: string; look: string; same: string };

const TEXT = 9;
const FILL = 13;
/** More marks than this say nothing. */
const MOST = 12;

const kept = new WeakMap<Page, Piece[]>();

/** The pieces of a page in points from its top left corner. */
export function piecesOf(page: Page): Piece[] {
  let pieces = kept.get(page);
  if (!pieces) {
    pieces = page.ops.flatMap((op) => {
      if (op.kind === TEXT || (op.kind === FILL && op.text)) {
        const look = `${op.text} ${op.size} ${op.color}`;
        return { box: { x: op.x, y: page.h - op.y - op.size * 0.95, w: op.w, h: op.size * 1.2 }, text: op.text, look, same: `${look} ${op.x} ${op.y}` };
      }
      if (op.kind !== FILL || !op.path.length) return [];
      let [left, top, right, bottom, sum] = [Infinity, -Infinity, -Infinity, Infinity, 0];
      for (const { p } of op.path) {
        for (let i = 0; i < p.length; i += 2) {
          left = Math.min(left, p[i]);
          right = Math.max(right, p[i]);
          bottom = Math.min(bottom, p[i + 1]);
          top = Math.max(top, p[i + 1]);
          sum += p[i] * 3 + p[i + 1];
        }
      }
      const look = `${op.path.length} ${op.color} ${op.gradient} ${(right - left).toFixed(1)} ${(top - bottom).toFixed(1)}`;
      return { box: { x: left, y: page.h - top, w: right - left, h: top - bottom }, text: "", look, same: `${look} ${sum}` };
    });
    kept.set(page, pieces);
  }
  return pieces;
}

const wordsIn = ({ text }: Piece) => text.split(/\s+/).filter(Boolean);

/** What is printed differently now. A piece that only moved or got other line breaks does not count, and nothing counts when the layout moved. */
export function changed(before: Page, now: Page): Area[] {
  const count = (list: string[]) => list.reduce((all, one) => all.set(one, (all.get(one) ?? 0) + 1), new Map<string, number>());
  const take = (all: Map<string, number>, one: string) => {
    const left = all.get(one) ?? 0;
    all.set(one, left - 1);
    return left > 0;
  };
  const old = piecesOf(before);
  const fresh = count(piecesOf(now).map((piece) => piece.same));
  const left = old.filter((piece) => !take(fresh, piece.same));
  const gone = new Map<string, Piece[]>();
  for (const piece of left) gone.set(piece.look, [...(gone.get(piece.look) ?? []), piece]);
  const words = count(left.flatMap(wordsIn));
  const same = count(old.map((piece) => piece.same));
  const ways = new Map<string, number>();
  const found = piecesOf(now).filter((piece) => !take(same, piece.same)).filter((piece) => {
    const from = gone.get(piece.look)?.shift();
    if (from) {
      const way = `${Math.round(piece.box.x - from.box.x)} ${Math.round(piece.box.y - from.box.y)}`;
      ways.set(way, (ways.get(way) ?? 0) + 1);
    }
    // A large area is a background, not a value.
    return !from && !(piece.text && wordsIn(piece).every((word) => take(words, word))) && piece.box.w * piece.box.h < now.w * now.h * 0.2;
  });
  // In a layout that moved, many pieces went the same way.
  if (Math.max(0, ...ways.values()) > MOST) return [];
  // In a graph with a new scale, every bar is different. Its words still say what changed.
  const isScaled = found.filter(({ text }) => !text).length > 3;
  const marks = isScaled ? found.filter(({ text }) => text) : found;
  return marks.length > MOST ? [] : marks.map(({ box }) => box);
}

/** True when a line at this height runs through no words between two places. */
export function free(page: Page, y: number, fromX: number, toX: number): boolean {
  const [from, to] = [Math.min(fromX, toX), Math.max(fromX, toX)];
  return !piecesOf(page).some(({ box, text }) => (text.trim() || box.h < 40) && box.w < page.w * 0.6 && y > box.y && y < box.y + box.h && box.x < to && box.x + box.w > from);
}
