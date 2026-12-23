/** Colours as people pick them, and as the document writes them. */

import type { Doc, Json } from "@bloodmark/editor";

/** Hue in degrees, the other two from 0 to 1. */
export type Hsv = { h: number; s: number; v: number };

/** `#ABC`, `abc` and `aabbcc` all become `#aabbcc`. Null when it is no colour. */
export function readHex(text: string): string | null {
  const hex = text.trim().replace(/^#/, "").toLowerCase();
  if (/^[0-9a-f]{3}$/.test(hex)) return `#${[...hex].map((digit) => digit + digit).join("")}`;
  return /^[0-9a-f]{6}$/.test(hex) ? `#${hex}` : null;
}

export function toHsv(hex: string): Hsv {
  const [r, g, b] = [1, 3, 5].map((at) => parseInt(hex.slice(at, at + 2), 16) / 255);
  const v = Math.max(r, g, b);
  const range = v - Math.min(r, g, b);
  const turn = !range ? 0 : v === r ? ((g - b) / range) % 6 : v === g ? (b - r) / range + 2 : (r - g) / range + 4;
  return { h: (turn * 60 + 360) % 360, s: v ? range / v : 0, v };
}

export function toHex({ h, s, v }: Hsv): string {
  const part = (at: number) => {
    const k = (at + h / 60) % 6;
    return Math.round((v - v * s * Math.max(0, Math.min(k, 4 - k, 1))) * 255).toString(16).padStart(2, "0");
  };
  return `#${part(5)}${part(3)}${part(1)}`;
}

/** A colour as CSS. A blend shows as it prints. */
export function cssOf(value: Json | undefined): string | undefined {
  if (typeof value === "string") return readHex(value) ?? undefined;
  const { type, stops } = (value ?? {}) as { type?: string; stops?: { offset?: number; color?: string }[] };
  if (!stops?.length) return undefined;
  return `${type === "radial" ? "radial-gradient(" : "linear-gradient(90deg, "}${stops.map((stop) => `${stop.color} ${(stop.offset ?? 0) * 100}%`).join(", ")})`;
}

/** One colour that stands for a fill. A blend gives its middle one. Null when there is none. */
export function paintOf(fill: Json | undefined): string | null {
  if (typeof fill === "string") return readHex(fill);
  const { stops = [] } = (fill ?? {}) as { stops?: { color?: string }[] };
  return readHex(stops[Math.floor(stops.length / 2)]?.color ?? "");
}

/** The colours that the document already uses, the most used one first. */
export function coloursIn(doc: Doc): string[] {
  const count = new Map<string, number>();
  const visit = (value: Json | undefined) => {
    if (typeof value === "string") {
      const hex = value.startsWith("#") && readHex(value);
      if (hex) count.set(hex, (count.get(hex) ?? 0) + 1);
    } else if (Array.isArray(value)) value.forEach(visit);
    else if (value) Object.entries(value).forEach(([key, inner]) => { if (key !== "text" && key !== "data") visit(inner); });
  };
  visit(doc.pages as unknown as Json);
  return [...count].sort((a, b) => b[1] - a[1]).map(([hex]) => hex);
}

/** The colours that have a name: itself, light, dark, and what else people call the three. */
const TONES: [name: string, own: string, light: string, dark: string, ...others: string[]][] = [
  ["Red", "#d92d20", "#fda29b", "#912018", "scarlet", "salmon rose", "maroon wine"],
  ["Orange", "#e8590c", "#ffc078", "#9a3412", "", "peach apricot", "rust"],
  ["Yellow", "#f5b700", "#ffe58f", "#a16207", "gold amber", "cream", "mustard ochre"],
  ["Green", "#2b8a3e", "#a9e5b4", "#1b5e2a", "", "mint lime", "forest"],
  ["Teal", "#0d9488", "#99e2d8", "#115e59", "turquoise cyan", "aqua", "petrol"],
  ["Blue", "#1d63d8", "#a5c8ff", "#1e3a8a", "cobalt", "sky", "navy"],
  ["Purple", "#7c3aed", "#cdb8fb", "#4c1d95", "violet", "lilac lavender", "plum"],
  ["Pink", "#d6336c", "#f9a8c9", "#9d174d", "magenta", "", "raspberry"],
  ["Brown", "#8d5524", "#d9b48f", "#5c3310", "", "beige tan sand", "chocolate"],
  ["Grey", "#6b7280", "#d5dae1", "#374151", "gray", "gray silver", "gray slate"],
];
export type Named = { label: string; value: string; words?: string };
export const PALETTE: Named[] = [
  { label: "Black", value: "#000000" }, { label: "White", value: "#ffffff" },
  ...TONES.flatMap(([name, own, light, dark, ...words]) => [["", own], ["Light ", light], ["Dark ", dark]].map(([tone, value], i) => ({ label: tone ? tone + name.toLowerCase() : name, value, words: words[i] || undefined }))),
];

/** Lightness and two axes of colour, in which equal steps look equal (OKLab). A hint of colour counts more here: slate is a blue, not a grey. */
function seen(hex: string): number[] {
  const [r, g, b] = [1, 3, 5].map((at) => parseInt(hex.slice(at, at + 2), 16) / 255).map((v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
  const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
  const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
  const [x, y] = [1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s, 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s];
  const strong = 0.4 / (Math.hypot(x, y) + 0.05);
  return [0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s, x * strong, y * strong];
}
/** What people would call a colour: the name of the nearest one in the palette. */
export function callOf(hex: string): Named {
  const own = seen(hex);
  const far = ({ value }: Named) => Math.hypot(...seen(value).map((part, i) => part - own[i]));
  return PALETTE.reduce((best, one) => (far(one) < far(best) ? one : best));
}
