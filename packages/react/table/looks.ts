/** Ready looks for a table. They are mixed from the ink and the colour of the document, so a table fits in at once. */

import { patchOf, type Table } from "@bloodmark/editor/table";
import type { Element, Json } from "@bloodmark/editor";
import type { Look } from "../blocks.ts";
import { contrast, mix, wordsOn } from "../insert/look.ts";

type Keys = Record<string, Json>;
export type TableLook = { id: string; name: string; make: (look: Look) => Keys };

/** What a look decides. The letters, the widths and the heights stay, so nothing on the page moves when people try one. */
export const KEYS = ["header_fill", "header_color", "border", "rule_color", "column_rules", "stripe", "radius"];

/** A tint of the ink: 0 is the ink, 1 is white. */
const tint = ({ ink }: Look, by: number) => mix(ink, "#ffffff", by);
/** The colour of the document, dark enough for words on white. */
function strong({ accent, ink }: Look): string {
  let color = accent;
  for (let n = 0; n < 8 && contrast(color, "#ffffff") < 4.5; n += 1) color = mix(color, ink, 0.2);
  return color;
}

export const LOOKS: TableLook[] = [
  { id: "clean", name: "Clean", make: (look) => ({ border: false, header_fill: "none", header_color: tint(look, 0.3), rule_color: tint(look, 0.86) }) },
  { id: "lines", name: "Lines", make: (look) => ({ border: false, header_fill: "none", header_color: look.ink, rule_color: tint(look, 0.45) }) },
  { id: "boxed", name: "Boxed", make: (look) => ({ header_fill: tint(look, 0.94), header_color: look.ink, rule_color: tint(look, 0.76), column_rules: tint(look, 0.76) }) },
  { id: "stripes", name: "Stripes", make: (look) => ({ border: false, header_fill: "none", header_color: strong(look), rule_color: "none", stripe: mix(look.accent, "#ffffff", 0.92) }) },
  { id: "dark", name: "Dark head", make: (look) => ({ border: false, header_fill: look.ink, header_color: wordsOn(look.ink), rule_color: tint(look, 0.86) }) },
  { id: "soft", name: "Soft", make: (look) => ({ header_fill: look.soft, header_color: strong(look), rule_color: mix(look.accent, "#ffffff", 0.8), radius: 6 }) },
];

export const withLook = (table: Table, keys: Keys): Table => ({ ...table, ...Object.fromEntries(KEYS.map((key) => [key, keys[key]])) }) as Table;
/** The change that gives a table a look. */
export const lookPatch = (table: Table, keys: Keys) => patchOf(table as Element, withLook(table, keys) as Element);
/** The ready look that a table has now. */
export const lookIn = (table: Table, look: Look): string | null =>
  LOOKS.find(({ make }) => { const keys = make(look); return KEYS.every((key) => (keys[key] ?? null) === (table[key] ?? null)); })?.id ?? null;
