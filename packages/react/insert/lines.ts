/** Lines and arrows. */

import type { Element } from "@bloodmark/editor";
import type { Block, Look } from "../blocks.ts";
import { path } from "./shapes.ts";

const W = 160;
/** On its picture a line is short and strong. */
const small = { w: 40, h: 0 };

const line = (id: string, name: string, words: string, more: Partial<Element> = {}): Block => ({
  id, name, words, group: "lines", size: { w: W, h: 0 }, picture: small,
  make: (_, { w, h, look }) => ({ type: "line", x1: 0, y1: 0, x2: w, y2: h, stroke: look.ink, stroke_width: 1.5, ...more }),
});
const drawn = (id: string, name: string, words: string, h: number, draw: (w: number, h: number) => string, more: Partial<Element> = {}): Block => ({
  id, name, words, group: "lines", size: { w: 120, h }, picture: { w: 40, h: 18 },
  make: (_, { w, h: high, look }: { w: number; h: number; look: Look }) => ({ type: "path", d: draw(w, high), fill: "none", stroke: look.ink, stroke_width: 1.5, line_cap: "round", line_join: "round", ...more }),
});

export const LINES: Block[] = [
  line("line", "Line", "rule stroke"),
  line("line-dashed", "Dashed line", "rule stroke gaps", { dash: [6, 4] }),
  line("line-dotted", "Dotted line", "rule stroke dots points", { dash: [0, 5], line_cap: "round", stroke_width: 2 }),
  line("arrow", "Arrow", "pointer way line", { end: "arrow" }),
  line("arrow-double", "Arrow on both ends", "double pointer way line size", { start: "arrow", end: "arrow" }),
  line("arrow-dot", "Arrow from a dot", "pointer way line", { start: "dot", end: "triangle" }),
  drawn("elbow", "Arrow with a corner", "elbow connector line bent", 60, (w, h) => path("M", 0, 0, "L", w / 2, 0, "L", w / 2, h, "L", w, h), { end: "arrow", line_join: "miter" }),
  drawn("curve", "Curved arrow", "bow bend line pointer", 60, (w, h) => path("M", 0, h, "C", w * 0.12, h * 0.2, w * 0.55, -h * 0.12, w, h * 0.12), { end: "arrow" }),
];
