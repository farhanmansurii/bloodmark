/** Runs the engine away from the page, so typing never waits for a photo to be decoded. */

import { formatJson, loadEngine, type Box, type Engine, type Files, type Problem } from "@bloodmark/core";

export type Work = { template: string; data: string };
export type Ask =
  | { do: "start"; source: string | WebAssembly.Module }
  | { do: "files"; files: Files }
  /** With `files` it draws other work than what is open, such as an example. */
  | { do: "draw"; id: number; work: Work; files?: Files }
  | { do: "pdf"; id: number; work: Work; embedSource: boolean };
export type Drawn = {
  problems: Problem[];
  pages: number;
  /** Missing when an error stops the pages. */
  sheet?: { packed: Uint8Array; boxes: Box[][]; document: string };
  ms: number;
};
export type Answer = { id: number; drawn: Drawn } | { id: number; pdf: Uint8Array } | { id: number; failed: string };

/** Work can come before the engine. It waits for it. */
let begin: (engine: Promise<Engine>) => void;
const engine = new Promise<Engine>((done) => { begin = done; });
let files: Files = {};

type Node = { type?: string; id?: string; rule_color?: string; elements?: Node[]; pages?: Node[] };

/** Gives every element its own path as id, so a click on the page leads back to its place in the template. In a `repeat` the number of the turn follows, as in `pages[0].elements[4].elements[0]@2`. */
function marked(template: string) {
  const root = JSON.parse(template) as Node & { every_page?: Node };
  // A table keeps its id, because `{{tables.items.Total}}` needs it.
  const tables = new Map<string, string>();
  const mark = (nodes: Node[] | undefined, path: string, turn: string) => {
    if (!Array.isArray(nodes)) return;
    nodes.forEach((node, i) => {
      if (!node || typeof node !== "object") return;
      const place = `${path}[${i}]`;
      // The lines tell where the rows are. A table without lines gets some that nobody sees.
      if (node.type === "table" && node.rule_color === "none") node.rule_color = "#00000000";
      if (node.type === "table" && node.id && !node.id.includes("{{")) tables.set(node.id, place);
      else if (path.endsWith("elements")) node.id = place + turn;
      // A `repeat` inside hides the `index` of the one outside, so nobody knows the turn there.
      const inner = node.type !== "repeat" ? turn : turn ? "@" : "@{{index}}";
      mark(node.elements, `${place}.elements`, inner);
      mark(node.pages, `${place}.pages`, inner);
    });
  };
  mark(root.every_page?.elements, "every_page.elements", "");
  mark(root.pages, "pages", "");
  const placed = (box: Box) => {
    const [, path, turn, shape] = /^([^@]*)(?:@(\d*))?(.*)$/.exec(box.id)!;
    return { ...box, id: tables.get(box.id) ?? path + shape, turn: turn ? [Number(turn)] : undefined };
  };
  return { template: JSON.stringify(root), placed };
}

function draw(engine: Engine, { template, data }: Work, files: Files): Drawn {
  const from = performance.now();
  const done = (problems: Problem[], pages: number, sheet?: Drawn["sheet"]): Drawn => ({ problems, pages, sheet, ms: performance.now() - from });
  const plain = engine.fill(template, data, files);
  if (!plain.ok) {
    // Only a check counts the pages of a template with an error.
    const report = engine.check(template, data, files);
    return done(report.problems, report.pages);
  }
  // A fill finds the same problems as a check, and a document without an error holds every page.
  const { problems, document } = plain;
  const pages = (document.pages as unknown[]).length;
  const { template: traced, placed } = marked(template);
  const shown = engine.fill(traced, data, files);
  if (!shown.ok) return done(problems, pages);
  const packed = engine.render(shown.document, files);
  const boxes = engine.allBounds(shown.document, files).map((page) => page.map(placed));
  return done(problems, pages, { packed, boxes, document: formatJson(document) });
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
