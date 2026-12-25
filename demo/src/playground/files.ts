/** Images and fonts that the pages use. */

import { toast } from "@bloodmark/react/ui";
import { addFiles, get, keepFiles, removeFile } from "./store";
import { show } from "./view";

export const IMAGES = "image/png,image/jpeg,image/webp,image/gif,image/svg+xml";
export const FONTS = ".ttf,.otf,.woff,.woff2";
export const isFont = (name: string) => /\.(?:ttf|otf|woff2?)$/i.test(name);
export const isUsable = (name: string) => isFont(name) || /\.(?:png|jpe?g|webp|gif|svg)$/i.test(name);

export const SHEETS = ".xlsx,.csv,.tsv";
export const isSheet = (name: string) => /\.(?:xlsx|xlsm|xls|csv|tsv)$/i.test(name);

export const isPage = (name: string) => /\.html?$/i.test(name);

export function chooseFiles(accept: string, multiple = false): Promise<File[]> {
  const input = Object.assign(document.createElement("input"), { type: "file", accept, multiple });
  return new Promise((done) => {
    input.onchange = () => done([...(input.files ?? [])]);
    input.oncancel = () => done([]);
    input.click();
  });
}

/** Opens the window that makes one PDF for each line of a spreadsheet. */
export const openSheet = (sheet: File) => show({ sheet, window: "sheet" });
export async function chooseSheet() {
  const [file] = await chooseFiles(SHEETS);
  if (file) openSheet(file);
}

/** Asks for one file and keeps it under a name that the template or the data already uses. */
export async function chooseFor(name: string) {
  const [file] = await chooseFiles(isFont(name) ? FONTS : IMAGES);
  if (file) await addFiles([new File([file], name, { type: file.type })]);
}

export async function addAndTell(files: File[]) {
  if (!files.length) return;
  await addFiles(files);
  toast(files.length === 1 ? `Added ${files[0].name}` : `Added ${files.length} files`, { note: `Use it in the template with "src": "${files[0].name}"` });
}

export function removeAndTell(name: string) {
  const uri = get().files[name];
  removeFile(name);
  toast(`${name} removed`, { action: { label: "Put it back", run: () => keepFiles({ [name]: uri }) } });
}
