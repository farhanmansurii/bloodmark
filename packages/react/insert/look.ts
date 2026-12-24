/** The look of a document, so that a new thing fits in: its ink, its colour and its letters. */

import type { Doc, Element } from "@bloodmark/editor";
import type { BlockGroup, Look } from "../blocks.ts";
import { readHex, toHsv } from "../color.ts";
import { kidsOf } from "../draw.ts";
import { number } from "../geometry.ts";

/** For a document that has no look yet. */
const PLAIN = { ink: "#1f2933", accent: "#2f6db3", font: "Helvetica", size: 11 };

const parts = (hex: string) => [1, 3, 5].map((at) => parseInt(hex.slice(at, at + 2), 16));
/** `share` of the second colour in the first one. */
export const mix = (a: string, b: string, share: number) =>
  `#${parts(a).map((value, i) => Math.round(value + (parts(b)[i] - value) * share).toString(16).padStart(2, "0")).join("")}`;
/** How bright a colour looks, from 0 to 1 (WCAG). */
export const light = (hex: string) => {
  const [r, g, b] = parts(hex).map((value) => { const share = value / 255; return share <= 0.04 ? share / 12.92 : ((share + 0.055) / 1.055) ** 2.4; });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
export const contrast = (a: string, b: string) => { const [low, high] = [light(a), light(b)].sort((x, y) => x - y); return (high + 0.05) / (low + 0.05); };
/** Words on a colour are white or nearly black, what reads better. */
export const wordsOn = (hex: string) => (contrast(hex, "#ffffff") >= 3 ? "#ffffff" : "#1f2933");

/** The light ground that goes with a colour. */
export const softOf = (accent: string) => mix(accent, "#ffffff", 0.86);

/** The key that counts most. */
function most<T>(counts: Map<T, number>): T | undefined {
  let best: [T, number] | undefined;
  for (const one of counts) if (!best || one[1] > best[1]) best = one;
  return best?.[0];
}

/** The bold letters that belong to a font, or the font itself. */
export function boldOf(doc: Doc, font: string): string {
  const names = ((doc.font_files ?? []) as { name: string }[]).map(({ name }) => name);
  return font === "Helvetica" ? "Helvetica-Bold" : [`${font} Bold`, `${font}-Bold`].find((name) => names.includes(name)) ?? font;
}

const known = new WeakMap<Doc, Look>();
/** One object for each look, so that the pictures in the panel know when nothing changed. */
const looks = new Map<string, Look>();

export function lookOf(doc: Doc): Look {
  const found = known.get(doc);
  if (found) return found;
  // Texts count with their letters, so the words of a page weigh more than its title.
  const texts = new Map<string, number>();
  const colours = new Map<string, number>();
  const add = (map: Map<string, number>, key: string, by: number) => map.set(key, (map.get(key) ?? 0) + by);
  const visit = (el: Element) => {
    kidsOf(el).forEach(visit);
    if (el.type === "text") {
      const color = readHex(String(el.color ?? "#000000"));
      // White words from a dark header would not show on the paper.
      if (color && light(color) < 0.4) add(texts, JSON.stringify([el.font ?? PLAIN.font, number(el.font_size, number(el.size, 12)), color]), String(el.text ?? "").length);
    }
    for (const key of ["fill", "stroke", "color", "header_fill"]) {
      const hex = typeof el[key] === "string" ? readHex(el[key] as string) : null;
      if (!hex) continue;
      const { s, v } = toHsv(hex);
      if (s >= 0.35 && v >= 0.4) add(colours, hex, 1);
    }
  };
  for (const page of doc.pages) page.elements.forEach(visit);
  const text = most(texts);
  const [font, size, ink] = (text ? JSON.parse(text) : [PLAIN.font, PLAIN.size, PLAIN.ink]) as [string, number, string];
  const accent = most(colours) ?? PLAIN.accent;
  const bold = boldOf(doc, font);
  const look = same({ ink, accent, soft: softOf(accent), font, bold, size: Math.min(16, Math.max(8, size)) });
  known.set(doc, look);
  return look;
}
function same(look: Look): Look {
  const key = JSON.stringify(look);
  return looks.get(key) ?? (looks.set(key, look), look);
}

/** The look for new words. A font from a PDF often has only the letters that the PDF used, so anything typed in it would be boxes. */
export function readable(look: Look, hasLetters: (font: string) => boolean): Look {
  if (!hasLetters(look.font)) return same({ ...look, font: "Helvetica", bold: "Helvetica-Bold" });
  return hasLetters(look.bold) ? look : same({ ...look, bold: look.font });
}

/** The same look on the ground of the panel, light or dark. Many shapes in one strong colour would shout, so they are a calm grey there. */
export function onPanel(look: Look, ink: string, sheet: string, group: BlockGroup): Look {
  let accent = group === "shapes" ? mix(ink, sheet, 0.42) : look.accent;
  for (let n = 0; n < 8 && contrast(accent, sheet) < 3; n += 1) accent = mix(accent, ink, 0.14);
  return { ...look, ink: mix(ink, sheet, 0.12), accent, soft: mix(accent, sheet, 0.8) };
}
