/** Shapes. Each one is an ordinary element. One with a part that must keep its proportions, such as the head of an arrow, is drawn again at a new size. */

import type { Element } from "@bloodmark/editor";
import type { Block, Box } from "../blocks.ts";

const fix = (value: number) => Math.round(value * 100) / 100;
/** Path data from words and numbers: `path("M", 0, 0, "L", w, h)`. */
export const path = (...parts: (string | number)[]) => parts.map((part) => (typeof part === "number" ? fix(part) : part)).join(" ");
/** How far the handles of a curve reach to make a quarter of a circle. */
const ROUND = 0.5523;

type Draw = (w: number, h: number) => string;
const shape = (id: string, name: string, words: string, draw: Draw, more: Partial<Block> & { rule?: "evenodd" } = {}): Block => {
  const { rule, ...rest } = more;
  return { id, name, words, group: "shapes", size: { w: 96, h: 96 }, make: (_, { w, h, look }) => ({ type: "path", d: draw(w, h), fill: look.accent, ...(rule ? { fill_rule: rule } : {}) }), ...rest };
};
/** Corners in shares of the box. */
const corners = (id: string, name: string, words: string, points: [number, number][], size = { w: 96, h: 96 }): Block => ({
  id, name, words, group: "shapes", size,
  make: (_, { w, h, look }) => ({ type: "polygon", points: points.map(([x, y]) => [fix(x * w), fix(y * h)]), fill: look.accent }),
});
/** The corners of an even shape that touches all sides of its box. The first corner points up. In a star every second one lies further inside. */
function even(count: number, turn = 0, inner = 1): [number, number][] {
  const points = Array.from({ length: count }, (_, i): [number, number] => { const angle = ((i + turn) / count) * 2 * Math.PI; const far = i % 2 ? inner : 1; return [far * Math.sin(angle), -far * Math.cos(angle)]; });
  const [xs, ys] = [points.map(([x]) => x), points.map(([, y]) => y)];
  const [left, top] = [Math.min(...xs), Math.min(...ys)];
  const [wide, high] = [Math.max(...xs) - left, Math.max(...ys) - top];
  return points.map(([x, y]) => [(x - left) / wide, (y - top) / high]);
}
/** In a box with other sides a star is a polygon, because a star has only one size. */
const star = (id: string, name: string, words: string, points: number, inner: number, r = 48): Block => ({
  id, name, words, group: "shapes", size: { w: 2 * r, h: 2 * r }, keepRatio: true,
  make: (_, { w, h, look }) => (Math.abs(w - h) < 1
    ? { type: "star", cx: fix(w / 2), cy: fix(h / 2), r: fix(w / 2), r2: fix((w / 2) * inner), points, fill: look.accent }
    : { type: "polygon", points: even(2 * points, 0, inner).map(([x, y]) => [fix(x * w), fix(y * h)]), fill: look.accent }),
});

/** A closed line around the middle whose distance goes up and down, such as a seal. */
function wave(w: number, h: number, count: number, depth: number): string {
  const at = (i: number, far: number) => { const angle = (i / (2 * count)) * 2 * Math.PI; return [w / 2 + (w / 2) * far * Math.sin(angle), h / 2 - (h / 2) * far * Math.cos(angle)] as const; };
  const parts: (string | number)[] = ["M", ...at(1, 1 - depth)];
  for (let i = 1; i < 2 * count; i += 2) {
    const [a, b, end] = [at(i + 0.36, 1.035), at(i + 1.64, 1.035), at(i + 2, 1 - depth)];
    parts.push("C", ...a, ...b, ...end);
  }
  return path(...parts, "Z");
}

/** Four arrows in one: `turn` counts quarter turns from the right. */
const arrow = (id: string, name: string, turn: number, head = 0.42): Block => ({
  id, name, words: "block fat way direction pointer", group: "shapes", size: turn % 2 ? { w: 64, h: 110 } : { w: 110, h: 64 }, form: [],
  make: (_, { w, h, look }) => {
    const [long, wide] = turn % 2 ? [h, w] : [w, h];
    const tip = Math.min(long * 0.8, wide * (head / 0.5) * 0.72);
    const side = wide * 0.24;
    const own: [number, number][] = [[0, side], [long - tip, side], [long - tip, 0], [long, wide / 2], [long - tip, wide], [long - tip, wide - side], [0, wide - side]];
    const at = ([x, y]: [number, number]) => (turn === 0 ? [x, y] : turn === 1 ? [y, x] : turn === 2 ? [long - x, y] : [y, long - x]).map(fix);
    return { type: "polygon", points: own.map(at), fill: look.accent };
  },
});

/** A box with round corners and a tail at its foot. The corners and the tail keep their size. */
function bubble(w: number, h: number, radius: number): string {
  const tail = Math.min(h * 0.3, 20);
  const low = h - tail;
  const r = Math.min(radius, w / 2, low / 2);
  const k = r * (1 - ROUND);
  const [from, to] = [w * 0.2 + tail * 1.05, w * 0.2];
  return path("M", r, 0, "L", w - r, 0, "C", w - k, 0, w, k, w, r, "L", w, low - r, "C", w, low - k, w - k, low, w - r, low, "L", Math.max(from, r), low, "L", Math.max(to, r) - tail * 0.35, h, "L", Math.max(to, r), low, "L", r, low, "C", k, low, 0, low - k, 0, low - r, "L", 0, r, "C", 0, k, k, 0, r, 0, "Z");
}

export const SHAPES: Block[] = [
  { id: "rect", name: "Rectangle", words: "box square area ground", group: "shapes", size: { w: 140, h: 90 }, picture: { w: 96, h: 74 }, make: (_, { w, h, look }) => ({ type: "rect", x: 0, y: 0, w: fix(w), h: fix(h), fill: look.accent }) },
  { id: "round-rect", name: "Round corners", words: "box rectangle card soft area", group: "shapes", size: { w: 140, h: 90 }, picture: { w: 96, h: 74 }, make: (_, { w, h, look }) => ({ type: "rect", x: 0, y: 0, w: fix(w), h: fix(h), radius: fix(Math.min(w, h) * 0.17), fill: look.accent }) },
  { id: "circle", name: "Circle", words: "ellipse oval round dot disc", group: "shapes", size: { w: 96, h: 96 }, make: (_, { w, h, look }) => ({ type: "ellipse", x: 0, y: 0, w: fix(w), h: fix(h), fill: look.accent }) },
  shape("half-circle", "Half circle", "semicircle dome arch round", (w, h) => path("M", 0, h, "C", 0, h * (1 - ROUND), w * 0.5 * (1 - ROUND), 0, w / 2, 0, "C", w * 0.5 * (1 + ROUND), 0, w, h * (1 - ROUND), w, h, "Z"), { size: { w: 110, h: 55 } }),
  shape("quarter-circle", "Quarter circle", "corner pie round", (w, h) => path("M", 0, h, "L", 0, 0, "C", w * ROUND, 0, w, h * (1 - ROUND), w, h, "Z"), { size: { w: 80, h: 80 } }),
  shape("ring-shape", "Ring", "donut circle hole round", (w, h) => {
    const by = Math.min(w, h) * 0.17;
    const oval = (x: number, y: number, a: number, b: number) => ["M", x + a, y, "C", x + a * (1 + ROUND), y, x + 2 * a, y + b * (1 - ROUND), x + 2 * a, y + b, "C", x + 2 * a, y + b * (1 + ROUND), x + a * (1 + ROUND), y + 2 * b, x + a, y + 2 * b, "C", x + a * (1 - ROUND), y + 2 * b, x, y + b * (1 + ROUND), x, y + b, "C", x, y + b * (1 - ROUND), x + a * (1 - ROUND), y, x + a, y, "Z"];
    return path(...oval(0, 0, w / 2, h / 2), ...oval(by, by, w / 2 - by, h / 2 - by));
  }, { form: [], rule: "evenodd" }),
  corners("triangle", "Triangle", "up mountain", [[0.5, 0], [1, 1], [0, 1]], { w: 104, h: 90 }),
  corners("right-triangle", "Triangle with a right angle", "corner ramp", [[0, 0], [1, 1], [0, 1]], { w: 90, h: 90 }),
  corners("diamond", "Diamond", "rhombus square turned", [[0.5, 0], [1, 0.5], [0.5, 1], [0, 0.5]]),
  corners("slanted", "Slanted box", "parallelogram skew", [[0.24, 0], [1, 0], [0.76, 1], [0, 1]], { w: 120, h: 72 }),
  corners("pentagon", "Pentagon", "five corners", even(5), { w: 96, h: 91 }),
  corners("hexagon", "Hexagon", "six corners honeycomb", even(6), { w: 86, h: 99 }),
  corners("octagon", "Octagon", "eight corners stop", even(8, 0.5)),
  star("star-4", "Star with 4 points", "sparkle shine", 4, 0.34),
  star("star", "Star", "five points favourite", 5, 0.45),
  star("star-8", "Star with 8 points", "burst", 8, 0.6),
  star("star-12", "Star with 12 points", "burst price sun", 12, 0.74),
  shape("seal", "Seal", "badge stamp medal scallop flower", (w, h) => wave(w, h, 12, 0.11)),
  shape("heart", "Heart", "love like", (w, h) => path("M", w * 0.5, h * 0.22, "C", w * 0.45, h * 0.08, w * 0.35, 0, w * 0.25, 0, "C", w * 0.1, 0, 0, h * 0.13, 0, h * 0.3, "C", 0, h * 0.6, w * 0.26, h * 0.79, w * 0.5, h, "C", w * 0.74, h * 0.79, w, h * 0.6, w, h * 0.3, "C", w, h * 0.13, w * 0.9, 0, w * 0.75, 0, "C", w * 0.65, 0, w * 0.55, h * 0.08, w * 0.5, h * 0.22, "Z"), { size: { w: 96, h: 88 } }),
  shape("drop", "Drop", "water rain oil", (w, h) => path("M", w * 0.5, 0, "C", w * 0.62, h * 0.18, w, h * 0.42, w, h * 0.645, "C", w, h * 0.84, w * 0.776, h, w * 0.5, h, "C", w * 0.224, h, 0, h * 0.84, 0, h * 0.645, "C", 0, h * 0.42, w * 0.38, h * 0.18, w * 0.5, 0, "Z"), { size: { w: 72, h: 100 } }),
  shape("leaf", "Leaf", "plant green nature", (w, h) => path("M", 0, h, "L", 0, h * 0.5, "C", 0, h * 0.224, w * 0.224, 0, w * 0.5, 0, "L", w, 0, "L", w, h * 0.5, "C", w, h * 0.776, w * 0.776, h, w * 0.5, h, "Z"), { size: { w: 88, h: 88 } }),
  shape("cloud", "Cloud", "weather sky", (w, h) => path("M", w * 0.235, h, "C", w * 0.105, h, 0, h * 0.86, 0, h * 0.69, "C", 0, h * 0.54, w * 0.078, h * 0.415, w * 0.185, h * 0.385, "C", w * 0.205, h * 0.165, w * 0.325, 0, w * 0.47, 0, "C", w * 0.588, 0, w * 0.69, h * 0.105, w * 0.735, h * 0.262, "C", w * 0.752, h * 0.256, w * 0.768, h * 0.254, w * 0.785, h * 0.254, "C", w * 0.905, h * 0.254, w, h * 0.42, w, h * 0.627, "C", w, h * 0.833, w * 0.905, h, w * 0.785, h, "Z"), { size: { w: 120, h: 74 } }),
  shape("plus", "Plus", "add cross health", (w, h) => {
    const by = Math.min(w, h) * 0.32;
    const [x1, x2, y1, y2] = [(w - by) / 2, (w + by) / 2, (h - by) / 2, (h + by) / 2];
    return path("M", x1, 0, "L", x2, 0, "L", x2, y1, "L", w, y1, "L", w, y2, "L", x2, y2, "L", x2, h, "L", x1, h, "L", x1, y2, "L", 0, y2, "L", 0, y1, "L", x1, y1, "Z");
  }, { size: { w: 88, h: 88 }, form: [] }),
  shape("cross", "Cross", "x no wrong close", (w, h) => {
    const by = Math.min(w, h) * 0.2;
    const [mx, my] = [w / 2, h / 2];
    return path("M", by, 0, "L", mx, my - by, "L", w - by, 0, "L", w, by, "L", mx + by, my, "L", w, h - by, "L", w - by, h, "L", mx, my + by, "L", by, h, "L", 0, h - by, "L", mx - by, my, "L", 0, by, "Z");
  }, { size: { w: 80, h: 80 }, form: [] }),
  arrow("arrow-right", "Arrow to the right", 0),
  arrow("arrow-left", "Arrow to the left", 2),
  arrow("arrow-up", "Arrow up", 3),
  arrow("arrow-down", "Arrow down", 1),
  { id: "chevron", name: "Chevron", words: "arrow step process", group: "shapes", size: { w: 110, h: 64 }, form: [], make: (_, { w, h, look }) => { const by = Math.min(h * 0.42, w * 0.45); return { type: "polygon", points: [[0, 0], [w - by, 0], [w, h / 2], [w - by, h], [0, h], [by, h / 2]].map((p) => p.map(fix)), fill: look.accent }; } },
  shape("bubble", "Speech bubble", "talk say chat comment", (w, h) => bubble(w, h, 12), { size: { w: 120, h: 88 }, form: [] }),
  shape("bubble-round", "Round speech bubble", "talk say chat comment", (w, h) => {
    const low = h * 0.84;
    return path("M", w * 0.5, 0, "C", w * 0.776, 0, w, low * 0.224, w, low * 0.5, "C", w, low * 0.776, w * 0.776, low, w * 0.5, low, "C", w * 0.44, low, w * 0.385, low * 0.99, w * 0.333, low * 0.971, "C", w * 0.27, h * 0.945, w * 0.18, h, w * 0.09, h, "C", w * 0.14, h * 0.93, w * 0.16, h * 0.86, w * 0.148, low * 0.855, "C", w * 0.057, low * 0.764, 0, low * 0.64, 0, low * 0.5, "C", 0, low * 0.224, w * 0.224, 0, w * 0.5, 0, "Z");
  }, { size: { w: 116, h: 92 } }),
  shape("bubble-thought", "Thought", "think dream bubble cloud", (w, h) => {
    const low = h * 0.76;
    const dot = (x: number, y: number, r: number) => ["M", x + r, y, "C", x + r, y + r * ROUND, x + r * ROUND, y + r, x, y + r, "C", x - r * ROUND, y + r, x - r, y + r * ROUND, x - r, y, "C", x - r, y - r * ROUND, x - r * ROUND, y - r, x, y - r, "C", x + r * ROUND, y - r, x + r, y - r * ROUND, x + r, y, "Z"];
    const s = Math.min(w, h);
    return `${wave(w, low, 8, 0.13)} ${path(...dot(w * 0.27, h * 0.845, s * 0.075), ...dot(w * 0.16, h * 0.955, s * 0.043))}`;
  }, { size: { w: 116, h: 96 }, form: [] }),
  shape("tag", "Tag", "label price", (w, h) => {
    const by = Math.min(h * 0.5, w * 0.4);
    const [x, y, r] = [by * 0.95, h / 2, h * 0.095];
    return path("M", by, 0, "L", w, 0, "L", w, h, "L", by, h, "L", 0, h / 2, "Z", "M", x + r, y, "C", x + r, y + r * ROUND, x + r * ROUND, y + r, x, y + r, "C", x - r * ROUND, y + r, x - r, y + r * ROUND, x - r, y, "C", x - r, y - r * ROUND, x - r * ROUND, y - r, x, y - r, "C", x + r * ROUND, y - r, x + r, y - r * ROUND, x + r, y, "Z");
  }, { size: { w: 118, h: 56 }, form: [], rule: "evenodd" }),
  shape("ribbon", "Ribbon", "banner flag award strip", (w, h) => {
    const by = Math.min(h * 0.42, w * 0.2);
    return path("M", 0, 0, "L", w, 0, "L", w - by, h / 2, "L", w, h, "L", 0, h, "L", by, h / 2, "Z");
  }, { size: { w: 200, h: 44 }, picture: { w: 116, h: 44 }, form: [] }),
  shape("shield", "Shield", "safe guard protect crest", (w, h) => path("M", w * 0.5, 0, "C", w * 0.64, h * 0.085, w * 0.82, h * 0.13, w, h * 0.13, "L", w, h * 0.48, "C", w, h * 0.72, w * 0.8, h * 0.9, w * 0.5, h, "C", w * 0.2, h * 0.9, 0, h * 0.72, 0, h * 0.48, "L", 0, h * 0.13, "C", w * 0.18, h * 0.13, w * 0.36, h * 0.085, w * 0.5, 0, "Z"), { size: { w: 82, h: 96 } }),
];

/** An element that can have another shape: an area, not a line. */
export const isShape = (el: Element) => ["rect", "ellipse", "circle", "star", "polygon"].includes(el.type) || (el.type === "path" && (el.fill ?? "none") !== "none");
export type { Box };
