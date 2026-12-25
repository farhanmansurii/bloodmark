/** The PDF of a text box. The engine is loaded for the first one, and all boxes of a page share it. */

import type { Engine, Files } from "@bloodmark/core";

export type FontFile = string | URL | Blob | ArrayBuffer | Uint8Array;
export type PdfOptions = {
  /** A template of your own. Without one the text goes on A4 pages. */
  template?: string | object;
  data?: Record<string, unknown>;
  /** The name that the text has in the data. A template prints it with `"markdown": "{{text}}"`. */
  name?: string;
  /** Fonts by name: the address or the bytes of a TrueType file. The page without a template uses the first one, and `"<name> Bold"` for bold words. */
  fonts?: Record<string, FontFile>;
  /** Pictures for the template, by the name in its `src`, as `data:` addresses. */
  files?: Files;
};

let engine: Promise<Engine> | undefined;
let source: string | URL | undefined;
/** Says where `engine.wasm` is, for a page that keeps it in another place. Call it before the first PDF. */
export function setEngine(url: string | URL) { source = url; engine = undefined; }

/** Vite moves the code of a package while people develop, but not the engine next to it. */
const places = () => (source ? [source] : [new URL("./engine.wasm", import.meta.url), ...(import.meta.url.includes("/.vite/") ? [import.meta.url.replace(/\/\.vite\/.*$/, "/bloodmark/dist/engine.wasm")] : [])]);

async function start(): Promise<Engine> {
  const { loadEngine } = await import("@bloodmark/core");
  let cause: unknown;
  for (const place of places()) {
    try {
      const response = await fetch(place);
      // A server for one page answers with that page when a file is missing.
      if (!response.ok || /text\/html/.test(response.headers.get("content-type") ?? "")) throw new Error(`There is no engine at ${place}.`);
      return await loadEngine(await response.arrayBuffer());
    } catch (error) { cause = error; }
  }
  throw new Error(`The PDF engine could not be loaded. Put the file engine.wasm of the package bloodmark on your site, and call setEngine("/engine.wasm").`, { cause });
}
/** After a failure, the next PDF tries again. */
const load = () => (engine ??= start().catch((error) => { engine = undefined; throw error; }));

async function dataUri(file: FontFile): Promise<string> {
  if (typeof file === "string" && file.startsWith("data:")) return file;
  let blob = file instanceof Blob ? file : null;
  if (typeof file === "string" || file instanceof URL) {
    const response = await fetch(file);
    if (!response.ok) throw new Error(`The font ${file} could not be loaded.`);
    blob = await response.blob();
  }
  blob = new Blob([blob ?? (file as BlobPart)], { type: "font/ttf" });
  return new Promise((done, fail) => {
    const reader = new FileReader();
    reader.onload = () => done(reader.result as string);
    reader.onerror = () => fail(reader.error);
    reader.readAsDataURL(blob);
  });
}

function pageFor(name: string, font?: string) {
  const text = { type: "text", markdown: `{{${name}}}`, font_size: 11, line_height: 1.4, ...(font && { font }) };
  return { version: 1, kind: "template", pages: [{ size: "A4", margins: 56, elements: [{ type: "stack", x: 56, y: 56, w: 483, elements: [text] }] }] };
}

export async function makePdf(markdown: string, { template, data, name = "text", fonts = {}, files = {} }: PdfOptions = {}): Promise<Uint8Array> {
  const named = Object.entries(fonts);
  const [live, ...uris] = await Promise.all([load(), ...named.map(([, file]) => dataUri(file))]);
  const page = (typeof template === "string" ? JSON.parse(template) : template) ?? pageFor(name, named[0]?.[0]);
  const srcs = named.map(([font], i) => [`${font}.ttf`, uris[i]] as const);
  const own = named.map(([font], i) => ({ name: font, src: srcs[i][0] }));
  const all = { ...files, ...Object.fromEntries(srcs) };
  const filled = live.fill(own.length ? { ...page, font_files: [...(page.font_files ?? []), ...own] } : page, { ...data, [name]: markdown }, all);
  // A PDF without some of its letters is a wrong one, so there is none.
  const wrong = filled.problems.find((one) => one.level === "error") ?? filled.problems.find((one) => one.code === "missing_character");
  if (wrong || !filled.ok) throw new Error([wrong?.message, wrong?.code === "missing_character" ? "Give toPdf a font that has these letters: toPdf({ fonts: { \"Noto Sans\": \"/NotoSans.ttf\" } })." : wrong?.hint].filter(Boolean).join(" "));
  return live.pdf(filled.document, { files: all });
}
