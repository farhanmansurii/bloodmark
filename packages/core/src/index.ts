/** The engine for the browser and Node: check, fill, draw, export. */

import { lineAt, mapJson } from "./json.ts";

export { pdfToJson, pdfToJsonBestEffort } from "./pdf.ts";
export { formatJson, lineAt, mapJson, pathAt, type Spot } from "./json.ts";
export { findBlanks, isName, makeTemplate, nameFrom, placeBlanks, textsOf, type Blank, type Words } from "./template.ts";
export { letterOf, readSheet, SheetError, type Cell, type Sheet, type SheetLine } from "./sheet.ts";
export { dataOf, fileNames, matchColumns, placesOf, sharedPlaces, type Match, type Place, type RowProblem } from "./match.ts";
export { htmlToTemplate, pictureSize, type HtmlNote, type HtmlOptions } from "./html/index.ts";
export { zip } from "./zip.ts";
export { paintPage, readPicture, type Picture } from "./paint.ts";

export type Problem = {
  level: "error" | "warning";
  code: string;
  in: "template" | "data";
  path: string;
  line?: number;
  column?: number;
  message: string;
  hint?: string;
};
export type CheckReport = { ok: boolean; kind: "template" | "document"; pages: number; problems: Problem[] };
export type FillReport =
  | { ok: true; document: Record<string, unknown>; problems: Problem[] }
  /** `pages` counts what could be read. Only the browser engine tells it. */
  | { ok: false; pages?: number; problems: Problem[] };
export type Box = { id: string; x: number; y: number; w: number; h: number };
export type Caret = { x: number; y: number; h: number; index: number; len: number; text: string };
/** `packed` are the pages, for `readPicture`. The id of a box is the place of its element in the template, and in a `repeat` the turn follows, as in `pages[0].elements[4]@2`. */
export type Redraw = (FillReport & { ok: true; boxes: Box[][]; packed: Uint8Array }) | (FillReport & { ok: false });
/**
 * Where the lines of a table stand, in its own points: left and right of each column, and above and below each printed row.
 * `amount` is the left end of the amount in each footer line without cells. `fit` is how wide each column must be so that nothing breaks.
 */
export type TableParts = { x: number[]; y: number[]; amount: (number | null)[]; fit: number[] };
/** Why a PDF cannot be used, and what to do. */
/** `locked` when the file needs a password. */
export type BadPdf = { ok: false; message: string; hint: string; locked?: boolean };
export type PdfInfo = { ok: true; pages: { w: number; h: number }[] } | BadPdf;
/** `file` and `page` count from 0. `turn` goes to the right in steps of 90. Each of `over` is printed on top, from its top left corner. */
export type PagePick = { file: number; page: number; turn?: number; over?: { file: number; page: number }[] };
/** `passwords` open the files, in their order. `password` locks the new one. `dpi` makes it smaller: photos get no more dots than that. */
export type PdfFinish = { passwords?: string[]; password?: string; dpi?: number };
/** `fonts` are those that came out of the PDF. They often hold only the letters that it prints, and `like` is the built-in font for the others. */
export type PdfImport = { ok: true; document: Record<string, unknown>; fonts: { name: string; like: string }[]; notes: { message: string; pages: number[] }[] } | BadPdf;
/** File name, as used in `src`, to a `data:` URI. */
export type Files = Record<string, string>;
type Json = string | object;

type Call = (...args: number[]) => number;
type Exports = { memory: WebAssembly.Memory; blood_alloc: Call; blood_free: Call; __wasm_call_ctors?: () => void } & Record<string, Call>;

const encoder = new TextEncoder();
const decoder = new TextDecoder();
const TOO_SMALL = -2;
const PHOTO_CACHE = 48 * 1024 * 1024;

const text = (json: Json) => (typeof json === "string" ? json : JSON.stringify(json));

/** Puts files where the engine looks for them. Text that is not JSON passes through, so the engine can report it. */
function withFiles(json: Json, files?: Files): string {
  if (!files || !Object.keys(files).length) return text(json);
  let root: { assets?: Record<string, unknown> };
  try {
    root = typeof json === "string" ? JSON.parse(json) : json;
  } catch {
    return text(json);
  }
  if (!root || typeof root !== "object" || Array.isArray(root)) return text(json);
  const assets = Object.fromEntries(Object.entries(files).map(([name, data]) => [name, { data }]));
  return JSON.stringify({ ...root, assets: { ...assets, ...root.assets } });
}

export class Engine {
  #module: WebAssembly.Module;
  #live?: Exports;
  #photos = 0;
  /** False for an older engine, which prepares the photos again for each PDF. */
  #keepsPhotos = false;
  /** How much each export wrote last time, so that the next answer fits at the first try. */
  #wrote = new Map<string, number>();

  constructor(module: WebAssembly.Module, instance: WebAssembly.Instance) {
    this.#module = module;
    this.#start(instance);
  }

  #start(instance: WebAssembly.Instance): Exports {
    const live = instance.exports as unknown as Exports;
    live.__wasm_call_ctors?.();
    this.#photos = live.blood_alloc(PHOTO_CACHE, 16);
    new Uint8Array(live.memory.buffer, this.#photos, PHOTO_CACHE).fill(0);
    this.#keepsPhotos = "engine_pdf_cached" in live;
    this.#live = live;
    return live;
  }

  /** Runs one export. `args` gives the numbers between the inputs and the output buffer. */
  #run(name: string, inputs: string[] | Uint8Array[], args: number[] = [], tail: number[] = []): Uint8Array | null {
    const live = this.#live ?? this.#start(new WebAssembly.Instance(this.#module, {}));
    const given = inputs.map((input) => {
      const bytes = typeof input === "string" ? encoder.encode(input) : input;
      const at = live.blood_alloc(Math.max(bytes.length, 1), 16);
      new Uint8Array(live.memory.buffer, at, bytes.length).set(bytes);
      return { at, length: bytes.length };
    });
    const input = [...given.flatMap((g) => [g.at, g.length]), ...args];
    try {
      const longest = Math.max(...given.map((g) => g.length));
      // A document is larger than its PDF, because its pictures and fonts are written as text. A long table is much smaller than its PDF.
      const likely = GROWS.has(name) ? Math.min(longest * 8, longest * 2 + (8 << 20)) : longest;
      let room = 256 * 1024 + Math.ceil(Math.max(likely, (this.#wrote.get(name) ?? 0) * 1.25));
      for (let tries = 1; ; tries++) {
        const out = live.blood_alloc(room, 16);
        const wrote = live[name](...input, out, room, ...tail);
        const bytes = wrote >= 0 ? new Uint8Array(live.memory.buffer, out, wrote).slice() : null;
        live.blood_free(out, room);
        if (wrote !== TOO_SMALL) {
          this.#wrote.set(name, Math.max(wrote, 0));
          return bytes;
        }
        // Asking for the length does all of the work too, so first try once with much more room.
        const need = tries === 1 ? room + Math.min(room * 3, 64 << 20) : live[LENGTH[name] ?? `${name}_len`](...input, ...tail);
        if (need <= room) return null;
        room = need;
      }
    } catch (cause) {
      this.#live = undefined;
      throw new Error("The engine stopped while it read this file. That is a bug in bloodmark.", { cause });
    } finally {
      if (this.#live) for (const g of given) live.blood_free(g.at, Math.max(g.length, 1));
    }
  }

  #json<T>(name: string, inputs: string[] | Uint8Array[], args: number[] = []): T | null {
    const bytes = this.#run(name, inputs, args);
    return bytes?.length ? (JSON.parse(decoder.decode(bytes)) as T) : null;
  }

  /** Lists everything that is wrong or looks wrong. Makes no PDF. */
  check(template: Json, data: Json = "{}", files?: Files): CheckReport {
    const report = this.#json<CheckReport>("engine_check", [withFiles(template, files), text(data)])!;
    return { ...report, problems: placed(report.problems, template, files) };
  }

  /** Fills a template with data. The result is a document. */
  fill(template: Json, data: Json = "{}", files?: Files): FillReport {
    return this.#filled(this.#json<FillReport>("engine_fill", [withFiles(template, files), text(data)])!, template, files);
  }

  /** Fills and draws in one go, which is what an editor needs after each change. */
  redraw(template: Json, data: Json = "{}", files?: Files): Redraw {
    const bytes = this.#run("engine_redraw", [withFiles(template, files), text(data)], [this.#photos, PHOTO_CACHE]);
    if (!bytes) throw new Error("This document cannot be drawn. Run a check to see why.");
    const end = 4 + new DataView(bytes.buffer).getUint32(0, true);
    const report = this.#filled(JSON.parse(decoder.decode(bytes.subarray(4, end))) as Redraw, template, files);
    return report.ok ? { ...report, packed: bytes.slice(end) } : report;
  }

  /** The files are not from the document, so they go out of it again. */
  #filled<T extends FillReport>(report: T, template: Json, files?: Files): T {
    if (report.ok && files) {
      const assets = { ...(report.document.assets as object | undefined) } as Record<string, unknown>;
      for (const name of Object.keys(files)) delete assets[name];
      const { assets: _, ...rest } = report.document;
      report.document = Object.keys(assets).length ? { ...rest, assets } : rest;
    }
    return { ...report, problems: placed(report.problems, template, files) };
  }

  /** Draws a document. Read the result with `readPicture`. */
  render(document: Json, files?: Files): Uint8Array {
    const packed = this.#run("engine_render_cached", [withFiles(document, files)], [this.#photos, PHOTO_CACHE]);
    if (!packed) throw new Error("This document cannot be drawn. Run a check to see why.");
    return packed;
  }

  pdf(document: Json, options: { embedSource?: boolean; files?: Files } = {}): Uint8Array {
    const [name, slot] = this.#keepsPhotos ? ["engine_pdf_cached", [this.#photos, PHOTO_CACHE]] as const : ["engine_pdf", []] as const;
    const pdf = this.#run(name, [withFiles(document, options.files)], [...slot], [options.embedSource ? 1 : 0]);
    if (!pdf) throw new Error("This document cannot be exported. Run a check to see why.");
    return pdf;
  }

  /** The pages of any PDF, and how large people see them. */
  pdfInfo(pdf: Uint8Array): PdfInfo {
    return this.#json<PdfInfo>("engine_pdf_info", [pdf])!;
  }

  /** Makes a PDF out of pages of other ones. The pages are copied as they are, and `null` means all of them. Null when a file, a page or a password cannot be used. */
  pdfPages(files: Uint8Array[], pages: PagePick[] | null, { password, ...options }: PdfFinish = {}): Uint8Array | null {
    const all = new Uint8Array(files.reduce((sum, file) => sum + file.length, 0));
    let at = 0;
    for (const file of files) { all.set(file, at); at += file.length; }
    return this.#run("engine_pdf_pages", [encoder.encode(JSON.stringify({ files: files.map((file) => file.length), ...(pages && { pages }), ...options, ...(password && { password, seed: [...crypto.getRandomValues(new Uint8Array(32))].map((byte) => byte.toString(16).padStart(2, "0")).join("") }) })), all]);
  }

  /** Makes a document out of any PDF, with texts, shapes and pictures that people can change. `notes` says what it had to leave out. */
  importPdf(pdf: Uint8Array): PdfImport {
    return this.#json<PdfImport>("engine_pdf_import", [pdf])!;
  }

  /** The id of the top element at a point, in points from the top left. Empty when there is none. */
  hit(document: Json, page: number, x: number, y: number, files?: Files): string {
    const id = this.#run("engine_hit", [withFiles(document, files)], [page, Math.round(x * 1000), Math.round(y * 1000)]);
    return id ? decoder.decode(id) : "";
  }

  /** The printed box of every element on a page. */
  bounds(document: Json, page: number, files?: Files): Box[] {
    return this.#json<Box[]>("engine_bounds", [withFiles(document, files)], [page]) ?? [];
  }

  /** The boxes of all pages, faster than one page after the other. */
  allBounds(document: Json, files?: Files): Box[][] {
    return this.#json<Box[][]>("engine_bounds", [withFiles(document, files)], [-1]) ?? [];
  }

  /** Null when the document has no table with this id. */
  parts(document: Json, id: string, files?: Files): TableParts | null {
    return this.#json<TableParts>("engine_parts", [withFiles(document, files), id]);
  }

  caret(document: Json, id: string, index: number, files?: Files): Caret | null {
    return this.#json<Caret>("engine_caret", [withFiles(document, files), id], [index]);
  }
}

/** Their answer can be much longer than the input. */
const GROWS = new Set(["engine_pdf_import", "engine_pdf", "engine_pdf_cached"]);
const LENGTH: Record<string, string> = { engine_render_cached: "engine_packed_len_cached" };

/** The engine saw the text with the files added, so look the places up again in the text people see. */
function placed(problems: Problem[], template: Json, files?: Files): Problem[] {
  if (typeof template !== "string" || !files || !Object.keys(files).length) return problems;
  const spots = mapJson(template);
  return problems.map((problem) => {
    const spot = problem.in === "template" ? spots.get(problem.path) : undefined;
    return spot ? { ...problem, ...lineAt(template, spot.start) } : problem;
  });
}

/** Compiles while the file comes in, if the browser and the server allow it. */
async function compile(url: string | URL): Promise<WebAssembly.Module> {
  const response = await fetch(url);
  if (WebAssembly.compileStreaming && response.headers.get("content-type")?.trim().toLowerCase() === "application/wasm") {
    // A body can be read only once, so after a failure the file is fetched again.
    try { return await WebAssembly.compileStreaming(response); } catch { return WebAssembly.compile(await (await fetch(url)).arrayBuffer()); }
  }
  return WebAssembly.compile(await response.arrayBuffer());
}

/** Loads the engine from a URL, from the bytes of `engine.wasm`, or from these bytes compiled. */
export async function loadEngine(source: string | URL | BufferSource | WebAssembly.Module): Promise<Engine> {
  const module = source instanceof WebAssembly.Module ? source : typeof source === "string" || source instanceof URL ? await compile(source) : await WebAssembly.compile(source);
  return new Engine(module, await WebAssembly.instantiate(module, {}));
}
