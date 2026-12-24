/** The invoice of the story: its template, with the typo and without it. */

import type { Engine } from "@bloodmark/core";
import { DISPLAY, measures } from "./type";

/** Where the words of the invoice stand. One point is one CSS pixel, and one sheet is one window. */
export type Layout = { W: number; H: number; wide: boolean; side: number; size: number; y: number; small: number; nameY: number; footY: number; /** The width of the longest amount at the size 1. */ unit: number };
export const LINES = { wide: "You owe us\n", narrow: "You\nowe us\n" };
const DUE = "Due on 14 January.";
const LEADING = 0.98;

/** `unit` is the width of the longest line at the size 1, and `amount` that of the longest amount. */
export function layout(W: number, H: number, wide: boolean, unit: number, amount: number): Layout {
  const side = wide ? Math.round(Math.max(32, W * 0.028)) : 20;
  const lines = wide ? 2 : 3, head = wide && H >= 436 ? 104 : 84, small = wide ? Math.round(Math.max(22, Math.min(42, W * 0.024))) : 22, foot = !wide ? 290 : H < 436 ? 62 : Math.max(226, H * 0.25);
  const { rise, cap } = measures[DISPLAY.name];
  // From the top of the first capital to the tail of the last line, in font sizes.
  const tall = cap + 0.27 + (lines - 1) * LEADING, size = Math.round(Math.min((W - 2 * side) / unit / (H < 436 ? 1.9 : 1), (H - head - foot) / tall, 480));
  const top = head + Math.max(0, H - head - foot - tall * size) * 0.35, up = small * (rise - cap);
  return { unit: amount, W, H, wide, side, size, y: Math.round(top - size * (rise - cap)), small, nameY: Math.round((wide ? 38 : 30) - up), footY: Math.round(wide ? H - 40 - small * cap - up : top + tall * size + 10 - up) };
}

type Look = { name: string; ink: string; paper?: string };
/** The parts of one invoice. `total` is a text, or the place in the template for it. */
export const invoice = (L: Layout, { name, ink, paper }: Look, total: string, blank = ink) => {
  const text = { type: "text", x: L.side, font: DISPLAY.name, color: ink }, big = { ...text, font_size: L.size, letter_spacing: Math.round(L.size * DISPLAY.tracking), line_height: LEADING };
  const first = L.wide ? LINES.wide : LINES.narrow, lines = first.split("\n").length - 1;
  return {
    size: [L.W, L.H], fill: paper, elements: [
      { ...text, y: L.nameY, font_size: L.small, text: name },
      { ...big, y: L.y, text: first.trim() },
      { ...big, y: L.y + lines * L.size * LEADING, color: blank, text: `${total}.` },
      { ...text, y: L.footY, font_size: L.small, text: DUE },
    ],
  };
};
export const FONT_FILES = [{ name: DISPLAY.name, src: DISPLAY.file }];
/** What Bloodmark itself says about the typo. */
export function complaint(engine: Engine) {
  const wrong = { version: 1, kind: "template", pages: [{ size: [600, 300], elements: [{ type: "text", x: 20, y: 20, text: "You owe us {{totl}}." }] }] };
  const { message, hint } = engine.check(wrong, { total: 3907.4 }).problems[0];
  return { message, hint: `${hint!.split("?")[0]}?` };
}

/** The engine turns numbers into amounts. One text with all of them is much quicker than one text for each. */
export function money(engine: Engine, due: number[]): string[] {
  const text = due.map((_, i) => `\${{number(due${i}, 2)}}`).join("|");
  const filled = engine.fill({ version: 1, kind: "template", pages: [{ size: [100, 100], elements: [{ type: "text", x: 0, y: 0, text }] }] }, Object.fromEntries(due.map((one, i) => [`due${i}`, one])));
  if (!filled.ok) throw new Error(filled.problems[0]?.message);
  return (filled.document as any).pages[0].elements[0].text.split("|");
}
