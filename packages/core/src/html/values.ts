/** Lengths and colours of CSS, as points and as #rrggbb. */

const NAMED = "aliceblue:f0f8ff,antiquewhite:faebd7,aqua:0ff,aquamarine:7fffd4,azure:f0ffff,beige:f5f5dc,bisque:ffe4c4,black:000,blanchedalmond:ffebcd,blue:00f,blueviolet:8a2be2,brown:a52a2a,burlywood:deb887,cadetblue:5f9ea0,chartreuse:7fff00,chocolate:d2691e,coral:ff7f50,cornflowerblue:6495ed,cornsilk:fff8dc,crimson:dc143c,cyan:0ff,darkblue:00008b,darkcyan:008b8b,darkgoldenrod:b8860b,darkgray:a9a9a9,darkgreen:006400,darkgrey:a9a9a9,darkkhaki:bdb76b,darkmagenta:8b008b,darkolivegreen:556b2f,darkorange:ff8c00,darkorchid:9932cc,darkred:8b0000,darksalmon:e9967a,darkseagreen:8fbc8f,darkslateblue:483d8b,darkslategray:2f4f4f,darkslategrey:2f4f4f,darkturquoise:00ced1,darkviolet:9400d3,deeppink:ff1493,deepskyblue:00bfff,dimgray:696969,dimgrey:696969,dodgerblue:1e90ff,firebrick:b22222,floralwhite:fffaf0,forestgreen:228b22,fuchsia:f0f,gainsboro:dcdcdc,ghostwhite:f8f8ff,gold:ffd700,goldenrod:daa520,gray:808080,green:008000,greenyellow:adff2f,grey:808080,honeydew:f0fff0,hotpink:ff69b4,indianred:cd5c5c,indigo:4b0082,ivory:fffff0,khaki:f0e68c,lavender:e6e6fa,lavenderblush:fff0f5,lawngreen:7cfc00,lemonchiffon:fffacd,lightblue:add8e6,lightcoral:f08080,lightcyan:e0ffff,lightgoldenrodyellow:fafad2,lightgray:d3d3d3,lightgreen:90ee90,lightgrey:d3d3d3,lightpink:ffb6c1,lightsalmon:ffa07a,lightseagreen:20b2aa,lightskyblue:87cefa,lightslategray:789,lightslategrey:789,lightsteelblue:b0c4de,lightyellow:ffffe0,lime:0f0,limegreen:32cd32,linen:faf0e6,magenta:f0f,maroon:800000,mediumaquamarine:66cdaa,mediumblue:0000cd,mediumorchid:ba55d3,mediumpurple:9370db,mediumseagreen:3cb371,mediumslateblue:7b68ee,mediumspringgreen:00fa9a,mediumturquoise:48d1cc,mediumvioletred:c71585,midnightblue:191970,mintcream:f5fffa,mistyrose:ffe4e1,moccasin:ffe4b5,navajowhite:ffdead,navy:000080,oldlace:fdf5e6,olive:808000,olivedrab:6b8e23,orange:ffa500,orangered:ff4500,orchid:da70d6,palegoldenrod:eee8aa,palegreen:98fb98,paleturquoise:afeeee,palevioletred:db7093,papayawhip:ffefd5,peachpuff:ffdab9,peru:cd853f,pink:ffc0cb,plum:dda0dd,powderblue:b0e0e6,purple:800080,rebeccapurple:639,red:f00,rosybrown:bc8f8f,royalblue:4169e1,saddlebrown:8b4513,salmon:fa8072,sandybrown:f4a460,seagreen:2e8b57,seashell:fff5ee,sienna:a0522d,silver:c0c0c0,skyblue:87ceeb,slateblue:6a5acd,slategray:708090,slategrey:708090,snow:fffafa,springgreen:00ff7f,steelblue:4682b4,tan:d2b48c,teal:008080,thistle:d8bfd8,tomato:ff6347,turquoise:40e0d0,violet:ee82ee,wheat:f5deb3,white:fff,whitesmoke:f5f5f5,yellow:ff0,yellowgreen:9acd32";
const COLORS = new Map(NAMED.split(",").map((one) => one.split(":") as [string, string]));

/** Paper has no see-through colours, so one is mixed with what is behind it. "" is no colour, and `undefined` a value that is none. */
export function colorOf(value: string | undefined, now = "#000000", paper = "#ffffff"): string | undefined {
  const text = value?.trim().toLowerCase();
  if (!text) return undefined;
  if (text === "transparent" || text === "none") return "";
  if (text === "currentcolor") return now;
  let parts: number[] | undefined;
  const hex = /^#([\da-f]{3,4}|[\da-f]{6}|[\da-f]{8})$/.exec(text)?.[1] ?? COLORS.get(text);
  if (hex) {
    const long = hex.length < 5 ? hex.replace(/./g, "$&$&") : hex;
    parts = long.match(/../g)!.map((two, i) => (i === 3 ? parseInt(two, 16) / 255 : parseInt(two, 16)));
  }
  const call = /^(rgb|hsl)a?\(([^)]*)\)$/.exec(text);
  if (call) {
    const given = call[2].split(/[\s,/]+/).filter(Boolean).map((one, i) => (one.endsWith("%") ? (Number(one.slice(0, -1)) / 100) * (call[1] === "rgb" && i < 3 ? 255 : 1) : parseFloat(one)));
    if (given.length < 3 || given.some(Number.isNaN)) return undefined;
    if (call[1] === "hsl") {
      const [h, s, l, a] = given, side = s * Math.min(l, 1 - l), at = (n: number) => { const k = (n + h / 30) % 12; return 255 * (l - side * Math.max(-1, Math.min(k - 3, 9 - k, 1))); };
      parts = [at(0), at(8), at(4), ...(a === undefined ? [] : [a])];
    } else parts = given;
  }
  if (!parts) return undefined;
  const [r, g, b, a = 1] = parts, below = paper.slice(1).match(/../g)!.map((two) => parseInt(two, 16));
  if (a === 0) return "";
  return `#${[r, g, b].map((one, i) => Math.round(Math.max(0, Math.min(255, one * a + below[i] * (1 - a)))).toString(16).padStart(2, "0")).join("")}`;
}

const UNITS: Record<string, number> = { px: 0.75, pt: 1, pc: 12, in: 72, cm: 72 / 2.54, mm: 72 / 25.4, q: 72 / 101.6 };
/** A length in points. `size` is the font size there, `whole` is what a percentage is a part of. */
export function lengthOf(value: string | undefined, size: number, root: number, whole?: number): number | undefined {
  const text = value?.trim().toLowerCase();
  if (!text) return undefined;
  const found = /^([+-]?(?:\d+\.?\d*|\.\d+))([a-z%]*)$/.exec(text);
  if (!found) {
    // Sums and differences, as in calc(100% - 20px).
    const sum = /^calc\((.*)\)$/.exec(text)?.[1];
    if (!sum || /[*/()]/.test(sum)) return undefined;
    let total = 0;
    for (const [, sign, one] of sum.matchAll(/(?:^|\s([+-])\s)\s*([^\s]+)/g)) { const part = lengthOf(one, size, root, whole); if (part === undefined) return undefined; total += sign === "-" ? -part : part; }
    return total;
  }
  const n = Number(found[1]), unit = found[2];
  if (!unit) return n === 0 ? 0 : undefined;
  if (unit === "em") return n * size;
  if (unit === "ex" || unit === "ch") return n * size * 0.5;
  if (unit === "rem") return n * root;
  if (unit === "%") return whole === undefined ? undefined : (n / 100) * whole;
  return unit in UNITS ? n * UNITS[unit] : undefined;
}
/** The four sides, as in `margin: 1em 2em`. */
export function sides<T>(value: string, read: (one: string) => T): [T, T, T, T] {
  const [top, right = top, bottom = top, left = right] = value.trim().split(/\s+(?![^(]*\))/).map(read);
  return [top, right, bottom, left];
}
export const round = (n: number) => Math.round(n * 100) / 100;

/** The size of a picture in its own pixels, for a page that does not say how large it is. */
export function pictureSize(bytes: Uint8Array): { w: number; h: number } | undefined {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  if (bytes.length > 24 && view.getUint32(0) === 0x89504e47) return { w: view.getUint32(16), h: view.getUint32(20) };
  if (bytes[0] === 0xff && bytes[1] === 0xd8) {
    for (let at = 2; at + 9 < bytes.length && bytes[at] === 0xff; at += 2 + view.getUint16(at + 2)) {
      const kind = bytes[at + 1];
      if (kind >= 0xc0 && kind <= 0xcf && kind !== 0xc4 && kind !== 0xc8 && kind !== 0xcc) { const [h, w] = [view.getUint16(at + 5), view.getUint16(at + 7)]; return { w, h }; }
    }
    return undefined;
  }
  const text = new TextDecoder().decode(bytes.subarray(0, 4000));
  if (/^RIFF[\s\S]{4}WEBPVP8X/.test(text)) return { w: 1 + bytes[24] + bytes[25] * 256 + bytes[26] * 65536, h: 1 + bytes[27] + bytes[28] * 256 + bytes[29] * 65536 };
  const svg = /<svg\b[^>]*>/i.exec(text)?.[0];
  if (!svg) return undefined;
  const side = (name: string) => Number(new RegExp(`\\s${name}\\s*=\\s*["']?([\\d.]+)(?:px)?["'\\s>]`, "i").exec(svg)?.[1]);
  const box = /viewBox\s*=\s*["']([^"']*)/i.exec(svg)?.[1].trim().split(/[\s,]+/).map(Number);
  const [w, h] = [side("width") || box?.[2], side("height") || box?.[3]];
  return w && h ? { w, h } : undefined;
}
