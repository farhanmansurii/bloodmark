/** Writes a drawing in the few words that the engine draws: shapes with a fill and a stroke as #rrggbb, and nothing from a style sheet. */

import { decode } from "./parse.ts";
import { colorOf } from "./values.ts";

const SHAPES = new Set("path rect circle ellipse line polygon polyline g linearGradient radialGradient stop".split(" "));
/** These have nothing to draw, or draw only where something else asks for it. */
const SILENT = new Set("title desc metadata defs".split(" "));
const PAINT = ["fill", "stroke", "stroke-width", "opacity", "fill-rule"];
const PLACES = new Set("d x y width height rx ry r cx cy x1 y1 x2 y2 points id offset stop-color transform".split(" ").concat(PAINT));

/** The engine knows one step at a time, so more of them become one matrix. */
function matrixOf(text: string): string | undefined {
  let now = [1, 0, 0, 1, 0, 0];
  for (const [, name, inside] of text.matchAll(/([a-z]+)\s*\(([^)]*)\)/gi)) {
    const [a = 0, b, c] = inside.trim().split(/[\s,]+/).map(Number), turn = (a * Math.PI) / 180, [cos, sin] = [Math.cos(turn), Math.sin(turn)];
    const steps: Record<string, number[]> = {
      translate: [1, 0, 0, 1, a, b ?? 0], scale: [a, 0, 0, b ?? a, 0, 0], skewX: [1, 0, Math.tan(turn), 1, 0, 0], skewY: [1, Math.tan(turn), 0, 1, 0, 0],
      rotate: [cos, sin, -sin, cos, (b ?? 0) * (1 - cos) + (c ?? 0) * sin, (c ?? 0) * (1 - cos) - (b ?? 0) * sin], matrix: inside.trim().split(/[\s,]+/).map(Number),
    };
    const step = steps[name];
    if (step?.length !== 6 || step.some(Number.isNaN)) return undefined;
    const [p, q, r, s, t, u] = now, [e, f, g, h, i, j] = step;
    now = [p * e + r * f, q * e + s * f, p * g + r * h, q * g + s * h, p * i + r * j + t, q * i + s * j + u];
  }
  return `matrix(${now.map((one) => Number(one.toFixed(6))).join(",")})`;
}

export function drawingOf(source: string, color: string, tell: (what: string) => void): { text: string; w: number; h: number } | undefined {
  let out = "", size = { w: 0, h: 0 }, box = "", shut = "", skip = "", deep = 0;
  const open: string[] = [];
  for (const [, ends, name, inside, alone] of source.replace(/<!--[\s\S]*?-->/g, "").matchAll(/<(\/?)([a-z][^\s/>]*)((?:[^>"'/]|"[^"]*"|'[^']*'|\/(?!>))*)(\/?)>/gi)) {
    if (skip) { if (name === skip) deep += ends ? -1 : alone ? 0 : 1; if (!deep) skip = ""; continue; }
    if (ends) { if (open.at(-1) === name) { open.pop(); out += `</${name}>`; } continue; }
    const given: Record<string, string> = {};
    for (const [, key, one, two, three] of inside.matchAll(/([^\s=/>"']+)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'>]+))/g)) given[key] = decode(one ?? two ?? three ?? "");
    for (const [, key, value] of (given.style ?? "").matchAll(/([\w-]+)\s*:\s*([^;]+)/g)) given[key] = value;
    const wrote: string[] = [];
    for (const [key, raw] of Object.entries(given)) {
      if (!PLACES.has(key) || (name.toLowerCase() === "svg" && !PAINT.includes(key))) continue;
      let value: string | undefined = raw.trim().replace(/\s+/g, " ");
      if (key === "fill" || key === "stroke" || key === "stop-color") {
        if (value === "inherit") continue;
        if (!value.startsWith("url(")) value = colorOf(value, color) ?? "#000000";
        if (!value) value = key === "stop-color" ? "#ffffff" : "none";
      } else if (key === "transform") { value = matrixOf(value); if (!value) { tell("a transform"); continue; } }
      else if (key !== "d" && key !== "points" && key !== "id" && key !== "fill-rule") value = value.replace(/px$/, "");
      wrote.push(` ${key}="${value.replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;")}"`);
    }
    if (name.toLowerCase() === "svg") {
      if (shut) { tell("a drawing in a drawing"); if (!alone) [skip, deep] = [name, 1]; continue; }
      const view = (given.viewBox ?? given.viewbox ?? "").trim().split(/[\s,]+/).map(Number), side = (text = "") => (/^[\d.]+(?:px)?$/.test(text) ? parseFloat(text) : 0);
      const seen = view.length === 4 && view[2] > 0 && view[3] > 0;
      size = { w: side(given.width) || (seen ? view[2] : 300), h: side(given.height) || (seen ? view[3] : 150) };
      box = seen ? view.join(" ") : `0 0 ${size.w} ${size.h}`;
      out += `<g${wrote.join("")}>`;
      shut = "</g>";
    } else if (SHAPES.has(name)) {
      out += `<${name}${wrote.join("")}${alone ? "/" : ""}>`;
      if (!alone) open.push(name);
    } else if (!SILENT.has(name) || name !== "defs") {
      if (!SILENT.has(name)) tell(`<${name}>`);
      if (!alone) [skip, deep] = [name, 1];
    }
  }
  if (!shut) return undefined;
  return { text: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${box}">${out}${open.reverse().map((name) => `</${name}>`).join("")}${shut}</svg>`, ...size };
}
