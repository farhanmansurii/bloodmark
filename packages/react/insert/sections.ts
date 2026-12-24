/** How the tab Insert sorts what people can put on a page: a few sections, and small groups in them. */

import type { Block, BlockGroup } from "../blocks.ts";
import type { IconName } from "../ui";

/** `rows`: a picture with its name beside it. `named`: with its name below. `dense`: only pictures, the name is a tip. `says`: texts in their real look. */
export type Kind = "says" | "dense" | "named" | "rows";
export type Part = { title: string; ids: string[] };
export type Section = { group: BlockGroup; title: string; icon: IconName; kind: Kind; parts?: Part[]; /** The one block that stands for all. The others are looks that people give it later, and the search still finds them. */ only?: string };

const part = (title: string, ids: string): Part => ({ title, ids: ids.split(" ") });
const icons = (title: string, ids: string): Part => ({ title, ids: ids.split(" ").map((id) => `icon-${id}`) });

export const SECTIONS: Section[] = [
  { group: "text", title: "Text", icon: "text", kind: "says", only: "text" },
  { group: "shapes", title: "Shapes", icon: "triangle", kind: "dense", parts: [
    part("Basic", "rect round-rect circle half-circle quarter-circle ring-shape triangle right-triangle diamond slanted pentagon hexagon octagon"),
    part("Stars", "star-4 star star-8 star-12 seal"),
    part("Arrows", "arrow-right arrow-left arrow-up arrow-down chevron"),
    part("Speech and labels", "bubble bubble-round bubble-thought tag ribbon"),
    part("Symbols", "heart drop leaf cloud plus cross shield"),
  ] },
  { group: "lines", title: "Lines", icon: "line", kind: "rows", parts: [
    part("Lines", "line line-dashed line-dotted"),
    part("Arrows", "arrow arrow-double arrow-dot elbow curve"),
  ] },
  { group: "images", title: "Images", icon: "image", kind: "named" },
  { group: "data", title: "Tables", icon: "table", kind: "named" },
  { group: "blocks", title: "Blocks", icon: "blocks", kind: "named", parts: [
    part("Numbers", "ring number progress rating"),
    part("Plans and dates", "steps timeline calendar date"),
    part("Layout", "note-box columns divider"),
    part("Signing", "sign-here stamp stamp-round"),
    part("Codes", "qr barcode"),
  ] },
  { group: "icons", title: "Icons", icon: "star", kind: "dense", parts: [
    icons("Contact", "phone mobile mail chat send globe place map link wifi"),
    icons("Signs", "tick tick-circle cross cross-circle add info question warning heart star flag search lock key shield"),
    icons("Work", "suitcase calendar clock bell megaphone file folder book pencil printer chart trend pie tool gear"),
    icons("People and places", "person people smile thumb house building factory shop school cup food"),
    icons("Shopping", "box gift bag cart tag card coins trophy medal"),
    icons("Travel", "truck car boat bicycle"),
    icons("Nature and energy", "sun moon cloud drop flame leaf tree mountain bolt plug bulb"),
    icons("Media", "eye camera photo play music"),
    icons("Arrows", "to-right to-left to-top to-bottom out again download"),
  ] },
];

/** The blocks of a section in its groups. What no group names, such as the block of an app, comes last. */
export function partsOf({ group, parts = [] }: Section, blocks: Block[]): { title: string; list: Block[] }[] {
  const left = new Map(blocks.filter((block) => block.group === group).map((block) => [block.id, block]));
  const named = parts.map(({ title, ids }) => ({ title, list: ids.flatMap((id) => { const block = left.get(id); left.delete(id); return block ?? []; }) }));
  return [...named, { title: parts.length ? "More" : "", list: [...left.values()] }].filter(({ list }) => list.length);
}
