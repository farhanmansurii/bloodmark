export type Engine = {
  memory: WebAssembly.Memory;
  blood_alloc: (n: number, align: number) => number;
  blood_free: (ptr: number, n: number) => void;
  engine_render: (inp: number, ilen: number, out: number, olen: number) => number;
  engine_packed_len: (inp: number, ilen: number) => number;
  engine_pdf: (inp: number, ilen: number, out: number, olen: number) => number;
  engine_pdf_len: (inp: number, ilen: number) => number;
  engine_expand: (t: number, tl: number, d: number, dl: number, out: number, olen: number) => number;
  engine_expand_len: (t: number, tl: number, d: number, dl: number) => number;
  engine_validate: (inp: number, ilen: number, out: number, olen: number) => number;
  engine_validate_len: (inp: number, ilen: number) => number;
  engine_hit: (inp: number, ilen: number, page: number, x: number, y: number, out: number, olen: number) => number;
  engine_hit_len: (inp: number, ilen: number, page: number, x: number, y: number) => number;
  engine_bounds: (inp: number, ilen: number, page: number, out: number, olen: number) => number;
  engine_bounds_len: (inp: number, ilen: number, page: number) => number;
  engine_render_cached: (inp: number, ilen: number, cache: number, clen: number, out: number, olen: number) => number;
  engine_packed_len_cached: (inp: number, ilen: number, cache: number, clen: number) => number;
  engine_cache_misses: (inp: number, ilen: number, cache: number, clen: number) => number;
  engine_caret_len?: (inp: number, ilen: number, id: number, idlen: number, index: number) => number;
  engine_caret?: (inp: number, ilen: number, id: number, idlen: number, index: number, out: number, olen: number) => number;
  __wasm_call_ctors?: () => void;
};

export type ImageCacheSlot = { ptr: number; len: number };

export async function loadEngine(url: string): Promise<Engine> {
  const res = await fetch(url);
  const bytes = await res.arrayBuffer();
  const { instance } = await WebAssembly.instantiate(bytes, {});
  const e = instance.exports as unknown as Engine;
  e.__wasm_call_ctors?.();
  return e;
}

function put(engine: Engine, bytes: Uint8Array): number {
  const ptr = engine.blood_alloc(bytes.length, 16);
  if (!ptr) throw new Error("alloc");
  new Uint8Array(engine.memory.buffer, ptr, bytes.length).set(bytes);
  return ptr;
}

function textBytes(s: string): Uint8Array {
  return new TextEncoder().encode(s);
}

export function allocCache(engine: Engine, bytes = 48 * 1024 * 1024): ImageCacheSlot {
  const ptr = engine.blood_alloc(bytes, 16);
  if (!ptr) throw new Error("cache alloc");
  new Uint8Array(engine.memory.buffer, ptr, bytes).fill(0);
  return { ptr, len: bytes };
}

let packedOut: { ptr: number; len: number } | null = null;

export function renderPacked(engine: Engine, json: string, cache?: ImageCacheSlot): Uint8Array {
  const input = textBytes(json);
  const inPtr = put(engine, input);
  let cap = packedOut?.len ?? 4 * 1024 * 1024;
  if (!packedOut) {
    const ptr = engine.blood_alloc(cap, 16);
    if (!ptr) throw new Error("alloc output");
    packedOut = { ptr, len: cap };
  }
  let wrote = cache
    ? engine.engine_render_cached(inPtr, input.length, cache.ptr, cache.len, packedOut.ptr, packedOut.len)
    : engine.engine_render(inPtr, input.length, packedOut.ptr, packedOut.len);
  if (wrote === -2) {
    engine.blood_free(packedOut.ptr, packedOut.len);
    const need = cache
      ? engine.engine_packed_len_cached(inPtr, input.length, cache.ptr, cache.len)
      : engine.engine_packed_len(inPtr, input.length);
    if (need < 0) {
      engine.blood_free(inPtr, input.length);
      packedOut = null;
      throw new Error("layout failed " + need);
    }
    cap = Math.max(need, cap * 2);
    const ptr = engine.blood_alloc(cap, 16);
    if (!ptr) throw new Error("alloc output");
    packedOut = { ptr, len: cap };
    wrote = cache
      ? engine.engine_render_cached(inPtr, input.length, cache.ptr, cache.len, packedOut.ptr, packedOut.len)
      : engine.engine_render(inPtr, input.length, packedOut.ptr, packedOut.len);
  }
  if (wrote < 0) {
    engine.blood_free(inPtr, input.length);
    throw new Error("render failed " + wrote);
  }
  const packed = new Uint8Array(engine.memory.buffer, packedOut.ptr, wrote).slice();
  engine.blood_free(inPtr, input.length);
  return packed;
}

export function cacheMisses(engine: Engine, json: string, cache: ImageCacheSlot): number {
  const input = textBytes(json);
  const inPtr = put(engine, input);
  const misses = engine.engine_cache_misses(inPtr, input.length, cache.ptr, cache.len);
  engine.blood_free(inPtr, input.length);
  return misses;
}

export function renderPdf(engine: Engine, json: string): Uint8Array {
  const input = textBytes(json);
  const inPtr = put(engine, input);
  const need = engine.engine_pdf_len(inPtr, input.length);
  if (need < 0) throw new Error("pdf layout failed");
  const outPtr = engine.blood_alloc(need, 16);
  const wrote = engine.engine_pdf(inPtr, input.length, outPtr, need);
  if (wrote < 0) throw new Error("pdf failed " + wrote);
  const pdf = new Uint8Array(engine.memory.buffer, outPtr, wrote).slice();
  engine.blood_free(inPtr, input.length);
  engine.blood_free(outPtr, need);
  return pdf;
}

export function expandTemplate(engine: Engine, template: string, data: string): string {
  const t = textBytes(template);
  const d = textBytes(data || "{}");
  const tp = put(engine, t);
  const dp = put(engine, d);
  const need = engine.engine_expand_len(tp, t.length, dp, d.length);
  const outPtr = engine.blood_alloc(Math.max(need, 1), 16);
  const wrote = engine.engine_expand(tp, t.length, dp, d.length, outPtr, Math.max(need, 1));
  const text = new TextDecoder().decode(new Uint8Array(engine.memory.buffer, outPtr, Math.max(wrote, 0)));
  engine.blood_free(tp, t.length);
  engine.blood_free(dp, d.length);
  engine.blood_free(outPtr, Math.max(need, 1));
  const report = JSON.parse(text) as { ok: boolean; document?: unknown; errors?: { message: string }[] };
  if (!report.ok) throw new Error(report.errors?.[0]?.message || "expand failed");
  return JSON.stringify(report.document);
}

export function hitTest(engine: Engine, json: string, page: number, x: number, y: number): string {
  const input = textBytes(json);
  const inPtr = put(engine, input);
  const xm = Math.round(x * 1000);
  const ym = Math.round(y * 1000);
  const need = engine.engine_hit_len(inPtr, input.length, page, xm, ym);
  if (need <= 0) {
    engine.blood_free(inPtr, input.length);
    return "";
  }
  const outPtr = engine.blood_alloc(need, 16);
  const wrote = engine.engine_hit(inPtr, input.length, page, xm, ym, outPtr, need);
  const id = new TextDecoder().decode(new Uint8Array(engine.memory.buffer, outPtr, Math.max(wrote, 0)));
  engine.blood_free(inPtr, input.length);
  engine.blood_free(outPtr, need);
  return id;
}

export function readCaret(engine: Engine, json: string, id: string, index: number): { x: number; y: number; h: number; index: number; len: number; text: string } | null {
  if (!engine.engine_caret || !engine.engine_caret_len) return null;
  const input = textBytes(json);
  const name = textBytes(id);
  const inPtr = put(engine, input);
  const idPtr = put(engine, name);
  const need = engine.engine_caret_len(inPtr, input.length, idPtr, name.length, index);
  if (need <= 0) {
    engine.blood_free(inPtr, input.length);
    engine.blood_free(idPtr, name.length);
    return null;
  }
  const outPtr = engine.blood_alloc(need, 16);
  const wrote = engine.engine_caret(inPtr, input.length, idPtr, name.length, index, outPtr, need);
  const text = new TextDecoder().decode(new Uint8Array(engine.memory.buffer, outPtr, Math.max(wrote, 0)));
  engine.blood_free(inPtr, input.length);
  engine.blood_free(idPtr, name.length);
  engine.blood_free(outPtr, need);
  try {
    return JSON.parse(text) as { x: number; y: number; h: number; index: number; len: number; text: string };
  } catch {
    return null;
  }
}

export function readBounds(engine: Engine, json: string, page: number): { id: string; x: number; y: number; w: number; h: number }[] {
  const input = textBytes(json);
  const inPtr = put(engine, input);
  const need = engine.engine_bounds_len(inPtr, input.length, page);
  if (need < 0) {
    engine.blood_free(inPtr, input.length);
    return [];
  }
  const outPtr = engine.blood_alloc(need, 16);
  engine.engine_bounds(inPtr, input.length, page, outPtr, need);
  const text = new TextDecoder().decode(new Uint8Array(engine.memory.buffer, outPtr, need));
  engine.blood_free(inPtr, input.length);
  engine.blood_free(outPtr, need);
  return JSON.parse(text);
}
