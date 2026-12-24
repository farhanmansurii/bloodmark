/** Photos and fonts. They live next to the document under short names, so that a change copies only text. */

import type { Files } from "@bloodmark/core";
import { sheetsOf, type Doc, type Element, type Json } from "@bloodmark/editor";

/** How raw base64 starts, for documents that hold a photo without a type. */
const STARTS: Record<string, string> = { "/9j/": "image/jpeg", iVBO: "image/png", UklG: "image/webp", PHN2: "image/svg+xml", PD94: "image/svg+xml" };
const ENDINGS: Record<string, string> = { jpeg: "jpg", "svg+xml": "svg" };
/** An A4 page at 300 dots per inch. More pixels only make the file slow. */
const MOST = 2480;

const asUri = (data: string, other: string) => (data.startsWith("data:") ? data : `data:${STARTS[data.slice(0, 4)] ?? other};base64,${data}`);
export const isDrawing = (uri: string) => uri.startsWith("data:image/svg");

/** A name that is still free, close to the one that people know. */
export function freeName(wish: string, files: Files): string {
  const [, stem, ending = ""] = /^(.*?)(\.\w+)?$/.exec(wish.replace(/[\\/]/g, "-"))!;
  for (let n = 1; ; n += 1) {
    const name = `${stem || "image"}${n > 1 ? `-${n}` : ""}${ending}`;
    if (!(name in files)) return name;
  }
}

function everyElement(list: Element[], visit: (el: Element) => void) {
  for (const el of list) {
    visit(el);
    if (Array.isArray(el.elements)) everyElement(el.elements as Element[], visit);
  }
}

/** Takes the photos and fonts out of a document. */
export function takeFiles(given: Doc, extra: Files = {}): { doc: Doc; files: Files } {
  const files: Files = { ...extra };
  const { assets, ...rest } = given;
  const doc = JSON.parse(JSON.stringify(rest)) as Doc;
  for (const [name, asset] of Object.entries((assets ?? {}) as Record<string, { data?: string; src?: string }>)) {
    const data = asset?.data ?? (asset?.src?.startsWith("data:") ? asset.src : undefined);
    if (data) files[name] = asUri(data, "font/ttf");
  }
  const put = (data: string, type: string, wish?: string) => {
    const uri = asUri(data, type);
    const known = Object.keys(files).find((name) => files[name] === uri);
    if (known) return known;
    const ending = /^data:\w+\/([\w.+-]+)/.exec(uri)?.[1] ?? "png";
    const name = freeName(wish && !wish.startsWith("data:") ? wish : `image.${ENDINGS[ending] ?? ending}`, files);
    files[name] = uri;
    return name;
  };
  for (const page of sheetsOf(doc)) {
    everyElement(page.elements, (el) => {
      if (el.type !== "image") return;
      const { data, asset, src } = el as { data?: string; asset?: string; src?: string };
      if (data) el.src = put(data, "image/png", src);
      else if (src?.startsWith("data:")) el.src = put(src, "image/png");
      else if (asset && !src) el.src = asset;
      delete el.data;
      delete el.asset;
    });
  }
  for (const font of (doc.font_files ?? []) as FontFile[]) {
    const data = font.data ?? (font.src?.startsWith("data:") ? font.src : undefined);
    if (data) font.src = put(data, "font/ttf", font.src ?? `${font.name}.ttf`);
    delete font.data;
  }
  return { doc, files };
}

export type FontFile = { name: string; src?: string; data?: string };

/** The files that a document prints. */
export function usedFiles(doc: Doc, files: Files): Files {
  const names = new Set(((doc.font_files ?? []) as { src?: string }[]).map((font) => font.src));
  for (const page of sheetsOf(doc)) everyElement(page.elements, (el) => { if (el.type === "image") names.add(el.src as string); });
  return Object.fromEntries(Object.entries(files).filter(([name]) => names.has(name)));
}

/** Brings another state of the document next to the files that are open. A name that stands for another photo by now gets a new one. */
export function joinFiles(given: Doc, files: Files, have: Files): { doc: Doc; files: Files } {
  const all = { ...have };
  const renamed = new Map<string, string>();
  for (const [name, data] of Object.entries(files)) {
    if (all[name] === data) continue;
    const own = Object.keys(all).find((one) => all[one] === data) ?? freeName(name, all);
    all[own] = data;
    if (own !== name) renamed.set(name, own);
  }
  if (!renamed.size) return { doc: given, files: all };
  const doc = structuredClone(given);
  const rename = (one: Element | FontFile) => { one.src = renamed.get(one.src as string) ?? one.src; };
  for (const page of sheetsOf(doc)) everyElement(page.elements, (el) => { if (el.type === "image") rename(el); });
  for (const font of (doc.font_files ?? []) as FontFile[]) rename(font);
  return { doc, files: all };
}

/** Puts every file next to its name. `takeFiles` then finds a free name for it in another document. */
export function packFiles(given: Doc, files: Files): Doc {
  const doc = structuredClone(given);
  for (const page of sheetsOf(doc)) everyElement(page.elements, (el) => { if (el.type === "image" && files[el.src as string]) el.data = files[el.src as string]; });
  for (const font of (doc.font_files ?? []) as FontFile[]) font.data = files[font.src!];
  return doc;
}

/** The complete document, with its files inside. This is what a host gets and what a JSON file holds. */
export function putFiles(doc: Doc, files: Files): Doc {
  const used = Object.entries(usedFiles(doc, files));
  return used.length ? { ...doc, assets: Object.fromEntries(used.map(([name, data]) => [name, { data }])) as Json } : doc;
}

export function dataUri(blob: Blob): Promise<string> {
  return new Promise((done, fail) => {
    const reader = new FileReader();
    reader.onload = () => done(reader.result as string);
    reader.onerror = () => fail(reader.error);
    reader.readAsDataURL(blob);
  });
}

/** How a phone was held, from the EXIF data of a JPEG. 1 is upright. */
async function turn(file: Blob): Promise<number> {
  const view = new DataView(await file.slice(0, 128 * 1024).arrayBuffer());
  try {
    if (view.getUint16(0) !== 0xffd8) return 1;
    for (let at = 2; view.getUint8(at) === 0xff; at += 2 + view.getUint16(at + 2)) {
      if (view.getUint8(at + 1) !== 0xe1 || view.getUint32(at + 4) !== 0x45786966) continue;
      const start = at + 10;
      const little = view.getUint16(start) === 0x4949;
      const list = start + view.getUint32(start + 4, little);
      for (let i = 0; i < view.getUint16(list, little); i += 1) {
        const entry = list + 2 + i * 12;
        if (view.getUint16(entry, little) === 0x0112) return view.getUint16(entry + 8, little);
      }
    }
  } catch {
    // The list of tags ends early. Then nothing says that the photo is turned.
  }
  return 1;
}

/** Saves a picture again in a form that prints as people see it. */
async function saveAgain(file: Blob): Promise<string> {
  const photo = await createImageBitmap(file);
  const scale = Math.min(1, MOST / Math.max(photo.width, photo.height));
  const canvas = new OffscreenCanvas(Math.round(photo.width * scale), Math.round(photo.height * scale));
  const ctx = canvas.getContext("2d")!;
  ctx.imageSmoothingQuality = "high";
  ctx.drawImage(photo, 0, 0, canvas.width, canvas.height);
  return dataUri(await canvas.convertToBlob(file.type === "image/jpeg" ? { type: "image/jpeg", quality: 0.9 } : { type: "image/png" }));
}

/** Reads a picture that someone picked, dropped or pasted. `prints` says if the PDF can hold it as it is. */
export async function readImage(file: Blob, prints: (uri: string) => boolean): Promise<string> {
  if (file.type === "image/svg+xml") return dataUri(file);
  const size = await createImageBitmap(file);
  if (Math.max(size.width, size.height) > MOST || (await turn(file)) !== 1) return saveAgain(file);
  const uri = await dataUri(file);
  return prints(uri) ? uri : saveAgain(file);
}

export type Photo = { w: number; h: number; canvas: HTMLCanvasElement };

/** Decodes a photo for the screen. The PDF ignores how the phone was held, so the screen ignores it too. */
export async function decode(uri: string): Promise<Photo> {
  const photo = await createImageBitmap(await (await fetch(uri)).blob(), { imageOrientation: "none" });
  const scale = Math.min(1, MOST / Math.max(photo.width, photo.height));
  const canvas = Object.assign(document.createElement("canvas"), { width: Math.round(photo.width * scale), height: Math.round(photo.height * scale) });
  const ctx = canvas.getContext("2d")!;
  ctx.imageSmoothingQuality = "high";
  ctx.drawImage(photo, 0, 0, canvas.width, canvas.height);
  return { w: photo.width, h: photo.height, canvas };
}

export function pickFiles(accept: string): Promise<File[]> {
  const input = Object.assign(document.createElement("input"), { type: "file", accept });
  return new Promise((done) => {
    input.onchange = () => done([...(input.files ?? [])]);
    input.oncancel = () => done([]);
    input.click();
  });
}
