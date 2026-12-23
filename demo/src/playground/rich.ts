/** Finds the letter that a click on printed words means, so people go on typing at the same word. */

import type { Piece } from "./words.ts";

/**
 * `pieces` are the printed lines in reading order. Some belong to the template, such as "Dear" or the sign of a list, so only those count that follow each other in `words`.
 * `wide` can measure in any font, because only the share of the line matters. Null when no piece comes from `words`.
 */
export function letterUnder(words: string, pieces: Piece[], x: number, y: number, wide = (text: string) => text.length): number | null {
  let end = 0;
  let best: { piece: Piece; from: number; off: number } | null = null;
  for (const piece of pieces) {
    const { text, box } = piece;
    const from = end + words.slice(end).search(/\S|$/);
    if (!text.trim() || !words.startsWith(text.trim(), from)) continue;
    end = from + text.trim().length;
    // The right line comes first, then the nearest words on it.
    const off = Math.max(box.y - y, 0, y - box.y - box.h) * 1000 + Math.max(box.x - x, 0, x - box.x - box.w);
    if (!best || off < best.off) best = { piece, from, off };
  }
  if (!best) return null;
  const { text, box } = best.piece;
  const goal = ((x - box.x) / box.w) * wide(text);
  let letters = 0;
  while (letters < text.length && wide(text.slice(0, letters)) + wide(text.slice(0, letters + 1)) < goal * 2) letters += 1;
  return best.from + Math.min(text.trim().length, Math.max(0, letters - text.search(/\S/)));
}
