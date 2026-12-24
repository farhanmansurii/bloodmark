/** Draws the engine's packed display list on a canvas. */

export type Picture = {
  pages: { w: number; h: number; ops: Op[] }[];
  bitmaps: HTMLCanvasElement[];
  gradients: Gradient[];
};

type Gradient = { radial: boolean; x1: number; y1: number; x2: number; y2: number; r: number; stops: { offset: number; color: string }[] };
type PathStep = { kind: number; p: number[] };
type Op = {
  kind: number; rule: number; cap: number; join: number; font: number;
  opacity: number; x: number; y: number; w: number; h: number; x2: number; y2: number;
  radius: number; stroke: number; size: number; dashOffset: number;
  color: string; image: number; gradient: number; m: number[]; dash: number[]; path: PathStep[]; text: string;
};

const FONTS = ["Helvetica, Arial, sans-serif", "Helvetica, Arial, sans-serif", "Times New Roman, Times, serif", "Courier New, Courier, monospace"];
const CAPS: CanvasLineCap[] = ["butt", "round", "square"];
const JOINS: CanvasLineJoin[] = ["miter", "round", "bevel"];
const winAnsi = new TextDecoder("windows-1252");
const utf8 = new TextDecoder();

function css(v: number): string {
  return `rgba(${(v >>> 24) & 255},${(v >>> 16) & 255},${(v >>> 8) & 255},${(v & 255) / 255})`;
}

const bitmaps = new Map<string, HTMLCanvasElement>();

/** Keeps decoded photos between two renders, so typing does not upload them again. */
function bitmap(w: number, h: number, rgba: Uint8Array): HTMLCanvasElement {
  const pixels = rgba.slice();
  let hash = 2166136261;
  for (const word of new Uint32Array(pixels.buffer, 0, pixels.length >> 2)) hash = Math.imul(hash ^ word, 16777619);
  const key = `${w}x${h}:${hash >>> 0}`;
  let canvas = bitmaps.get(key);
  if (canvas) return canvas;
  canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  canvas.getContext("2d")!.putImageData(new ImageData(new Uint8ClampedArray(pixels.buffer), w, h), 0, 0);
  if (bitmaps.size > 32) bitmaps.clear();
  bitmaps.set(key, canvas);
  return canvas;
}

export function readPicture(packed: Uint8Array): Picture {
  const view = new DataView(packed.buffer, packed.byteOffset, packed.byteLength);
  let at = 4;
  const u8 = () => packed[at++];
  const u32 = () => { at += 4; return view.getUint32(at - 4, true); };
  const f32 = () => { at += 4; return view.getFloat32(at - 4, true); };
  // A plain loop: a page has thousands of path steps, and `Array.from` takes several times as long.
  const list = <T,>(n: number, read: () => T): T[] => {
    const all: T[] = [];
    for (let i = 0; i < n; i++) all.push(read());
    return all;
  };
  const bytes = (n: number) => { at += n; return packed.subarray(at - n, at); };

  const version = u32();
  if (view.getUint32(0) !== 0x444c5354 || version !== 2) throw new Error("The engine and the page do not match. Reload the page.");
  const pageCount = u32();
  const imageCount = u32();
  const gradientCount = u32();

  const images = list(imageCount, () => {
    const w = u32();
    const h = u32();
    return bitmap(w, h, bytes(u32()));
  });
  const gradients = list(gradientCount, (): Gradient => ({
    radial: u8() === 1, x1: f32(), y1: f32(), x2: f32(), y2: f32(), r: f32(),
    stops: list(u32(), () => ({ offset: Math.max(0, Math.min(1, f32())), color: css(u32()) })),
  }));
  const pages = list(pageCount, () => {
    const w = f32();
    const h = f32();
    const ops = list(u32(), (): Op => {
      const kind = u8();
      return {
        kind, rule: u8(), cap: u8(), join: u8(), font: u8(),
        opacity: f32(), x: f32(), y: f32(), w: f32(), h: f32(), x2: f32(), y2: f32(),
        radius: f32(), stroke: f32(), size: f32(), dashOffset: f32(),
        color: css(u32()), image: u32(), gradient: u32(),
        m: list(6, f32),
        dash: list(u32(), f32),
        path: list(u32(), () => {
          const step = u8();
          return { kind: step, p: step === 3 ? [f32(), f32(), f32(), f32(), f32(), f32()] : step === 4 ? [] : [f32(), f32()] };
        }),
        // The built-in fonts have their own letter codes. The letters of a font file come as a shape with the words in UTF-8.
        text: (kind === 9 ? winAnsi : utf8).decode(bytes(u32())),
      };
    });
    return { w, h, ops };
  });
  return { pages, bitmaps: images, gradients };
}

/** Paints one page, or only a `part` of it in points. `scale` is CSS pixels per point, `ratio` is device pixels per CSS pixel. */
export function paintPage(canvas: HTMLCanvasElement, picture: Picture, index: number, scale: number, ratio = 1, part?: { x: number; y: number; w: number; h: number }, paper = true): void {
  const page = picture.pages[index];
  const { x, y, w, h } = part ?? { x: 0, y: 0, w: page.w, h: page.h };
  const unit = scale * ratio;
  canvas.width = Math.round(w * unit);
  canvas.height = Math.round(h * unit);
  const ctx = canvas.getContext("2d")!;
  // The engine's origin is bottom left with y up, as in a PDF.
  ctx.setTransform(unit, 0, 0, -unit, -x * unit, (page.h - y) * unit);
  ctx.fillStyle = "#fff";
  if (paper) ctx.fillRect(0, 0, page.w, page.h);
  // The engine adds up single letter widths, so the browser must not kern.
  ctx.fontKerning = "none";

  const trace = (path: PathStep[]) => {
    ctx.beginPath();
    for (const { kind, p } of path) {
      if (kind === 1) ctx.moveTo(p[0], p[1]);
      else if (kind === 2) ctx.lineTo(p[0], p[1]);
      else if (kind === 3) ctx.bezierCurveTo(p[0], p[1], p[2], p[3], p[4], p[5]);
      else ctx.closePath();
    }
  };
  const paint = (op: Op): string | CanvasGradient => {
    const g = picture.gradients[op.gradient - 1];
    if (!g) return op.color;
    const fill = g.radial ? ctx.createRadialGradient(g.x1, g.y1, 0, g.x2, g.y2, g.r) : ctx.createLinearGradient(g.x1, g.y1, g.x2, g.y2);
    for (const stop of g.stops) fill.addColorStop(stop.offset, stop.color);
    return fill;
  };

  for (const op of page.ops) {
    const rule = op.rule === 1 ? "evenodd" : "nonzero";
    if (op.kind === 10) { ctx.save(); continue; }
    if (op.kind === 11) { ctx.restore(); continue; }
    if (op.kind === 12) { trace(op.path); ctx.clip(rule); continue; }
    // A bold word in a font without bold letters: the engine says how far they grow on every side.
    const thick = op.kind === 9 || op.kind === 13 ? op.radius * 2 : 0;
    if (thick && op.opacity < 1) {
      // Fill and line are one shape. Where they lie over each other, a see-through word must not get darker.
      const alone = document.createElement("canvas");
      paintPage(alone, { ...picture, pages: [{ ...page, ops: [{ ...op, opacity: 1 }] }] }, 0, scale, ratio, part, false);
      ctx.save();
      ctx.resetTransform();
      ctx.globalAlpha = op.opacity;
      ctx.drawImage(alone, 0, 0);
      ctx.restore();
      continue;
    }
    ctx.save();
    ctx.globalAlpha = op.opacity;
    if (op.kind === 13) {
      trace(op.path);
      ctx.fillStyle = paint(op);
      ctx.fill(rule);
      if (thick) {
        ctx.strokeStyle = op.color;
        ctx.lineWidth = thick;
        ctx.lineJoin = "round";
        ctx.stroke();
      }
    } else if (op.kind === 14) {
      trace(op.path);
      ctx.strokeStyle = op.color;
      ctx.lineWidth = op.stroke;
      ctx.lineCap = CAPS[op.cap] ?? "butt";
      ctx.lineJoin = JOINS[op.join] ?? "miter";
      ctx.setLineDash(op.dash);
      ctx.lineDashOffset = op.dashOffset;
      ctx.stroke();
    } else if (op.kind === 8) {
      const [a, b, c, d, e, f] = op.m;
      ctx.transform(a, b, -c, -d, e + c, f + d);
      ctx.imageSmoothingQuality = "high";
      ctx.drawImage(picture.bitmaps[op.image], 0, 0, 1, 1);
    } else if (op.kind === 7) {
      ctx.beginPath();
      ctx.moveTo(op.x, op.y);
      ctx.lineTo(op.x2, op.y2);
      ctx.strokeStyle = op.color;
      ctx.lineWidth = op.stroke || 1;
      ctx.stroke();
    } else if (op.kind === 9) {
      const [a, b, c, d] = op.m;
      ctx.transform(a, b, -c, -d, op.x, op.y);
      ctx.font = `${op.font === 1 ? 700 : 400} ${op.size}px ${FONTS[op.font] ?? FONTS[0]}`;
      ctx.fillStyle = op.color;
      ctx.fillText(op.text, 0, 0);
      if (thick) {
        ctx.strokeStyle = op.color;
        ctx.lineWidth = thick / Math.sqrt(Math.abs(a * d - b * c));
        ctx.lineJoin = "round";
        ctx.strokeText(op.text, 0, 0);
      }
    } else if (op.kind === 1 || op.kind === 3) {
      ctx.beginPath();
      ctx.roundRect(op.x, op.y, op.w, op.h, op.kind === 3 ? op.radius : 0);
      ctx.fillStyle = op.color;
      ctx.fill();
    }
    ctx.restore();
  }
}
