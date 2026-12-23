/** Writes a drawn page as SVG. It does the same as `paintPage`, step by step. Words stay words, so a drawing program can still change them. */

import type { Picture } from "@bloodmark/core";
import type { Rect } from "../geometry.ts";

type Op = Picture["pages"][number]["ops"][number];

const FONTS = ["Helvetica, Arial, sans-serif", "Helvetica, Arial, sans-serif", "Times New Roman, Times, serif", "Courier New, Courier, monospace"];
const CAPS = ["butt", "round", "square"];
const JOINS = ["miter", "round", "bevel"];

const n = (value: number) => String(Math.round(value * 1000) / 1000);
const list = (values: number[]) => values.map(n).join(" ");
const safe = (text: string) => text.replace(/[&<>"]/g, (sign) => `&#${sign.charCodeAt(0)};`);

/** A photo without see-through places is much smaller as JPEG. */
function photo(canvas: HTMLCanvasElement): string {
  const small = Object.assign(document.createElement("canvas"), { width: 48, height: 48 });
  const ctx = small.getContext("2d")!;
  ctx.drawImage(canvas, 0, 0, 48, 48);
  const solid = ctx.getImageData(0, 0, 48, 48).data.every((value, i) => i % 4 !== 3 || value === 255);
  return solid ? canvas.toDataURL("image/jpeg", 0.92) : canvas.toDataURL();
}

/** Only the `part` of the page is in view, in points from the top left. */
export function toSvg(picture: Picture, index: number, part: Rect, paper: boolean): string {
  const page = picture.pages[index];
  const defs: string[] = [];
  const body: string[] = [];
  /** So many groups are open since each `save`. */
  const open = [0];

  const track = ({ path }: Op) => path.map(({ kind, p }) => (["", "M", "L", "C"][kind] ?? "Z") + (kind < 4 ? list(p) : "")).join("");
  const ink = (name: "fill" | "stroke", { color, gradient }: Op) => {
    const tone = (from: string) => {
      const [r, g, b, a] = from.match(/[\d.]+/g)!.map(Number);
      return { hex: `#${[r, g, b].map((value) => value.toString(16).padStart(2, "0")).join("")}`, a };
    };
    const { hex, a } = tone(color);
    const g = picture.gradients[gradient - 1];
    if (!g) return `${name}="${hex}"${a < 1 ? ` ${name}-opacity="${n(a)}"` : ""}`;
    const stops = g.stops.map((stop) => { const one = tone(stop.color); return `<stop offset="${n(stop.offset)}" stop-color="${one.hex}"${one.a < 1 ? ` stop-opacity="${n(one.a)}"` : ""}/>`; }).join("");
    const id = `bm-${defs.length + 1}`;
    defs.push(g.radial
      ? `<radialGradient id="${id}" gradientUnits="userSpaceOnUse" cx="${n(g.x2)}" cy="${n(g.y2)}" r="${n(g.r)}" fx="${n(g.x1)}" fy="${n(g.y1)}">${stops}</radialGradient>`
      : `<linearGradient id="${id}" gradientUnits="userSpaceOnUse" x1="${n(g.x1)}" y1="${n(g.y1)}" x2="${n(g.x2)}" y2="${n(g.y2)}">${stops}</linearGradient>`);
    return `${name}="url(#${id})"`;
  };

  for (const op of page.ops) {
    const see = op.opacity < 1 ? ` opacity="${n(op.opacity)}"` : "";
    const rule = op.rule === 1 ? ' fill-rule="evenodd"' : "";
    // Letters that grow on every side, for a bold word in a font without bold letters.
    const thick = (size: number) => (op.radius ? ` ${ink("stroke", { ...op, gradient: 0 })} stroke-width="${n(size)}" stroke-linejoin="round"` : "");
    if (op.kind === 10) open.push(0);
    else if (op.kind === 11) body.push("</g>".repeat(open.pop() ?? 0));
    else if (op.kind === 12) {
      const id = `bm-${defs.length + 1}`;
      defs.push(`<clipPath id="${id}"><path d="${track(op)}"${op.rule === 1 ? ' clip-rule="evenodd"' : ""}/></clipPath>`);
      body.push(`<g clip-path="url(#${id})">`);
      open[open.length - 1] += 1;
    } else if (op.kind === 13) body.push(`<path d="${track(op)}" ${ink("fill", op)}${rule}${thick(op.radius * 2)}${see}/>`);
    else if (op.kind === 14) {
      const dash = op.dash.length ? ` stroke-dasharray="${list(op.dash)}" stroke-dashoffset="${n(op.dashOffset)}"` : "";
      body.push(`<path d="${track(op)}" fill="none" ${ink("stroke", op)} stroke-width="${n(op.stroke)}" stroke-linecap="${CAPS[op.cap] ?? "butt"}" stroke-linejoin="${JOINS[op.join] ?? "miter"}"${dash}${see}/>`);
    } else if (op.kind === 7) body.push(`<path d="M${list([op.x, op.y])}L${list([op.x2, op.y2])}" ${ink("stroke", op)} stroke-width="${n(op.stroke || 1)}"${see}/>`);
    else if (op.kind === 8) {
      const [a, b, c, d, e, f] = op.m;
      body.push(`<image width="1" height="1" preserveAspectRatio="none" transform="matrix(${[a, b, -c, -d, e + c, f + d].join(" ")})" href="${photo(picture.bitmaps[op.image])}"${see}/>`);
    } else if (op.kind === 9) {
      const [a, b, c, d] = op.m;
      body.push(`<text transform="matrix(${list([a, b, -c, -d, op.x, op.y])})" font-family="${FONTS[op.font] ?? FONTS[0]}" font-size="${n(op.size)}"${op.font === 1 ? ' font-weight="700"' : ""} ${ink("fill", op)}${thick((op.radius * 2) / Math.sqrt(Math.abs(a * d - b * c)))}${see}>${safe(op.text)}</text>`);
    } else if (op.kind === 1 || op.kind === 3) body.push(`<rect x="${n(op.x)}" y="${n(op.y)}" width="${n(op.w)}" height="${n(op.h)}"${op.kind === 3 ? ` rx="${n(op.radius)}"` : ""} ${ink("fill", op)}${see}/>`);
  }
  body.push("</g>".repeat(open.reduce((sum, count) => sum + count, 0)));

  const { x, y, w, h } = part;
  // The engine counts from the bottom left, as a PDF does. It adds up single letter widths, so nothing may kern.
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${n((w * 96) / 72)}" height="${n((h * 96) / 72)}" viewBox="${list([x, y, w, h])}">${paper ? `<path fill="#fff" d="M0 0H${n(page.w)}V${n(page.h)}H0Z"/>` : ""}${defs.length ? `<defs>${defs.join("")}</defs>` : ""}<g transform="matrix(1 0 0 -1 0 ${n(page.h)})" style="font-kerning:none;white-space:pre">${body.join("")}</g></svg>\n`;
}
