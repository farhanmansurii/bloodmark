/** A field in which every paragraph is a block of its own, and every printed line a row in it. These write its words, and read its words and its caret. */

import { isMention, type Paragraph } from "@bloodmark/editor";
import type { Face } from "./faces.ts";
import type { Rect } from "./geometry.ts";
import { LIFT, PAD, partsOf, SMALL, type Row } from "./words.ts";

/** Points of the page. The field grows with the page through `--pt`. */
const pt = (points: number) => `calc(var(--pt) * ${points})`;

/**
 * Draws the paragraphs on the lines of the engine. Nobody sees these letters, because the printed ones stand behind them.
 * They carry the caret, what is selected and the red lines of the spelling, so all that counts is how wide and how high they are.
 */
export function drawWords(field: HTMLElement, paragraphs: Paragraph[], laid: Row[][], size: number, face: (font?: string, bold?: boolean) => Face) {
  field.replaceChildren(...paragraphs.map((paragraph, i) => {
    const block = document.createElement("div");
    const rows = partsOf(paragraph, laid[i]);
    rows.forEach((parts, n) => {
      const row = document.createElement("span");
      row.className = "ed-row";
      row.style.marginLeft = pt(laid[i][n].x);
      for (const { run, text, ends } of parts) {
        const part = document.createElement("span");
        const own = (run.size ?? size) * (run.position ? SMALL : 1);
        part.textContent = text;
        if (ends) part.className = "ed-ends";
        if (run.font || run.bold) Object.assign(part.style, face(run.font, run.bold));
        if (own !== size) part.style.fontSize = pt(own);
        if (run.position) part.style.verticalAlign = pt(LIFT[run.position] * (run.size ?? size));
        if (run.letter_spacing) Object.assign(part.style, { letterSpacing: pt(run.letter_spacing), fontVariantLigatures: "none" });
        if (isMention(run)) Object.assign(part.style, { padding: `0 ${PAD}em` });
        row.append(part);
      }
      // A row without words needs something that the caret can stand on.
      if (!parts.length) row.append(document.createElement("br"));
      // A word that is wider than the line goes on in the next one.
      else if (n < rows.length - 1 && !parts.at(-1)!.ends) row.append(document.createElement("wbr"));
      block.append(row);
    });
    return block;
  }));
  field.toggleAttribute("data-empty", !wordsIn(field));
}

/** Puts the rows on the lines of the engine. An empty box in each row is as high as its line, and stands as low below the letters. */
export function placeRows(field: HTMLElement, lines: { low: number | null; top: number; high: number }[], scale: number) {
  // A browser counts in 1/64 of a pixel. In a long text the rest of each line would add up.
  const snap = (points: number) => Math.round(points * scale * 64) / 64;
  field.querySelectorAll<HTMLElement>(".ed-row").forEach((row, i) => {
    if (!lines[i]) return;
    const { low, top, high } = lines[i];
    row.style.setProperty("--high", `${snap(top + high) - snap(top)}px`);
    row.style.setProperty("--fall", `${snap(low!) - snap(top + high)}px`);
  });
}

/** The lines of a field. Those of a list stand together in a group. */
export const linesOf = (field: HTMLElement): Node[] => [...field.childNodes].flatMap((node) => ((node as Element).role === "list" ? [...node.childNodes] : [node]));
export const wordsIn = (field: HTMLElement) => linesOf(field).map((line) => line.textContent).join("\n");

/** How many letters stand before a place. */
function countTo(field: HTMLElement, node: Node, at: number): number {
  const lines = linesOf(field);
  const line = lines.findIndex((one) => one.contains(node));
  const startOf = (index: number) => lines.slice(0, index).reduce((sum, one) => sum + one.textContent!.length + 1, 0);
  if (line < 0) {
    // Between two lines, or behind the last one of the field or of a list.
    const next = node.childNodes[at];
    const first = next ? lines.findIndex((one) => next.contains(one)) : -1;
    return first < 0 ? Math.max(0, startOf(lines.findLastIndex((one) => node.contains(one)) + 1) - 1) : startOf(first);
  }
  const before = startOf(line);
  const range = document.createRange();
  range.setStart(lines[line], 0);
  range.setEnd(node, at);
  return before + range.toString().length;
}
/** The place behind so many letters. */
export function placeOf(field: HTMLElement, count: number): [Node, number] {
  for (const line of linesOf(field)) {
    const long = line.textContent!.length;
    if (count > long) {
      count -= long + 1;
      continue;
    }
    let row = line.firstChild!;
    // Behind the last letter of a row, people go on in the next one.
    while (row.nextSibling && count >= row.textContent!.length) {
      count -= row.textContent!.length;
      row = row.nextSibling;
    }
    return placeIn(row, count);
  }
  return [field, field.childNodes.length];
}
function placeIn(row: Node, count: number): [Node, number] {
  const texts = document.createTreeWalker(row, NodeFilter.SHOW_TEXT);
  while (texts.nextNode()) {
    const text = texts.currentNode as Text;
    if (count <= text.length) return [text, count];
    count -= text.length;
  }
  return [row, 0];
}

/** What is selected, from the first to the last letter. */
export function selectedIn(field: HTMLElement): [number, number] {
  const { anchorNode: a, anchorOffset, focusNode: b, focusOffset } = getSelection()!;
  if (!a || !b || !field.contains(a) || !field.contains(b)) return [0, 0];
  return [countTo(field, a, anchorOffset), countTo(field, b, focusOffset)].sort((x, y) => x - y) as [number, number];
}
export function selectIn(field: HTMLElement, from: number, to: number) {
  getSelection()!.setBaseAndExtent(...placeOf(field, from), ...placeOf(field, to));
}
/** The boxes around some letters, one in each printed line, in points from the corner of the text. A browser would draw them as high as each font, and over each other. */
export function boxesOf(field: HTMLElement, lines: Pick<Row, "x" | "top" | "high">[], from: number, to: number, scale: number): Rect[] {
  const { style } = field.parentElement!;
  const turned = style.transform;
  style.transform = "none";
  const { left } = field.getBoundingClientRect();
  const range = document.createRange();
  const boxes: Rect[] = [];
  let next = 0;
  field.querySelectorAll(".ed-row").forEach((row, i) => {
    const start = next;
    const words = row.textContent!;
    const isLast = !row.nextSibling;
    next += words.length + (isLast ? 1 : 0);
    if (!lines[i] || to <= start || from >= next) return;
    const { x, top, high } = lines[i];
    // The spaces at a break are not on paper.
    const long = isLast ? words.length : words.trimEnd().length;
    const [first, last] = [Math.min(Math.max(0, from - start), long), Math.min(to - start, long)];
    let [low, right] = [x, x];
    if (long) {
      range.setStart(...placeIn(row, first < last ? first : 0));
      range.setEnd(...placeIn(row, last));
      const box = range.getBoundingClientRect();
      right = (box.right - left) / scale;
      low = first < last ? (box.left - left) / scale : right;
    }
    // A selected line break shows as a space.
    boxes.push({ x: low, y: top, w: right - low + (isLast && to >= next ? high * 0.2 : 0), h: high });
  });
  style.transform = turned;
  return boxes;
}
/** The letter under a point of the window. */
export function letterAt(field: HTMLElement, { x, y }: { x: number; y: number }): number | null {
  const place = document.caretPositionFromPoint?.(x, y);
  const range = place ? null : document.caretRangeFromPoint?.(x, y);
  const [node, at] = place ? [place.offsetNode, place.offset] : [range?.startContainer, range?.startOffset];
  return node && field.contains(node) ? countTo(field, node, at!) : null;
}
