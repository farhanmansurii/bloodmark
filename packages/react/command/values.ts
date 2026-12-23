/** Reads the value that people type next to a command: "size 16", "x 2 cm", "turn 45". */

import type { Input } from "../actions.ts";
import { round } from "../geometry.ts";

/** What one of them is in points. The other units are kinds of their own. */
const LENGTHS: Record<string, number> = { mm: 72 / 25.4, cm: 720 / 25.4, in: 72, pt: 1, px: 0.75 };
const UNITS: [RegExp, string][] = [[/^(?:"|in.*)$/, "in"], [/^p(?:t|oint).*$/, "pt"], [/^percent$/, "%"], [/^deg.*$/, "°"]];
const NUMBER = /(^|[\s:=,])([+-]?(?:\d+(?:[.,]\d+)?|[.,]\d+))\s*(mm|cm|in(?:ch(?:es)?)?|"|pt|points?|px|%|percent|°|deg(?:rees?)?)?(?=$|[\s,;])/i;

export type Typed = { number: number; unit: string; /** What stands around the number. */ rest: string };

export function numberIn(query: string): Typed | null {
  // "x20" is two things, "a5" is one.
  const text = query.replace(/\b([xywh])(?=\d)/gi, "$1 ");
  const found = NUMBER.exec(text);
  if (!found) return null;
  const unit = (found[3] ?? "").toLowerCase();
  return {
    number: Number(found[2].replace(",", ".")), unit: UNITS.find(([names]) => names.test(unit))?.[1] ?? unit,
    rest: `${text.slice(0, found.index)} ${text.slice(found.index + found[0].length)}`.trim(),
  };
}

/** The number as a command wants it. Null when it is another kind: a turn is not in millimetres. */
export function inUnit({ number, unit }: Omit<Typed, "rest">, wanted = ""): number | null {
  if (!unit || unit === wanted) return number;
  return LENGTHS[unit] && LENGTHS[wanted] ? round((number * LENGTHS[unit]) / LENGTHS[wanted]) : null;
}

/** `16 pt`, `45°`, `50%`. */
export const written = (number: number, unit = "") => `${round(number)}${/^\w/.test(unit) ? " " : ""}${unit}`;

type NumberInput = Extract<Input, { type: "number" }>;
/** Keeps a number inside its limits, and says when it is one of them. */
export function within(number: number, { min = -Infinity, max = Infinity }: NumberInput): { number: number; limit?: "least" | "most" } {
  return number < min ? { number: min, limit: "least" } : number > max ? { number: max, limit: "most" } : { number };
}
