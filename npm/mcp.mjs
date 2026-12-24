/** Lets AI agents make PDFs over the Model Context Protocol: one JSON message per line on stdin and stdout. */

import { readFileSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { createInterface } from "node:readline";
import { findBlanks, formatJson, loadEngine, makeTemplate, placeBlanks, textsOf } from "./node.mjs";
import { readFiles } from "./files.mjs";

const VERSIONS = ["2025-06-18", "2025-03-26", "2024-11-05"];
const { version } = JSON.parse(readFileSync(new URL("./package.json", import.meta.url), "utf8"));
const path = (description) => ({ type: "string", description: `${description} Use an absolute path.` });
const schema = (properties, required) => ({ type: "object", properties, required });

const TOOLS = [
  {
    name: "guide", description: "Read this first when you write a template yourself: the whole format of templates and data, with a complete example.", inputSchema: schema({}, []), annotations: { readOnlyHint: true },
    run: () => readFileSync(new URL("./dist/guide.md", import.meta.url), "utf8"),
  },
  {
    name: "template_from_pdf",
    description: "Make a new PDF that looks like an existing one. Turns a reference PDF into a template and its data. Without `blanks` it guesses what changes, and returns all texts with their ids. Look at them, and call it again with your own `blanks` when names are poor or something is missing. Then change the data file, and call `render`.",
    inputSchema: schema({
      pdf: path("The reference PDF."), template: path("Where the template goes, such as invoice.template.json."), data: path("Where the data goes, such as invoice.data.json."),
      blanks: { type: "array", description: "What changes from one document to the next. The rows of a table are named lines[0].amount, lines[1].amount.", items: schema({ id: { type: "string", description: "The id of the text." }, value: { type: "string", description: "The words in this text that change, copied exactly." }, name: { type: "string", description: "A name such as total or customer.name." } }, ["id", "value", "name"]) },
    }, ["pdf", "template", "data"]),
    run(engine, args) {
      const read = engine.importPdf(new Uint8Array(readFileSync(args.pdf)));
      if (!read.ok) throw new Error(`${read.message} ${read.hint}`);
      const blanks = args.blanks ? placeBlanks(read.document, args.blanks) : findBlanks(read.document);
      const { template, data, left } = makeTemplate(read.document, blanks, engine.allBounds(read.document)), report = engine.check(template, data);
      writeFileSync(args.template, formatJson(template));
      writeFileSync(args.data, formatJson(data));
      const kept = new Set(blanks.filter((blank) => !left.includes(blank)).map(({ id, name }) => `${id} ${name}`));
      return {
        wrote: [args.template, args.data], pages: report.pages, data,
        not_used: (args.blanks ?? []).filter(({ id, name }) => !kept.has(`${id} ${name}`)),
        texts: textsOf(read.document).slice(0, 1500).map(({ id, page, x, y, text }) => ({ id, page: page + 1, x: Math.round(x), y: Math.round(y), text })),
        notes: read.notes.map(({ message, pages }) => `${message}${pages.length ? ` Page ${pages.map((page) => page + 1).join(", ")}.` : ""}`),
        fonts: read.fonts.length ? "The fonts of a PDF often hold only the letters that it prints. When `render` warns about a missing letter, use the `like` font for that text in the template." : undefined, similar_fonts: read.fonts,
      };
    },
  },
  {
    name: "check", description: "List everything that is wrong or looks wrong in a template with its data: unknown names, overlaps, lost letters, text outside the page. Makes no PDF.", annotations: { readOnlyHint: true },
    inputSchema: schema({ template: path("The template or document."), data: path("The data.") }, ["template"]),
    run: (engine, args) => { const { report } = load(engine, args); return { ok: report.ok, pages: report.pages, problems: report.problems }; },
  },
  {
    name: "render", description: "Make the PDF from a template and its data. An error stops it, and the answer says what to fix. Read the warnings too, and look at the pages of the PDF before you say that it is done.",
    inputSchema: schema({ template: path("The template or document."), data: path("The data."), out: path("Where the PDF goes.") }, ["template", "out"]),
    run(engine, args) {
      const { template, data, files, report } = load(engine, args);
      if (!report.ok) return { ok: false, problems: report.problems };
      const document = report.kind === "document" ? template : engine.fill(template, data, files).document;
      writeFileSync(args.out, engine.pdf(document, { files }));
      return { ok: true, wrote: args.out, pages: report.pages, problems: report.problems };
    },
  },
  {
    name: "pages", description: "Split, join, reorder or turn PDFs. The pages are copied exactly. Name the pages of the new PDF in their order.",
    inputSchema: schema({
      pdfs: { type: "array", items: { type: "string" }, description: "The PDFs. Use absolute paths." }, out: path("Where the new PDF goes."),
      pages: { type: "array", description: "Without it, all pages of all PDFs.", items: schema({ pdf: { type: "integer", description: "Which of `pdfs`, from 1." }, page: { type: "integer", description: "The page, from 1." }, turn: { type: "integer", enum: [0, 90, 180, 270], description: "To the right." } }, ["pdf", "page"]) },
    }, ["pdfs", "out"]),
    run(engine, args) {
      const files = args.pdfs.map((file) => new Uint8Array(readFileSync(file)));
      const all = files.flatMap((file, i) => { const info = engine.pdfInfo(file); if (!info.ok) throw new Error(`${args.pdfs[i]}: ${info.message} ${info.hint}`); return info.pages.map((_, page) => ({ file: i, page })); });
      const picks = args.pages?.map(({ pdf, page, turn = 0 }) => ({ file: pdf - 1, page: page - 1, turn })) ?? all;
      const wrong = picks.find((pick) => !all.some((one) => one.file === pick.file && one.page === pick.page));
      if (wrong) throw new Error(`There is no page ${wrong.page + 1} in PDF ${wrong.file + 1}.`);
      writeFileSync(args.out, engine.pdfPages(files, picks));
      return { wrote: args.out, pages: picks.length };
    },
  },
];

function load(engine, args) {
  const template = readFileSync(args.template, "utf8"), data = args.data ? readFileSync(args.data, "utf8") : undefined;
  return { template, data, ...readFiles(engine, template, data, dirname(resolve(args.template))) };
}

export async function serveAgents(input = process.stdin, output = process.stdout) {
  const engine = await loadEngine();
  const say = (message) => output.write(`${JSON.stringify({ jsonrpc: "2.0", ...message })}\n`);
  for await (const line of createInterface({ input })) {
    if (!line.trim()) continue;
    let message;
    try { message = JSON.parse(line); } catch { say({ id: null, error: { code: -32700, message: "This is not JSON." } }); continue; }
    const { id, method, params } = message;
    // A message without an id wants no answer.
    if (id === undefined) continue;
    if (method === "initialize") say({ id, result: { protocolVersion: VERSIONS.includes(params?.protocolVersion) ? params.protocolVersion : VERSIONS[0], capabilities: { tools: {} }, serverInfo: { name: "bloodmark", version }, instructions: "Bloodmark makes PDFs from a template and data. Have a PDF that the new one must look like? Use `template_from_pdf`, change the data, and `render`. Else read `guide`, write both files, `check`, and `render`." } });
    else if (method === "ping") say({ id, result: {} });
    else if (method === "tools/list") say({ id, result: { tools: TOOLS.map(({ run, ...tool }) => tool) } });
    else if (method === "tools/call") {
      const tool = TOOLS.find((one) => one.name === params?.name);
      if (!tool) { say({ id, error: { code: -32602, message: `There is no tool "${params?.name}".` } }); continue; }
      try {
        const missing = tool.inputSchema.required.filter((key) => params.arguments?.[key] === undefined);
        if (missing.length) throw new Error(`Give ${missing.join(" and ")}.`);
        const value = tool.run(engine, params.arguments ?? {});
        say({ id, result: { content: [{ type: "text", text: typeof value === "string" ? value : JSON.stringify(value) }], isError: value.ok === false } });
      } catch (error) {
        say({ id, result: { content: [{ type: "text", text: error.message }], isError: true } });
      }
    } else say({ id, error: { code: -32601, message: `There is no method "${method}".` } });
  }
}
