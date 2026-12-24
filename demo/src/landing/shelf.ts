/** The ready designs, all at one scale, so a ticket is as small beside the poster as it really is. */

import { EXAMPLES } from "../playground/examples";
import type { Layout } from "./letter";
import { clamp } from "./motion";
import { canvas, make, pieces, place, ratio, say, shout, widthOf, words, type Node, type Page } from "./paper";
import { TEXT } from "./type";
import type { Printer } from "./printer";

/** Two rows that are equally long, one row for India, and pairs on a narrow window. */
const WIDE = [["poster", "report", "year", "parts", "certificate"], ["letter", "badges", "menu", "ticket", "course", "card"], ["gst", "rent", "salary", "biodata", "upi"]];
const NARROW = [["poster", "report", "year"], ["parts", "certificate", "letter"], ["badges", "menu", "ticket"], ["course", "card"], ["gst", "rent", "salary"], ["biodata", "upi"]];
const find = (id: string) => EXAMPLES.find((one) => one.id === id)!;
const sizeOf = (id: string) => find(id).size ?? [595.28, 841.89];

export function shelf(host: HTMLElement, printer: Printer) {
  let L: Layout;
  let shown: { id: string; name: string; x: number; y: number; w: number; h: number }[] = [];
  let high = 0, asked = false;
  const drawn = new Map<string, HTMLCanvasElement>();

  function measure() {
    const { W, H, wide, side } = L, rows = wide ? WIDE : NARROW, name = wide ? 17 : 15;
    const long = Math.max(...rows.map((row) => row.reduce((sum, id) => sum + sizeOf(id)[0], 0))), most = Math.max(...rows.map((row) => row.length));
    const big = wide ? Math.round(clamp(W * 0.052, 44, 92)) : 38, top = wide ? Math.round(H * 0.08) : 48, lead = wide ? 19 : 16, head = top + big * (wide ? 1.15 : 2.1) + lead * 1.42 * (wide ? 1 : 3) + (wide ? 52 : 36);
    const tall = rows.reduce((sum, row) => sum + Math.max(...row.map((id) => sizeOf(id)[1])), 0), below = name * 1.4 + (wide ? 46 : 30);
    // Wide, two rows fit in one window.
    const scale = Math.min((W - 2 * side - (wide ? W * 0.022 : 16) * (most - 1)) / long, wide ? Math.max(0.2, (H * 1.7 - head - rows.length * below) / tall) : 1);
    let y = head;
    shown = rows.flatMap((row) => {
      const high = Math.max(...row.map((id) => sizeOf(id)[1])) * scale;
      const gap = row.length < most && !wide ? 16 : (W - 2 * side - row.reduce((sum, id) => sum + sizeOf(id)[0] * scale, 0)) / (row.length - 1);
      let x = side;
      const all = row.map((id) => {
        const [w, h] = sizeOf(id).map((n) => n * scale), at = { id, name: find(id).name, x, y: y + high - h, w, h };
        x += w + gap;
        return at;
      });
      y += high + below;
      return all;
    });
    high = Math.round(y + (wide ? 20 : 10));
    return { big, top, lead, name };
  }
  function nodes(): Node[] {
    const m = measure(), { W, side, wide } = L;
    return [
      shout("h2.shelf", wide ? "Making another one?" : "Making\nanother one?", side, m.top, m.big),
      say("p.shelf", "Start with one of sixteen templates, all at the same scale. Five are made for India. Change the words, pictures and numbers.", side, m.top + m.big * (wide ? 1.15 : 2.1) + 14, m.lead, { max_width: W - 2 * side }),
      ...shown.map(({ id, name, x, y, h }) => say(`name.${id}`, name, x, y + h + 12, m.name, { line_height: 1.4 })),
    ];
  }
  const show = (id: string) => {
    const link = host.querySelector(`[data-id="${id}"]`), sheet = drawn.get(id);
    if (link && sheet) { link.prepend(sheet); requestAnimationFrame(() => link.classList.add("there")); }
  };
  function build(layout: Layout) {
    L = layout;
    host.replaceChildren();
    const elements = nodes(), page: Page = { w: L.W, h: high, elements };
    host.style.height = `${high}px`;
    host.append(...pieces(page));
    words(host, page);
    for (const [nth, { id, name, x, y, w, h }] of shown.entries()) {
      const link = make("a", { className: "design", href: `playground.html?example=${id}` }, make("span", { className: "sr", textContent: name }));
      link.dataset.id = id;
      link.style.setProperty("--nth", String(nth));
      link.addEventListener("transitionend", () => link.classList.add("landed"), { once: true });
      place(link, x, y, w, h + 40);
      link.style.setProperty("--high", `${h}px`);
      link.style.setProperty("--long", `${widthOf(name, L.wide ? 17 : 15, TEXT.name)}px`);
      host.append(link);
      show(id);
    }
  }
  return {
    build,
    /** Draws them when the visitor comes near, one after the other. */
    async open() {
      if (asked) return;
      asked = true;
      await Promise.all(shown.map(async ({ id, h }) => {
        try {
          const { sheet } = await printer.ask({ do: "design", name: id, files: find(id).files, high: Math.round(h * Math.min(1.5, ratio())), base: document.baseURI });
          const own = canvas();
          own.width = sheet!.width;
          own.height = sheet!.height;
          // Handing the picture over costs nothing, and drawing it would.
          if (sheet instanceof HTMLCanvasElement) own.getContext("2d")!.drawImage(sheet, 0, 0);
          else own.getContext("bitmaprenderer")!.transferFromImageBitmap(sheet!);
          drawn.set(id, own);
          show(id);
        } catch (error) {
          console.warn(`${id} was not drawn.`, error);
        }
      }));
    },
  };
}
