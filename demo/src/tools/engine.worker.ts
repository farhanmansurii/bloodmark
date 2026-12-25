/** Runs the engine away from the page, so the page moves on while a large PDF is read. */

import { findBlanks, loadEngine, type Engine } from "@bloodmark/core";

const engine = loadEngine(new URL(import.meta.env.VITE_ENGINE, self.name));

const jobs = {
  info: (engine: Engine, pdf: Uint8Array) => engine.pdfInfo(pdf),
  pages: (engine: Engine, ...args: Parameters<Engine["pdfPages"]>) => engine.pdfPages(...args),
  pdf: (engine: Engine, document: object) => engine.pdf(document),
  /** The document of a PDF, its drawing, and with `whole` also the places of its texts. */
  read(engine: Engine, pdf: Uint8Array, whole = false) {
    const read = engine.importPdf(pdf);
    if (read.ok === false) return read;
    return { ...read, document: whole ? read.document : null, packed: engine.render(read.document), boxes: whole ? engine.allBounds(read.document) : [], blanks: whole ? findBlanks(read.document) : [] };
  },
  fill(engine: Engine, template: object, data: object) {
    const report = engine.check(template, data), filled = report.ok ? engine.fill(template, data) : null;
    if (!filled?.ok) return { problems: report.problems };
    const document = filled.document;
    return { problems: report.problems, document, packed: engine.render(document), boxes: engine.allBounds(document) };
  },
};
export type Jobs = typeof jobs;

self.onmessage = async ({ data: { id, name, args } }) => {
  try {
    self.postMessage({ id, value: (jobs[name as keyof Jobs] as Function)(await engine, ...args) });
  } catch (error) {
    self.postMessage({ id, failed: error instanceof Error ? error.message : String(error) });
  }
};
