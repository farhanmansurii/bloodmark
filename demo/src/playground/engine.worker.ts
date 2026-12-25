/** Runs the engine away from the page, so typing never waits for a photo to be decoded. */

import { formatJson, loadEngine, type Box, type Engine, type Files, type Problem } from "@bloodmark/core";

export type Work = { template: string; data: string };
export type Ask =
  | { do: "start"; source: string | WebAssembly.Module }
  | { do: "files"; files: Files }
  /** With `files` it draws other work than what is open, such as an example. */
  | { do: "draw"; id: number; work: Work; files?: Files }
  | { do: "pdf"; id: number; work: Work; embedSource: boolean }
  /** Some lines of a spreadsheet, each with its own data. Without `make` they are only checked. */
  | { do: "each"; id: number; template: string; lines: object[]; make: boolean }
  | { do: "join"; id: number; pdfs: Uint8Array[] };
export type Filled = { ok: boolean; problems: Problem[]; pdf?: Uint8Array };
export type Drawn = {
  problems: Problem[];
  pages: number;
  /** Missing when an error stops the pages. */
  sheet?: { packed: Uint8Array; boxes: Box[][]; document: string };
  ms: number;
};
export type Answer = { id: number; drawn: Drawn } | { id: number; pdf: Uint8Array } | { id: number; each: Filled[] } | { id: number; failed: string };

/** Work can come before the engine. It waits for it. */
let begin: (engine: Promise<Engine>) => void;
const engine = new Promise<Engine>((done) => { begin = done; });
let files: Files = {};

/** The turn of a `repeat` comes out of the id, which then is a place in the template. A row of a graph ends with its number. */
function placed(box: Box) {
  const [, path, turn, shape] = /^([^@]*)(?:@(\d*))?(.*)$/.exec(box.id)!;
  return { ...box, id: path + shape, turn: turn ? [Number(turn)] : undefined };
}

function draw(engine: Engine, { template, data }: Work, files: Files): Drawn {
  const from = performance.now();
  const report = engine.redraw(template, data, files), { problems } = report;
  if (report.ok === false) return { problems, pages: report.pages ?? 0, sheet: undefined, ms: performance.now() - from };
  const { document, packed } = report;
  const sheet = { packed, boxes: report.boxes.map((page) => page.map(placed)), document: formatJson(document) };
  return { problems, pages: (document.pages as unknown[]).length, sheet, ms: performance.now() - from };
}

self.onmessage = async ({ data: ask }: MessageEvent<Ask>) => {
  if (ask.do === "start") {
    begin(loadEngine(ask.source));
    return;
  }
  if (ask.do === "files") {
    files = ask.files;
    return;
  }
  const answer = (value: Answer, move: Transferable[] = []) => self.postMessage(value, { transfer: move });
  try {
    const live = await engine;
    if (ask.do === "draw") {
      const drawn = draw(live, ask.work, ask.files ?? files);
      answer({ id: ask.id, drawn }, drawn.sheet ? [drawn.sheet.packed.buffer] : []);
    } else if (ask.do === "each") {
      const each = ask.lines.map((data): Filled => {
        const filled = live.fill(ask.template, data, files);
        return { ok: filled.ok, problems: filled.problems, pdf: filled.ok && ask.make ? live.pdf(filled.document, { files }) : undefined };
      });
      answer({ id: ask.id, each }, each.flatMap((one) => (one.pdf ? [one.pdf.buffer] : [])));
    } else if (ask.do === "join") {
      const pdf = live.pdfPages(ask.pdfs, null);
      answer({ id: ask.id, pdf }, [pdf.buffer]);
    } else {
      const filled = live.fill(ask.work.template, ask.work.data, files);
      if (!filled.ok) throw new Error(filled.problems[0]?.message ?? "This template has a problem.");
      const pdf = live.pdf(filled.document, { embedSource: ask.embedSource, files });
      answer({ id: ask.id, pdf }, [pdf.buffer]);
    }
  } catch (error) {
    answer({ id: ask.id, failed: error instanceof Error ? error.message : String(error) });
  }
};
