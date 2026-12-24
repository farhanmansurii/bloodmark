/** The slow work of the engine: the wall, ready designs and the PDF. It runs in a worker, and on the page when there is none. */

import { loadEngine, paintPage, readPicture, type Engine, type Files } from "@bloodmark/core";
import { COUNT, designAt, look, stopped, template, wrong } from "./designs";
import { guest, piece, type Field, type Kind } from "./guests";
import { FONT_FILES, money, type Layout } from "./letter";
import { surface } from "./surface";

export type Wall = { do: "wall"; id: number; ids: number[]; /** Of the whole wall. */ kinds: Uint8Array; field: Field; layout: Layout; tile: number };
export type Job =
  | Wall
  | { do: "faces"; id: number; layout: Layout; tile: number }
  | { do: "design"; id: number; name: string; files: string[]; high: number; base: string }
  | { do: "pdf"; id: number; document: object; files: Files };
export type Done = { id: number; /** In milliseconds. */ took?: number; sheet?: ImageBitmap | HTMLCanvasElement; faces?: (ImageBitmap | HTMLCanvasElement)[]; pdf?: Uint8Array; failed?: string; };

export type Start = { engine: string; fonts: Files };

// The painter of the core makes a canvas for every photo, and a worker has no page to make it with.
if (typeof document === "undefined") Object.assign(globalThis, { document: { createElement: () => surface() } });

/** Thousands of small drawings would keep the graphics card from showing the page, so a press draws them itself. */
const quiet = (canvas: HTMLCanvasElement) => (canvas.getContext("2d", { willReadFrequently: true }), canvas);

const hand = (canvas: HTMLCanvasElement) => ("transferToImageBitmap" in canvas ? (canvas as unknown as OffscreenCanvas).transferToImageBitmap() : canvas);

async function uri(url: string) {
  const answer = await fetch(url);
  if (!answer.ok) throw new Error(`${url} did not load.`);
  const reader = new FileReader();
  reader.readAsDataURL(await answer.blob());
  await new Promise((done, fail) => { reader.onload = done; reader.onerror = fail; });
  return reader.result as string;
}

/** Fills the one template for some people. */
function fill(engine: Engine, fonts: Files, layout: Layout, people: object[], only?: number) {
  const filled = engine.fill(template(layout, only), { people }, fonts);
  if (!filled.ok) throw new Error(filled.problems[0]?.message);
  return (filled.document as any).pages as any[];
}
/** Every design with the typo, and after it the same one when it is stopped. */
function faces(engine: Engine, fonts: Files, { layout, tile }: Extract<Job, { do: "faces" }>) {
  const people = Array.from({ length: COUNT * 2 }, (_, i) => ({ ...(i % 2 ? stopped : wrong(i >> 1)), design: i >> 1, name: "you", total: "{{totl}}", code: "2500" }));
  const picture = readPicture(engine.render({ version: 1, kind: "document", font_files: FONT_FILES, pages: fill(engine, fonts, layout, people) }, fonts));
  return people.map((_, i) => { const one = quiet(surface()); paintPage(one, picture, i, tile / layout.W); return hand(one); });
}

/** All documents of the wall, filled design by design. */
function documents(engine: Engine, fonts: Files, { field, layout, kinds }: Wall) {
  const { across, home } = field, all = Array.from(kinds, (_, id) => guest(id, across)), amounts = money(engine, all.map((one) => one.due));
  const print = (ids: number[], kindOf: (id: number) => Kind) => {
    const made = new Map<number, any>();
    for (let design = 0; design < COUNT; design++) {
      const own = ids.filter((id) => designAt(id, across) === design);
      fill(engine, fonts, layout, own.map((id) => ({ ...look(design, kindOf(id)), design, name: all[id].name, total: amounts[id], code: String(100000 + id * 7) })), design).forEach((page, i) => made.set(own[i], page));
    }
    return made;
  };
  const ids = [...all.keys()], kind = (id: number) => (kinds[id] & 3) as Kind, edges = ids.filter((id) => kinds[id] >= 4 && id !== home);
  // A sheet on the edge of the mark is printed in both colours, and the outline of the mark cuts the second one.
  const plain = print(ids, (id) => (kinds[id] >= 4 ? 0 : kind(id))), marked = print(edges, kind), pages = ids.map((id) => plain.get(id));
  for (const id of edges) {
    const { fill: paper, elements, size: [w, h] } = marked.get(id);
    pages[id].elements = [...pages[id].elements, { type: "group", clip: { type: "path", d: piece(field, id, kind(id)) }, elements: [{ type: "rect", x: 0, y: 0, w, h, fill: paper }, ...elements] }];
  }
  return pages;
}
let filled: { key: string; pages: any[] } | undefined;

/** The documents lie side by side on one sheet, each `tile` pixels wide. */
function wall(engine: Engine, fonts: Files, job: Wall) {
  const key = JSON.stringify(job.field);
  if (filled?.key !== key) filled = { key, pages: documents(engine, fonts, job) };
  const pages = job.ids.map((id) => ({ ...filled!.pages[id] })), edges = job.ids.map((id) => job.kinds[id] >= 4);
  // Words that are less than two pixels high are only noise, and they cost as much as large ones.
  const seen = (3 * pages[0].size[0]) / job.tile;
  const large = (nodes: any[]): any[] => nodes.filter((node) => !(node.type === "text" && node.font_size < seen)).map((node) => (node.elements ? { ...node, elements: large(node.elements) } : node));
  for (const page of pages) page.elements = large(page.elements);
  const picture = readPicture(engine.render({ version: 1, kind: "document", font_files: FONT_FILES, pages }, fonts));
  const [W, H] = pages[0].size, high = Math.max(1, Math.floor((job.tile * H) / W));
  if (!edges.some(Boolean)) {
    // All of them on one wide page is one drawing instead of many.
    const wide = quiet(surface()), ops = picture.pages.flatMap(({ ops }, i) => {
      // The picture is new and nobody else has it, so its points are moved in place. Copies cost more than the drawing.
      for (const op of ops) {
        op.x += i * W;
        op.x2 += i * W;
        op.m[4] += i * W;
        for (const { p } of op.path) for (let at = 0; at < p.length; at += 2) p[at] += i * W;
      }
      return ops;
    });
    paintPage(wide, { ...picture, pages: [{ ...picture.pages[0], w: pages.length * W, h: (high * W) / job.tile, ops }] }, 0, job.tile / W);
    return wide;
  }
  const sheet = quiet(surface(job.tile * pages.length, high)), ctx = sheet.getContext("2d")!, one = quiet(surface());
  pages.forEach((_, i) => {
    paintPage(one, picture, i, job.tile / W);
    // Its last row of pixels can be half empty, so it stays behind.
    ctx.drawImage(one, 0, 0, job.tile, high, i * job.tile, 0, job.tile, high);
  });
  return sheet;
}

async function design(engine: Engine, job: Extract<Job, { do: "design" }>) {
  const at = (file: string) => new URL(`examples/${file}`, job.base).href;
  const [template, data, ...own] = await Promise.all([...["template", "data"].map((part) => fetch(at(`${job.name}.${part}.json`)).then((answer) => answer.text())), ...job.files.map((file) => uri(at(file)))]);
  const files = Object.fromEntries(job.files.map((file, i) => [file, own[i]]));
  const filled = engine.fill(template, data, files);
  if (!filled.ok) throw new Error(filled.problems[0]?.message);
  const picture = readPicture(engine.render(filled.document, files)), canvas = quiet(surface());
  paintPage(canvas, picture, 0, job.high / picture.pages[0].h);
  return canvas;
}

export async function press({ engine: url, fonts }: Start) {
  const engine = await loadEngine(url);
  return async (job: Job): Promise<Done> => {
    const began = performance.now();
    try {
      if (job.do === "pdf") return { id: job.id, pdf: engine.pdf(job.document, { files: job.files }) };
      if (job.do === "faces") return { id: job.id, faces: faces(engine, fonts, job) };
      return { id: job.id, sheet: hand(job.do === "wall" ? wall(engine, fonts, job) : await design(engine, job)), took: performance.now() - began };
    } catch (error) {
      return { id: job.id, failed: error instanceof Error ? error.message : String(error) };
    }
  };
}
