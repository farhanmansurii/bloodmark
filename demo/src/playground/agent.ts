/** Lets an AI agent work in this page while people watch. How to use it is in docs/agent-guide.md. */

import { formatJson, type Files, type Problem } from "@bloodmark/core";
import { toast } from "@bloodmark/react/ui";
import { dataUri, get, makePdf, open, settled } from "./store";

type Json = string | object;
type Change = { name?: string; template?: Json; data?: Json; files?: Files };
type Report = { ok: boolean; pages: number; problems: Problem[] };

const asText = (json: Json) => (typeof json === "string" ? json : formatJson(json));
/** The object, or the text itself while it is not valid JSON. */
const asJson = (text: string): Json => {
  try {
    return JSON.parse(text) as object;
  } catch {
    return text;
  }
};

let written = "";

async function report(): Promise<Report> {
  const { broken, stale, picture, problems } = await settled();
  if (broken) throw new Error(broken);
  return { ok: !stale, pages: picture?.pages.length ?? 0, problems };
}

export const bloodmark = {
  /** Replaces what is given and keeps the rest. Returns the same report as `bloodmark check`. */
  async set({ name, template, data, files }: Change): Promise<Report> {
    const before = get();
    open({
      name: name ?? before.name,
      template: template === undefined ? before.template : asText(template),
      data: data === undefined ? before.data : asText(data),
      files: files ?? before.files,
    });
    if (before.template + before.data !== written) {
      toast("An agent changed this file", { action: { label: "Go back", run: () => open(before) } });
    }
    written = get().template + get().data;
    return report();
  },
  async get() {
    const now = await report();
    const { name, template, data, files, document } = get();
    return { name, template: asJson(template), data: asJson(data), files: Object.keys(files), document: asJson(document), ...now };
  },
  /** The PDF as a `data:` URI. */
  async pdf(options?: { embedSource?: boolean }): Promise<string> {
    return dataUri(new Blob([(await makePdf(options)) as BlobPart], { type: "application/pdf" }));
  },
  async download(options?: { embedSource?: boolean }): Promise<string> {
    const link = Object.assign(document.createElement("a"), { href: await bloodmark.pdf(options), download: `${get().name || "document"}.pdf` });
    link.click();
    return link.download;
  },
};

declare global {
  interface Window {
    bloodmark: typeof bloodmark;
  }
}
window.bloodmark = bloodmark;

/* WebMCP: the same actions as tools, in browsers that have it. https://developer.chrome.com/docs/ai/webmcp */

type Tool = { name: string; description: string; inputSchema: object; execute: (input: never) => Promise<string> };
const guide = new URL("llms.txt", document.baseURI).href;
const tools: Tool[] = [
  {
    name: "read_document",
    description: "Returns the template, the data, the filled document, the problems and the number of pages that are open in this page.",
    inputSchema: { type: "object", properties: {} },
    execute: async () => JSON.stringify(await bloodmark.get()),
  },
  {
    name: "write_document",
    description: `Replaces the template, the data or both, draws the pages and returns the problems. Read ${guide} first, it explains the format.`,
    inputSchema: {
      type: "object",
      properties: { name: { type: "string", description: "Name of the PDF file, without .pdf" }, template: { type: "object" }, data: { type: "object" } },
    },
    execute: async (change: Change) => JSON.stringify(await bloodmark.set(change)),
  },
  {
    name: "save_pdf",
    description: "Saves the open document as a PDF in the person's downloads and returns the file name.",
    inputSchema: { type: "object", properties: {} },
    execute: () => bloodmark.download(),
  },
];
const context = (document as { modelContext?: { registerTool(tool: Tool): void } }).modelContext;
for (const tool of context ? tools : []) context!.registerTool(tool);
