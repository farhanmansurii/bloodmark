/** Page numbers and a watermark, as elements to put on a page. */

export type Numbers = { place: "left" | "center" | "right"; top: boolean; from: number; style: "1" | "1 / 9" | "Page 1 of 9" };
export type Watermark = { text: string; color: string; opacity: number; slanted: boolean };

const n = (value: number) => Math.round(value * 100) / 100;

/** The page number of one page, 10 pt, 24 pt from the edge it stands on. `index` counts from 0, `from` is the first number, and the last number is `from + total - 1`. */
export function numberElement(cfg: Numbers, index: number, total: number, w: number, h: number): object {
  const number = cfg.from + index, last = cfg.from + Math.max(total, 1) - 1;
  const text = cfg.style === "1" ? `${number}` : cfg.style === "1 / 9" ? `${number} / ${last}` : `Page ${number} of ${last}`;
  return {
    type: "text", x: 24, y: n(cfg.top ? 24 : h - 24 - 12), max_width: n(Math.max(w - 48, 1)),
    align: cfg.place, font_size: 10, text,
  };
}

// How wide a letter is, in shares of the font size. A rough count is enough to keep the box on the page.
const wide = (ch: string) => ch === " " ? 0.28 : "ilj.,:;'|".includes(ch) ? 0.3 : "mwMW".includes(ch) ? 0.92 : ch >= "A" && ch <= "Z" ? 0.72 : 0.6;

/** One word across the middle of the page. The size is the largest that fits turned, also on a small or a very wide page. */
export function watermarkElement(mark: Watermark, w: number, h: number): object {
  const angle = mark.slanted ? 30 : 0, rad = (angle * Math.PI) / 180, sin = Math.sin(rad), cos = Math.cos(rad);
  const text = mark.text || " ", letters = [...text].reduce((sum, ch) => sum + wide(ch), 0) * 1.05;
  // The turned box must stay inside the page, with a little air at the edges.
  const size = Math.min((w * 0.96) / (letters * cos + 1.2 * sin), (h * 0.96) / (letters * sin + 1.2 * cos), Math.min(w, h) * 0.18);
  const width = Math.max(letters * size, size), height = size * 1.2;
  return {
    type: "text", x: n(w / 2 - width / 2), y: n(h / 2 - height / 2), max_width: n(width), align: "center",
    wrap: false, font_size: n(size), line_height: 1.2, color: mark.color,
    opacity: Math.min(1, Math.max(0, mark.opacity)), text,
    ...(angle ? { transform: { rotate: -angle, origin_x: n(w / 2), origin_y: n(h / 2) } } : {}),
  };
}
