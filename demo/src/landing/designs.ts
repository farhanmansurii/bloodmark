/** The twelve documents of the wall. They are pages of one template and share one line, the amount. */

import { FONT_FILES, invoice, type Layout } from "./letter";
import type { Kind } from "./guests";
import { INK, RED, WHITE } from "./colors";
import { DISPLAY } from "./type";

type Node = Record<string, any>;
type Box = { x: number; y: number; w: number; h: number };
const ink = "{{one.ink}}", art = "{{one.art}}", soft = "{{one.soft}}", paper = "{{one.paper}}";
const REPOSITORY = "https://github.com/farhanmansurii/bloodmark";

/** Positions are in units: a wide sheet is 600 high, a narrow one is 400 wide. */
type Sheet = { w: number; h: number; wide: boolean; pad: number; unit: number };
const text = (words: string, x: number, y: number, size: number, more: Node = {}): Node => ({ type: "text", text: words, x, y, font: DISPLAY.name, font_size: size, letter_spacing: size * DISPLAY.tracking, line_height: 1, color: ink, ...more });
const rect = (x: number, y: number, w: number, h: number, fill: string, more: Node = {}): Node => ({ type: "rect", x, y, w, h, fill, ...more });
const round = (x: number, y: number, r: number, fill: string, more: Node = {}): Node => ({ type: "ellipse", x: x - r, y: y - r, w: r * 2, h: r * 2, fill, ...more });
const shape = (points: number[][], fill: string): Node => ({ type: "polygon", points, fill });
const list = <T>(n: number, one: (i: number) => T) => Array.from({ length: n }, (_, i) => one(i));

/** The words on one side and the picture on the other. On a narrow sheet they are above each other. */
function split({ w, h, wide }: Sheet, part: number, first = false): [Box, Box] {
  const a = (wide ? w : h) * part, at = first ? 0 : (wide ? w : h) - a, rest = first ? a : 0;
  return wide ? [{ x: rest, y: 0, w: w - a, h }, { x: at, y: 0, w: a, h }] : [{ x: 0, y: rest, w, h: h - a }, { x: 0, y: at, w, h: a }];
}
function say({ pad, unit }: Sheet, { x, y, w, h }: Box, title: string, small: string, align = "left"): Node[] {
  const size = Math.min((w - 2 * pad) / unit, h * 0.34, 190), head = size * 0.62, top = y + pad + Math.max(0, h - pad * 2 - 50 - size - head) * 0.4, more = { max_width: w - 2 * pad + 4, align };
  return [text(title, x + pad, top, head, more), text("{{amount}}.", x + pad, top + head * 1.02, size, { ...more, color: "{{one.blank}}" }), text(small, x + pad, y + h - pad - 26, 26, more)];
}

const DESIGNS: ((s: Sheet) => Node[])[] = [
  function receipt(s) {
    const [left, { x, y, w, h }] = split(s, 0.4), a = x + w * 0.1, b = x + w * 0.88, end = y + h * 0.93, teeth = 12;
    const rows = Math.max(3, Math.floor((h * 0.93 - 190) / 38)), goods = ["Coffee", "Bread", "Oranges", "Stamps", "Batteries", "Soap", "Tea", "Rice", "Candles", "String"];
    return [
      rect(x, y, w, h, soft),
      shape([[a, y], [b, y], ...list(teeth + 1, (i) => [b - ((b - a) * i) / teeth, end + (i % 2 ? 12 : 0)])], paper),
      ...list(rows, (i) => text(goods[i % 10], a + 18, y + 40 + i * 38, 21)),
      ...list(rows, (i) => text(`${((i * 7) % 9) + 1}.${(i * 37) % 90 + 10}`, a + 18, y + 40 + i * 38, 21, { max_width: b - a - 36, align: "right" })),
      { type: "barcode", x: a + 18, y: end - 86, w: b - a - 36, h: 62, text: "{{one.code}}", color: ink },
      ...say(s, left, "You paid", "Receipt for {{one.name}}"),
    ];
  },
  function ticket(s) {
    const [left, { x, y, w, h }] = split(s, 0.3), q = Math.min(w, h) * 0.66;
    return [
      rect(x, y, w, h, art),
      s.wide ? { type: "line", x1: x, y1: 0, x2: x, y2: h, stroke: paper, stroke_width: 8, dash: [14, 12] } : { type: "line", x1: 0, y1: y, x2: w, y2: y, stroke: paper, stroke_width: 8, dash: [14, 12] },
      rect(x + (w - q) / 2 - 14, y + (h - q) / 2 - 14, q + 28, q + 28, WHITE),
      { type: "qr", x: x + (w - q) / 2, y: y + (h - q) / 2, w: q, level: "L", text: REPOSITORY, color: INK },
      ...say(s, left, "Admit one", "Ticket for {{one.name}}"),
    ];
  },
  function payslip(s) {
    const { w, h, pad } = s, high = h * 0.34, n = 12, step = (w - 2 * pad) / n;
    return [
      ...list(n, (i) => { const tall = high * (0.35 + 0.65 * ((i * i * 7 + i * 3) % 11) / 10); return rect(pad + i * step, h - (i === n - 1 ? high * 1.1 : tall), step * 0.78, i === n - 1 ? high * 1.1 : tall, i === n - 1 ? art : soft); }),
      ...say(s, { x: 0, y: 0, w, h: h - high * 1.1 }, "You earned", "Payslip for {{one.name}}"),
    ];
  },
  function voucher(s) {
    const [right, { x, y, w, h }] = split(s, 0.36, true);
    return [
      rect(x, y, w, h, art),
      ...list(5, (i): Node => { const cx = x + w * [0.5, 0.14, 0.86, 0.2, 0.84][i], cy = y + h * [0.5, 0.17, 0.2, 0.84, 0.8][i]; return { type: "star", cx, cy, r: Math.min(w, h) * [0.36, 0.1, 0.13, 0.12, 0.09][i], r2: Math.min(w, h) * [0.17, 0.05, 0.06, 0.055, 0.04][i], points: 5, fill: soft, transform: { rotate: [8, -14, 20, 30, 0][i], origin_x: cx, origin_y: cy } }; }),
      ...say(s, right, "All yours:", "Gift voucher for {{one.name}}"),
    ];
  },
  function parking(s) {
    const [right, { x, y, w, h }] = split(s, 0.34, true), size = Math.min(w, h) * 0.86, side = Math.min(w, h) * 0.8;
    return [
      rect(x + (w - side) / 2, y + (h - side) / 2, side, side, art, { radius: side * 0.12 }),
      text("P", x, y + (h - size) / 2 - size * 0.09, size, { color: WHITE, max_width: w, align: "center" }),
      ...say(s, right, "You parked", "Fine for {{one.name}}"),
    ];
  },
  function prize(s) {
    const { w, h } = s, far = w + h, cx = w / 2, cy = h * 0.46, rays = 18;
    return [
      { type: "group", clip: { type: "rect", x: 0, y: 0, w, h }, elements: list(rays, (i) => { const at = (Math.PI * 2 * i) / rays, to = at + Math.PI / rays; return shape([[cx, cy], [cx + Math.cos(at) * far, cy + Math.sin(at) * far], [cx + Math.cos(to) * far, cy + Math.sin(to) * far]], soft); }) },
      ...say(s, { x: 0, y: 0, w, h }, "You won", "First prize for {{one.name}}", "center"),
    ];
  },
  function price(s) {
    const { w, h, pad } = s, r = Math.min(w, h) * 0.09;
    return [
      round(w - pad - r * 1.4, pad + r * 1.4, r * 1.4, soft), round(w - pad - r * 1.4, pad + r * 1.4, r * 0.75, art),
      { type: "barcode", x: s.wide ? w * 0.6 : pad, y: h - pad - (s.wide ? 100 : 170), w: s.wide ? w * 0.4 - pad : w - 2 * pad, h: 100, text: "{{one.code}}", color: ink },
      ...say(s, { x: 0, y: 0, w, h }, "Only", s.wide ? "Kept for {{one.name}}" : "For {{one.name}}"),
    ];
  },
  function dinner(s) {
    const [left, { x, y, w, h }] = split(s, 0.4), r = Math.max(w, h) * (s.wide ? 0.46 : 0.52), cx = x + w * (s.wide ? 0.7 : 0.5), cy = y + h * (s.wide ? 0.5 : 0.66);
    return [
      { type: "group", clip: { type: "rect", x: 0, y: 0, w: s.w, h: s.h }, elements: [round(cx, cy, r, soft), round(cx, cy, r * 0.72, paper), round(cx, cy, r * 0.42, art), round(cx - r * 0.12, cy - r * 0.1, r * 0.13, soft), round(cx + r * 0.15, cy + r * 0.08, r * 0.1, soft)] },
      ...say(s, left, "Dinner was", "Table of {{one.name}}"),
    ];
  },
  function cheque(s) {
    const { w, h, pad } = s, wave = (n: number) => `M0 ${h * 0.72 + n * 11}${list(9, (i) => ` Q${((i + 0.5) * w) / 9} ${h * 0.72 + n * 11 + (i % 2 ? -1 : 1) * (18 + n * 7)} ${((i + 1) * w) / 9} ${h * 0.72 + n * 11}`).join("")}`;
    const x = w - pad - 230, y = h - pad - 30;
    return [
      ...list(12, (i) => ({ type: "path", d: wave(i), fill: "none", stroke: soft, stroke_width: 2.5 })),
      { type: "path", d: `M${x} ${y} C${x + 40} ${y - 90} ${x + 70} ${y - 60} ${x + 44} ${y} C${x + 90} ${y - 60} ${x + 110} ${y - 30} ${x + 104} ${y} C${x + 140} ${y - 50} ${x + 160} ${y + 14} ${x + 230} ${y - 26}`, fill: "none", stroke: art, stroke_width: 5, line_cap: "round" },
      ...say(s, { x: 0, y: 0, w, h: h * 0.7 }, "Please pay", "To {{one.name}}"),
    ];
  },
  function quote(s) {
    const [left, { x, y, w, h }] = split(s, 0.42), a = Math.min(w * 0.42, h * 0.4), cx = x + w * 0.47, floor = y + h, top = floor - a * 1.25;
    return [
      rect(cx - a * 0.8, top, a * 1.6, a * 1.25, soft), rect(cx + a * 0.36, top - a * 0.72, a * 0.22, a * 0.6, soft),
      shape([[cx - a, top], [cx, top - a * 0.85], [cx + a, top]], art),
      rect(cx - a * 0.55, top + a * 0.25, a * 0.38, a * 0.38, paper), rect(cx + a * 0.12, top + a * 0.35, a * 0.42, a * 0.9, art),
      ...say(s, left, "A new roof is", "Quote for {{one.name}}"),
    ];
  },
  function savings(s) {
    const { w, h } = s, rise = [0.1, 0.18, 0.14, 0.27, 0.33, 0.29, 0.42, 0.55, 0.5, 0.68, 0.86, 1], at = rise.map((n, i) => [(w * i) / 11.6, h - h * 0.08 - n * h * 0.32]);
    return [
      shape([...at, [w, at[11][1]], [w, h], [0, h]], soft),
      { type: "path", d: `M${at.map((one) => one.join(" ")).join(" L")}`, fill: "none", stroke: art, stroke_width: 7, line_join: "round" },
      round(at[11][0], at[11][1], 14, art),
      ...say(s, { x: 0, y: 0, w: s.wide ? w * 0.8 : w, h: h * 0.72 }, "You saved", "Savings of {{one.name}}"),
    ];
  },
];
export const COUNT = DESIGNS.length + 1;

const LENGTHS = new Set(["x", "y", "w", "h", "x1", "y1", "x2", "y2", "cx", "cy", "r", "r2", "radius", "font_size", "letter_spacing", "max_width", "stroke_width", "origin_x", "origin_y"]);
/** From units to points. */
const grow = (node: any, k: number): any => (Array.isArray(node) ? node.map((one) => grow(one, k)) : typeof node !== "object" ? node : Object.fromEntries(Object.entries(node).map(([key, value]) => {
  if (typeof value === "number") return [key, LENGTHS.has(key) ? value * k : value];
  if (key === "d") return [key, (value as string).replace(/-?[\d.]+(e-?\d+)?/g, (n) => (Number(n) * k).toFixed(2))];
  if (key === "dash" || (key === "points" && Array.isArray(value))) return [key, (value as any[]).map((one) => (Array.isArray(one) ? one.map((n) => n * k) : one * k))];
  return [key, grow(value, k)];
})));

/** The twelve pages in one template. Its line `each: "[one.total]"` is the one that they share: it gives the total the name `amount`. With `only` it holds one of the pages: the engine also checks what it does not print, and for a whole wall that takes long. */
export function template(L: Layout, only?: number) {
  const wide = L.wide, k = wide ? L.H / 600 : L.W / 400, sheet = { w: L.W / k, h: L.H / k, wide, pad: wide ? 40 : 24, unit: L.unit };
  const pages = [invoice(L, { name: "Invoice for {{one.name}}", ink, paper }, "{{amount}}", "{{one.blank}}"), ...DESIGNS.map((one) => ({ size: [L.W, L.H], fill: paper, elements: grow(one(sheet), k) }))];
  return { version: 1, kind: "template", font_files: FONT_FILES, pages: [{ type: "repeat", each: "people", as: "one", pages: [{ type: "repeat", each: "[one.total]", as: "amount", pages: only === undefined ? pages.map((page, i) => ({ type: "if", when: `one.design == ${i}`, pages: [page] })) : [pages[only]] }] }] };
}

/** Which document lies where. The same one never lies next to itself. */
export const designAt = (id: number, across: number) => ((id % across) * 5 + Math.floor(id / across) * 3 + ((Math.imul(id + 7, 2654435761) >>> 13) % 2) * 6) % COUNT;

const LOOKS = [
  [WHITE, INK, "#e6eaee"], [WHITE, INK, "#dcebf3"], ["#ffdf6b", "#2746d8", "#fff0b3"], [WHITE, "#0f7a52", "#cfeada"], ["#e6dffb", "#5b3bc4", "#f6d04d"], ["#dcecf7", "#2746d8", "#b9d6ea"],
  ["#ffe48a", "#b87400", "#fff1bd"], ["#ffd23f", INK, "#ffe998"], ["#fdf3e3", "#d98a1f", "#f3dcb6"], ["#e3f2e6", "#0f5c43", "#b5dcc0"], ["#dff0fa", "#c26a2c", "#a9cfe4"], ["#d3f0e2", "#0b6b4b", "#9fdcc0"],
];
/** The colours of one document. In the mark all of them are dark or red, so that it can be read from far away. */
export function look(design: number, kind: Kind) {
  if (kind === 1) return { paper: INK, ink: "#a9b1bf", blank: "#c6ccd6", art: "#4a5365", soft: "#2c323e" };
  if (kind === 2) return { paper: RED, ink: "#ffd3d6", blank: "#ffe3e5", art: "#9c0c15", soft: "#e0424c" };
  const [paper, art, soft] = LOOKS[design];
  return { paper, ink: INK, blank: INK, art, soft };
}
export const wrong = (design: number) => ({ ...look(design, 0), blank: RED });
export const stopped = { paper: RED, ink: WHITE, blank: WHITE, art: "#9c0c15", soft: "#e0424c" };
