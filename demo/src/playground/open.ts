/** Opens other work, and keeps the work from before, so there is always a way back. */

import { formatJson, htmlToTemplate, pictureSize, type HtmlNote } from "@bloodmark/core";
import { toast } from "@bloodmark/react/ui";
import { startOver } from "./desk";
import { EXAMPLES } from "./examples";
import { addAndTell, chooseFiles, FONTS, IMAGES, isPage } from "./files";
import { dataUri, get, loadExample, open, openExample, set } from "./store";
import { look, show, type Work } from "./view";

const EMPTY = formatJson({ version: 1, kind: "template", pages: [{ size: "A4", elements: [] }] });

/** False for an example that nobody changed. */
async function isOwn({ name, template, data }: Work): Promise<boolean> {
  const example = EXAMPLES.find((e) => e.name === name);
  if (!example) return template !== EMPTY || data !== "{}";
  try {
    const before = await loadExample(example.id);
    return template !== before.template || data !== before.data;
  } catch {
    return true;
  }
}

async function instead(next: () => void | Promise<void>) {
  const { name, template, data, files } = get();
  const before = { name, template, data, files };
  const own = isOwn(before);
  await next();
  startOver();
  if (!(await own)) return;
  show({ before: [...look().before, before] });
  toast(`Opened ${get().name}`, { action: { label: "Go back", run: () => void goBack(before) } });
}

export const goBack = (work: Work) => instead(() => {
  show({ before: look().before.filter((one) => one !== work) });
  return open(work);
});

export async function tryExample(id: string) {
  try {
    await instead(() => openExample(id));
  } catch {
    toast("The example did not load", { note: "Check your connection and try again.", tone: "problem" });
  }
}

export const startEmpty = () => instead(() => {
  open({ name: "Untitled", template: EMPTY, data: "{}" });
  set({ pane: "template" });
});

/** A template as JSON or as a web page, its data, and the images and fonts that they use, in one go or one by one. */
export const openFiles = async () => openThese(await chooseFiles([".json,.html,.htm", IMAGES, FONTS].join(), true));

export async function openThese(files: File[]) {
  const texts = files.filter((file) => /\.json$/i.test(file.name) || isPage(file.name));
  const others = files.filter((file) => !texts.includes(file));
  if (!texts.length) return addAndTell(others);

  let name: string | undefined;
  let template: string | undefined;
  let data: string | undefined;
  let notes: HtmlNote[] = [];
  const used = new Map<string, string>();
  for (const file of texts) {
    const text = await file.text();
    if (isPage(file.name)) {
      const page = await readPage(text, others);
      template = formatJson(page.template);
      notes = page.notes;
      page.used.forEach((from, src) => used.set(src, from));
      name = file.name.replace(/\.html?$/i, "");
    } else if (hasPages(text, file.name)) {
      template = text;
      name = file.name.replace(/(?:\.(?:template|document))?\.json$/i, "");
    } else data = text;
  }
  const added = Object.fromEntries(await Promise.all(others.map(async (file) => [file.name, await dataUri(file)])));
  // A page names its picture "img/logo.png", and the file that comes with it is only "logo.png".
  for (const [src, from] of used) added[src] = added[from];
  for (const from of used.values()) if (!used.has(from)) delete added[from];
  await instead(() => {
    const now = get();
    // New data belongs to the template that is open. A new template starts without data and files.
    if (template === undefined) return open({ ...now, data: data!, files: { ...now.files, ...added } });
    return open({ name: name!, template, data: data ?? "{}", files: added });
  });
  if (notes.length) show({ notes, window: "notes" });
}

async function readPage(html: string, files: File[]) {
  const sizes = new Map(await Promise.all(files.map(async (file) => [file.name, pictureSize(new Uint8Array(await file.arrayBuffer()))] as const)));
  const used = new Map<string, string>(), find = (src: string) => { const name = src.split("/").at(-1)!; if (sizes.has(name)) used.set(src, name); return name; };
  // In the playground the data is next to the page, so {{name}} is always a value.
  const { template, notes } = htmlToTemplate(html, { placeholders: true, sizeOf: (src) => sizes.get(find(src)) });
  for (const { src } of (template.font_files as { src: string }[]) ?? []) find(src);
  return { template, notes, used };
}

function hasPages(text: string, name: string): boolean {
  try {
    return Array.isArray(JSON.parse(text)?.pages);
  } catch {
    // Broken JSON opens too, so that its problems can be shown.
    return !/data/i.test(name);
  }
}
