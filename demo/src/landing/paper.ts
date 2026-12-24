/** Everything on the page that is drawn on the main thread: words, buttons and ink, each one a small Bloodmark document. */

import { paintPage, readPicture, type Box, type Engine, type Files } from "@bloodmark/core";
import { INK } from "./colors";
import { DISPLAY, measures, SMALLEST, TEXT } from "./type";

export type Node = Record<string, any>;
export type Page = { w: number; h: number; bg?: string; elements: Node[] };

export let engine: Engine;
export let files: Files;
export function useEngine(one: Engine, fonts: Files) {
  engine = one;
  files = fonts;
}

export const FONT_FILES = [DISPLAY, TEXT].map(({ name, file }) => ({ name, src: file }));
export const ratio = () => Math.min(devicePixelRatio || 1, 2);
/** The engine sets the top of the font at `y`. A browser shares the space of a line above and below the font, and so do these pages: this is the way from one to the other. */
export const rise = (font: string, font_size: number, line_height: number) => ((line_height - measures[font].rise - measures[font].fall) / 2) * font_size;
export const say = (id: string, text: string, x: number, y: number, font_size: number, more: Node = {}): Node => {
  const node: Node = { type: "text", id, text, x, font: TEXT.name, font_size, line_height: 1.4, color: INK, ...more };
  return { ...node, y: y + rise(node.font, font_size, node.line_height) };
};
export const shout = (id: string, text: string, x: number, y: number, font_size: number, more: Node = {}): Node => say(id, text, x, y, font_size, { font: font_size < SMALLEST ? TEXT.name : DISPLAY.name, line_height: 1.05, letter_spacing: font_size < SMALLEST ? 0 : Math.round(font_size * DISPLAY.tracking * 100) / 100, ...more });
export const ink = (d: string, fill: string): Node[] => (d ? [{ type: "path", d, fill }] : []);

/** A page with a `bg` is paper. A page without it is see-through. */
export const doc = (pages: Page[], fonts = true) => ({
  version: 1, kind: "document", ...(fonts && { font_files: FONT_FILES }),
  pages: pages.map(({ w, h, bg, elements }) => ({ size: [Math.max(36, w), Math.max(36, h)], margins: 0, elements: [...(bg ? [{ type: "rect", x: 0, y: 0, w, h, fill: bg }] : []), ...elements] })),
});
const boxes = (page: Page) => new Map<string, Box>(engine.bounds(doc([page]), 0, files).map((box) => [box.id, box]));
export const widthOf = (text: string, size: number, font = DISPLAY.name, letter_spacing = 0) => engine.bounds(doc([{ w: 5000, h: 400, elements: [say("t", text, 0, 0, size, { font, letter_spacing })] }]), 0, files)[0].w;


export function paint(canvas: HTMLCanvasElement, page: Page, fonts = true) {
  paintPage(canvas, readPicture(engine.render(doc([page], fonts), fonts ? files : undefined)), 0, 1, ratio(), undefined, false);
  Object.assign(canvas.style, { width: `${Math.max(36, page.w)}px`, height: `${Math.max(36, page.h)}px` });
  return canvas;
}
/** Paints a see-through page, and keeps only the part with something on it. A canvas as large as the window for a few words or one stroke would cost 20 MB. */
function paintPart(canvas: HTMLCanvasElement, page: Page, fonts = true) {
  const picture = readPicture(engine.render(doc([page], fonts), fonts ? files : undefined)), { ops, h } = picture.pages[0];
  let [x0, y0, x1, y1] = [Infinity, Infinity, -Infinity, -Infinity];
  // The built-in fonts come as words without a shape. No letter of them is wider than its size.
  for (const op of ops) if (op.text && !op.path.length) {
    x0 = Math.min(x0, op.x); x1 = Math.max(x1, Math.min(page.w, op.x + op.text.length * op.size));
    y0 = Math.min(y0, h - op.y - op.size); y1 = Math.max(y1, h - op.y + op.size * 0.35);
  }
  for (const op of ops) for (const { p } of op.path) for (let i = 0; i < p.length; i += 2) {
    x0 = Math.min(x0, p[i]); x1 = Math.max(x1, p[i]);
    y0 = Math.min(y0, h - p[i + 1]); y1 = Math.max(y1, h - p[i + 1]);
  }
  const x = Math.floor(Math.max(-50, x0)) - 3, y = Math.floor(Math.max(-50, y0)) - 3;
  const w = Math.ceil(Math.min(page.w + 50, x1)) + 3 - x, high = Math.ceil(Math.min(page.h + 50, y1)) + 3 - y;
  if (!(w > 0 && high > 0)) { canvas.width = canvas.height = 0; return canvas; }
  paintPage(canvas, picture, 0, 1, ratio(), { x, y, w, h: high }, false);
  Object.assign(canvas.style, { position: "absolute", left: `${x}px`, top: `${y}px`, width: `${w}px`, height: `${high}px` });
  return canvas;
}
/** One small canvas for each thing on the page. */
export const pieces = ({ w, h, elements }: Page) => elements.map((node) => paintPart(canvas("piece"), { w, h, elements: [node] }));

export function make<K extends keyof HTMLElementTagNameMap>(tag: K, more: Partial<HTMLElementTagNameMap[K]> = {}, ...inside: (globalThis.Node | string)[]): HTMLElementTagNameMap[K] {
  const made = Object.assign(document.createElement(tag), more);
  made.append(...inside);
  return made;
}
export const canvas = (className = "") => {
  const made = make("canvas", { className });
  made.setAttribute("aria-hidden", "true");
  return made;
};
export const place = (element: HTMLElement, x: number, y: number, w: number, h: number) => Object.assign(element.style, { left: `${x}px`, top: `${y}px`, width: `${w}px`, height: `${h}px` });

/** Real words exactly over the drawn ones, so they can be read aloud, selected and pressed. An `id` like `h2.run` says what they are. */
export function words(host: HTMLElement, page: Page, links: Record<string, string> = {}) {
  host.querySelectorAll(":scope > .words").forEach((old) => old.remove());
  const seen = boxes(page);
  for (const node of page.elements) {
    const [, tag, name] = /^(h1|h2|p|a)\.(.+)$/.exec(node.id ?? "") ?? [];
    const box = seen.get(node.id);
    if (!tag || !box) continue;
    const made = make(tag as "p", { className: "words", textContent: node.text });
    if (tag === "a") (made as unknown as HTMLAnchorElement).href = links[name];
    place(made, box.x, box.y - rise(node.font, node.font_size, node.line_height), Math.ceil(box.w) + 3, box.h);
    Object.assign(made.style, { font: `${node.font === DISPLAY.name ? DISPLAY.weight : TEXT.weight} ${node.font_size}px/${node.line_height} ${node.font}`, letterSpacing: `${node.letter_spacing ?? 0}px`, textAlign: node.align ?? "left" });
    host.append(made);
  }
}

/** A button with its own drawing, so it can move under the finger. */
export function button(text: string, onclick: () => void, look: { fill: string; color: string; w?: number }) {
  const w = look.w ?? Math.ceil(widthOf(text, 17, TEXT.name)) + (innerWidth < 700 ? 32 : 44), h = 48;
  const face = paint(canvas(), { w, h, elements: [{ type: "rect", x: 0, y: 0, w, h, fill: look.fill, radius: 2 }, say("", text, 0, 14, 17, { color: look.color, letter_spacing: 0, line_height: 1.2, max_width: w, align: "center" })] });
  const made = make("button", { type: "button", className: "button", onclick }, face, make("span", { className: "sr", textContent: text }));
  Object.assign(made.style, { width: `${w}px`, height: `${h}px` });
  return made;
}

export const listen = (text: string) => { document.getElementById("say")!.textContent = text; };
