/** WASM core: layout, PDF, hit testing, and PDF-to-JSON. */

export { pdfToJson, pdfToJsonBestEffort } from "./pdf.js";

export type Engine = {
  memory: WebAssembly.Memory;
  blood_alloc: (n: number, align: number) => number;
  blood_free: (ptr: number, n: number) => void;
  engine_render: (inp: number, ilen: number, out: number, olen: number) => number;
  engine_packed_len: (inp: number, ilen: number) => number;
  engine_pdf: (inp: number, ilen: number, out: number, olen: number) => number;
  engine_pdf_len: (inp: number, ilen: number) => number;
  engine_pdf_to_json: (inp: number, ilen: number, out: number, olen: number) => number;
  engine_pdf_to_json_len: (inp: number, ilen: number) => number;
  engine_bounds: (inp: number, ilen: number, page: number, out: number, olen: number) => number;
  engine_bounds_len: (inp: number, ilen: number, page: number) => number;
  __wasm_call_ctors?: () => void;
};

export async function loadEngine(bytes: BufferSource): Promise<Engine> {
  const { instance } = await WebAssembly.instantiate(bytes, {});
  const engine = instance.exports as unknown as Engine;
  engine.__wasm_call_ctors?.();
  return engine;
}

function put(engine: Engine, bytes: Uint8Array): number {
  const ptr = engine.blood_alloc(bytes.length, 16);
  if (!ptr) throw new Error("alloc");
  new Uint8Array(engine.memory.buffer, ptr, bytes.length).set(bytes);
  return ptr;
}

export function renderPdf(engine: Engine, json: string): Uint8Array {
  const input = new TextEncoder().encode(json);
  const inPtr = put(engine, input);
  const need = engine.engine_pdf_len(inPtr, input.length);
  if (need < 0) throw new Error("pdf layout failed");
  const outPtr = engine.blood_alloc(need, 16);
  const wrote = engine.engine_pdf(inPtr, input.length, outPtr, need);
  if (wrote < 0) throw new Error("pdf failed");
  const pdf = new Uint8Array(engine.memory.buffer, outPtr, wrote).slice();
  engine.blood_free(inPtr, input.length);
  engine.blood_free(outPtr, need);
  return pdf;
}

export function extractEmbeddedJson(engine: Engine, pdf: Uint8Array): unknown {
  const inPtr = put(engine, pdf);
  const need = engine.engine_pdf_to_json_len(inPtr, pdf.length);
  if (need < 0) throw new Error("pdf has no embedded document json");
  const outPtr = engine.blood_alloc(need, 16);
  const wrote = engine.engine_pdf_to_json(inPtr, pdf.length, outPtr, need);
  const text = new TextDecoder().decode(new Uint8Array(engine.memory.buffer, outPtr, wrote));
  engine.blood_free(inPtr, pdf.length);
  engine.blood_free(outPtr, need);
  return JSON.parse(text);
}
