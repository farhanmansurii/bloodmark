const FONTS = ["Helvetica, Arial, sans-serif", "Helvetica, Arial, sans-serif", "Times New Roman, Times, serif", "Courier New, Courier, monospace"];
const WEIGHT = ["400", "700", "400", "400"];
const CAPS = ["butt", "round", "square"];
const JOINS = ["miter", "round", "bevel"];

function u32(view, at) { return view.getUint32(at, true); }
function f32(view, at) { return view.getFloat32(at, true); }

function color(v) {
  const r = (v >>> 24) & 255, g = (v >>> 16) & 255, b = (v >>> 8) & 255, a = v & 255;
  return `rgba(${r},${g},${b},${a / 255})`;
}

function decodeWinAnsi(bytes) {
  return new TextDecoder("windows-1252").decode(bytes);
}

function readPath(view, packed, at) {
  const n = u32(view, at); at += 4;
  const cmds = [];
  for (let i = 0; i < n; i++) {
    const kind = packed[at]; at += 1;
    if (kind === 1 || kind === 2) {
      const x = f32(view, at); at += 4;
      const y = f32(view, at); at += 4;
      cmds.push({ kind, x, y });
    } else if (kind === 3) {
      const x1 = f32(view, at); at += 4;
      const y1 = f32(view, at); at += 4;
      const x2 = f32(view, at); at += 4;
      const y2 = f32(view, at); at += 4;
      const x = f32(view, at); at += 4;
      const y = f32(view, at); at += 4;
      cmds.push({ kind, x1, y1, x2, y2, x, y });
    } else {
      cmds.push({ kind: 4 });
    }
  }
  return { cmds, at };
}

function trace(ctx, cmds) {
  ctx.beginPath();
  for (const c of cmds) {
    if (c.kind === 1) ctx.moveTo(c.x, c.y);
    else if (c.kind === 2) ctx.lineTo(c.x, c.y);
    else if (c.kind === 3) ctx.bezierCurveTo(c.x1, c.y1, c.x2, c.y2, c.x, c.y);
    else ctx.closePath();
  }
}

function gradient(ctx, grads, id) {
  const g = grads[id - 1];
  if (!g) return "#000";
  let paint;
  if (g.radial) paint = ctx.createRadialGradient(g.x1, g.y1, 0, g.x2, g.y2, g.r);
  else paint = ctx.createLinearGradient(g.x1, g.y1, g.x2, g.y2);
  for (const stop of g.stops) paint.addColorStop(Math.max(0, Math.min(1, stop.offset)), stop.color);
  return paint;
}

const bitmapCache = new Map();

function bitmapFor(w, h, rgba) {
  let hash = 2166136261;
  const step = Math.max(1, Math.floor(rgba.length / 64));
  for (let i = 0; i < rgba.length; i += step) hash = Math.imul(hash ^ rgba[i], 16777619);
  const key = w + "x" + h + ":" + (hash >>> 0) + ":" + rgba.length;
  const hit = bitmapCache.get(key);
  if (hit) return hit;
  const bmp = document.createElement("canvas");
  bmp.width = w; bmp.height = h;
  const bctx = bmp.getContext("2d");
  const img = bctx.createImageData(w, h);
  img.data.set(rgba);
  bctx.putImageData(img, 0, 0);
  if (bitmapCache.size > 32) bitmapCache.clear();
  bitmapCache.set(key, bmp);
  return bmp;
}

export function paintPacked(canvas, packed, pageIndex = 0, scale = 96 / 72) {
  const view = new DataView(packed.buffer, packed.byteOffset, packed.byteLength);
  if (packed[0] !== 68 || packed[1] !== 76 || packed[2] !== 83 || packed[3] !== 84) {
    throw new Error("bad display list");
  }
  let at = 4;
  const version = u32(view, at); at += 4;
  if (version !== 2) throw new Error("unsupported display list " + version);
  const pages = u32(view, at); at += 4;
  const images = u32(view, at); at += 4;
  const gradCount = u32(view, at); at += 4;
  const bitmaps = [];
  for (let i = 0; i < images; i++) {
    const w = u32(view, at); at += 4;
    const h = u32(view, at); at += 4;
    const n = u32(view, at); at += 4;
    const rgba = packed.subarray(at, at + n); at += n;
    bitmaps.push(bitmapFor(w, h, rgba));
  }
  const grads = [];
  for (let i = 0; i < gradCount; i++) {
    const radial = packed[at] === 1; at += 1;
    const x1 = f32(view, at); at += 4;
    const y1 = f32(view, at); at += 4;
    const x2 = f32(view, at); at += 4;
    const y2 = f32(view, at); at += 4;
    const r = f32(view, at); at += 4;
    const ns = u32(view, at); at += 4;
    const stops = [];
    for (let s = 0; s < ns; s++) {
      const offset = f32(view, at); at += 4;
      const col = u32(view, at); at += 4;
      stops.push({ offset, color: color(col) });
    }
    grads.push({ radial, x1, y1, x2, y2, r, stops });
  }
  const pageW = f32(view, at);
  const pageH = f32(view, at + 4);
  canvas.width = Math.round(pageW * scale);
  canvas.height = Math.round(pageH * scale);
  const ctx = canvas.getContext("2d");
  // PDF user space: origin bottom-left, y up. Text is drawn with a local y flip.
  ctx.setTransform(scale, 0, 0, -scale, 0, pageH * scale);
  ctx.fillStyle = "#fff";
  ctx.fillRect(0, 0, pageW, pageH);

  for (let p = 0; p < pages; p++) {
    const w = f32(view, at); at += 4;
    const h = f32(view, at); at += 4;
    const ops = u32(view, at); at += 4;
    if (p !== pageIndex) {
      for (let i = 0; i < ops; i++) {
        at += 5;
        at += 4 * 11;
        at += 4 * 3;
        at += 4 * 6;
        const dashN = u32(view, at); at += 4 + dashN * 4;
        const pathN = u32(view, at); at += 4;
        for (let k = 0; k < pathN; k++) {
          const kind = packed[at]; at += 1;
          if (kind === 1 || kind === 2) at += 8;
          else if (kind === 3) at += 24;
        }
        const tlen = u32(view, at); at += 4 + tlen;
      }
      continue;
    }
    for (let i = 0; i < ops; i++) {
      const kind = packed[at]; at += 1;
      const rule = packed[at]; at += 1;
      const cap = packed[at]; at += 1;
      const join = packed[at]; at += 1;
      const font = packed[at]; at += 1;
      const opacity = f32(view, at); at += 4;
      const x = f32(view, at); at += 4;
      const y = f32(view, at); at += 4;
      const bw = f32(view, at); at += 4;
      const bh = f32(view, at); at += 4;
      const x2 = f32(view, at); at += 4;
      const y2 = f32(view, at); at += 4;
      const radius = f32(view, at); at += 4;
      const sw = f32(view, at); at += 4;
      const size = f32(view, at); at += 4;
      const dashOffset = f32(view, at); at += 4;
      const col = u32(view, at); at += 4;
      const image = u32(view, at); at += 4;
      const grad = u32(view, at); at += 4;
      const m0 = f32(view, at); at += 4;
      const m1 = f32(view, at); at += 4;
      const m2 = f32(view, at); at += 4;
      const m3 = f32(view, at); at += 4;
      const m4 = f32(view, at); at += 4;
      const m5 = f32(view, at); at += 4;
      const dashN = u32(view, at); at += 4;
      const dash = [];
      for (let d = 0; d < dashN; d++) { dash.push(f32(view, at)); at += 4; }
      const path = readPath(view, packed, at); at = path.at;
      const tlen = u32(view, at); at += 4;
      const text = packed.subarray(at, at + tlen); at += tlen;

      if (kind === 10) { ctx.save(); continue; }
      if (kind === 11) { ctx.restore(); continue; }
      if (kind === 12) {
        trace(ctx, path.cmds);
        ctx.clip(rule === 1 ? "evenodd" : "nonzero");
        continue;
      }
      ctx.save();
      ctx.globalAlpha = opacity;
      if (kind === 13) {
        trace(ctx, path.cmds);
        ctx.fillStyle = grad > 0 ? gradient(ctx, grads, grad) : color(col);
        ctx.fill(rule === 1 ? "evenodd" : "nonzero");
      } else if (kind === 14) {
        trace(ctx, path.cmds);
        ctx.strokeStyle = color(col);
        ctx.lineWidth = sw;
        ctx.lineCap = CAPS[cap] || "butt";
        ctx.lineJoin = JOINS[join] || "miter";
        ctx.setLineDash(dash);
        ctx.lineDashOffset = dashOffset;
        ctx.stroke();
      } else if (kind === 8) {
        // Bitmap top-left maps to the PDF top-left of the placed image.
        ctx.transform(m0, m1, -m2, -m3, m4 + m2, m5 + m3);
        ctx.drawImage(bitmaps[image], 0, 0, 1, 1);
      } else if (kind === 7) {
        ctx.beginPath();
        ctx.moveTo(x, y);
        ctx.lineTo(x2, y2);
        ctx.strokeStyle = color(col);
        ctx.lineWidth = sw || 1;
        ctx.stroke();
      } else if (kind === 9) {
        ctx.transform(1, 0, 0, -1, x, y);
        if (m2) ctx.transform(1, 0, -m2, 1, 0, 0);
        ctx.font = `${WEIGHT[font] || "400"} ${size}px ${FONTS[font] || FONTS[0]}`;
        ctx.textBaseline = "alphabetic";
        ctx.fillStyle = color(col);
        ctx.fillText(decodeWinAnsi(text), 0, 0);
      } else if (kind === 1 || kind === 3) {
        // Packed y is the PDF bottom. The canvas transform is already y-up.
        roundRect(ctx, x, y, bw, bh, kind === 3 ? radius : 0);
        ctx.fillStyle = color(col);
        ctx.fill();
      }
      ctx.restore();
    }
  }
}

function roundRect(ctx, x, y, w, h, r) {
  const rr = Math.max(0, Math.min(r, w / 2, h / 2));
  ctx.beginPath();
  ctx.moveTo(x + rr, y);
  ctx.arcTo(x + w, y, x + w, y + h, rr);
  ctx.arcTo(x + w, y + h, x, y + h, rr);
  ctx.arcTo(x, y + h, x, y, rr);
  ctx.arcTo(x, y, x + w, y, rr);
  ctx.closePath();
}

export async function loadEngine(url) {
  const res = await fetch(url);
  const bytes = await res.arrayBuffer();
  const { instance } = await WebAssembly.instantiate(bytes, {});
  const e = instance.exports;
  if (e.__wasm_call_ctors) e.__wasm_call_ctors();
  return e;
}

export function renderBytes(engine, input) {
  const inPtr = engine.blood_alloc(input.length, 16);
  if (!inPtr) throw new Error("alloc input");
  new Uint8Array(engine.memory.buffer, inPtr, input.length).set(input);
  const need = engine.engine_packed_len(inPtr, input.length);
  if (need < 0) throw new Error("layout failed " + need);
  const outPtr = engine.blood_alloc(need, 16);
  if (!outPtr) throw new Error("alloc output");
  const wrote = engine.engine_render(inPtr, input.length, outPtr, need);
  if (wrote < 0) throw new Error("render failed " + wrote);
  const packed = new Uint8Array(engine.memory.buffer, outPtr, wrote).slice();
  engine.blood_free(inPtr, input.length);
  engine.blood_free(outPtr, need);
  return packed;
}
