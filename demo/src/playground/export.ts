/** Everything that leaves this page as a file. */

import { toast } from "@bloodmark/react/ui";
import { packFiles } from "./lift";
import { errorsIn, goToProblem, inWords } from "./problems";
import { get, makePdf, settled } from "./store";
import { look, show } from "./view";

export const fileName = (name: string) => name.replace(/[\\/:*?"<>|\p{Cc}]+/gu, " ").trim() || "document";
const inBytes = (count: number) => (count < 1e6 ? `${Math.max(1, Math.round(count / 1000))} KB` : `${(count / 1e6).toFixed(1)} MB`);
const inPages = (count: number) => (count === 1 ? "1 page" : `${count} pages`);

export function save(name: string, content: BlobPart, type: string): string {
  const url = URL.createObjectURL(new Blob([content], { type }));
  Object.assign(document.createElement("a"), { href: url, download: name }).click();
  setTimeout(() => URL.revokeObjectURL(url), 5 * 60_000);
  return url;
}

let running = false;
export async function exportPdf() {
  if (running) return;
  if (get().broken && !get().ready) {
    toast("The PDF was not made", { note: "This page did not start. Reload it and try again.", tone: "problem" });
    return;
  }
  running = true;
  // Most files are ready before anyone could read a word such as "busy".
  const late = setTimeout(() => show({ exporting: "busy" }), 150);
  let end: "done" | null = null;
  try {
    const { stale, problems, name, picture } = await settled();
    const errors = errorsIn(problems);
    if (stale && errors.length) {
      goToProblem(errors[0]);
      show({ stop: "half" });
      toast(errors.length === 1 ? "Fix this error first" : `Fix ${errors.length} errors first`, { note: inWords(errors[0]), tone: "problem" });
      return;
    }
    const { embed } = look();
    const pdf = await makePdf({ embedSource: embed });
    const file = `${fileName(name)}.pdf`;
    const url = save(file, pdf as BlobPart, "application/pdf");
    toast(file, {
      note: `${inPages(picture!.pages.length)}, ${inBytes(pdf.length)}${embed ? ", with source data" : ""}`,
      action: { label: "Open", run: () => window.open(url) },
    });
    end = "done";
  } catch (error) {
    toast("The PDF was not made", { note: `${error instanceof Error ? error.message : error} Try again.`, tone: "problem" });
  } finally {
    clearTimeout(late);
    running = false;
    // The source goes along once. The next PDF is without it again.
    show(end ? { exporting: end, embed: false } : { exporting: null });
    if (end) setTimeout(() => show({ exporting: null }), 1600);
  }
}

export function downloadDocument() {
  const file = `${fileName(get().name)}.json`;
  save(file, get().document, "application/json");
  toast(`Downloaded ${file}`);
}

export function downloadWork() {
  const { name, template, data, files } = get();
  const file = fileName(name);
  const count = Object.keys(files).length;
  let whole = template;
  let note = `${file}.template.json and ${file}.data.json`;
  try {
    whole = packFiles(template, files);
    if (count) note += `. ${count === 1 ? "The image or font is" : "Images and fonts are"} in the template`;
  } catch {
    note = "Without images and fonts, because the template is not complete";
  }
  save(`${file}.template.json`, whole, "application/json");
  // A browser can lose the second of two files that start together.
  setTimeout(() => save(`${file}.data.json`, data, "application/json"), 300);
  toast("Downloaded template and data", { note });
}

/** Hands the document to the editor page. */
export function editByHand() {
  const { name, document, files } = get();
  const work = { name, document: JSON.parse(document) as object, files };
  try {
    sessionStorage.setItem("bloodmark:handoff", JSON.stringify(work));
  } catch {
    // Photos can be too large for this storage. They are also in the cache `bloodmark-files`.
    sessionStorage.setItem("bloodmark:handoff", JSON.stringify({ ...work, files: undefined }));
  }
  location.assign("editor.html");
}
