/** What lies on the desk: the PDFs that people opened, and the pages of the new one in their order. */

import { paintPage, readPicture, type PdfFinish, type Picture } from "@bloodmark/core";
import { run } from "./engine";
import { numberElement, watermarkElement, type Numbers, type Watermark } from "./stamp";

/** Something that people put on a page, in points from its top left corner. A drawn one has `strokes`, from 0 to 1 in both directions. A `cover` hides what is under it for good. */
export type Mark = { x: number; y: number; w: number; h: number; strokes?: [number, number][][]; src?: string; text?: string; cover?: boolean };
/** What goes on every page of the new PDF. */
export type Stamps = { numbers?: Numbers; watermark?: Watermark };
export type Pdf = {
  id: number; name: string; bytes: Uint8Array; pages: { w: number; h: number }[];
  /** Comes after the pages, because the engine reads every letter for it. */
  picture?: Picture; notes: { message: string; pages: number[] }[]; read: boolean;
};
export type Sheet = { key: number; file: number; page: number; turn: number; marks: Mark[] };

const n = (value: number) => Math.round(value * 100) / 100;
export function pathOf({ x, y, w, h, strokes = [] }: Mark): string {
  const at = ([a, b]: [number, number]) => `${n(x + a * w)} ${n(y + b * h)}`;
  return strokes.map((points) => {
    // The line goes through the middle between two points, so it has no corners.
    const middle = points.slice(1, -1).map((p, i) => `Q${at(p)} ${at([(p[0] + points[i + 2][0]) / 2, (p[1] + points[i + 2][1]) / 2])}`);
    return `M${at(points[0])}${middle.join("")}L${at(points.at(-1)!)}`;
  }).join("");
}
export const PEN = "#1d3fb0";
export const penOf = (mark: Mark) => Math.max(0.8, mark.w / 90);
/** The size of the letters of a text mark. */
export const lettersOf = (mark: Mark) => mark.h / 1.2;

const elementOf = (mark: Mark) => mark.cover ? { type: "rect", x: mark.x, y: mark.y, w: mark.w, h: mark.h, fill: "#000000" }
  : mark.text !== undefined ? { type: "text", x: mark.x, y: mark.y, max_width: mark.w + 20, wrap: false, font_size: n(lettersOf(mark)), line_height: 1.2, text: mark.text }
  : mark.src ? { type: "image", x: mark.x, y: mark.y, w: mark.w, h: mark.h, src: mark.src, fit: "contain" }
  : { type: "path", d: pathOf(mark), fill: "none", stroke: PEN, stroke_width: n(penOf(mark)), line_cap: "round", line_join: "round" };

/** A page with covers as one picture. Whatever was under them is not in it any more, and cannot be copied or searched. */
function flat(picture: Picture, page: number, sheet: Sheet, { w, h }: { w: number; h: number }): object {
  const canvas = document.createElement("canvas");
  // 200 dots per inch are sharp in print. Very large pages get fewer, because a phone has little memory.
  paintPage(canvas, picture, page, Math.min(200 / 72, Math.sqrt(16e6 / (w * h))), 1);
  const paper = canvas.getContext("2d")!, scale = canvas.width / w;
  paper.resetTransform();
  paper.globalAlpha = 1;
  paper.fillStyle = "#000";
  for (const mark of sheet.marks) if (mark.cover) paper.fillRect(Math.floor(mark.x * scale), Math.floor(mark.y * scale), Math.ceil(mark.w * scale) + 1, Math.ceil(mark.h * scale) + 1);
  return { type: "image", x: 0, y: 0, w, h, src: canvas.toDataURL("image/jpeg", 0.9), fit: "fill" };
}

const sheetsPdf = (pages: { size: number[]; elements: object[] }[]) => run("pdf", { version: 1, kind: "document", pages });
const pagesPdf = async (...args: [Uint8Array[], Parameters<typeof run<"pages">>[2], PdfFinish?]) => {
  const pdf = await run("pages", ...args);
  if (!pdf) throw new Error("These pages cannot be put together.");
  return pdf;
};

/** The PDF of these sheets. The old pages are copied as they are, and marks are printed on top. `all` says which number each page has. */
export async function makePdf(files: Pdf[], sheets: Sheet[], { numbers, watermark }: Stamps = {}, finish: PdfFinish = {}, all = sheets): Promise<Uint8Array> {
  const used = files.filter((file) => sheets.some((sheet) => sheet.file === file.id)), fileOf = (sheet: Sheet) => used.find((file) => file.id === sheet.file)!;
  let bytes = used.map((file) => file.bytes);
  let picks = sheets.map((sheet) => ({ file: used.indexOf(fileOf(sheet)), page: sheet.page }));
  const marked = sheets.filter((sheet) => sheet.marks.length);
  if (marked.length) {
    // The marks belong to the page as it was, so they go on before it turns.
    const marks = await sheetsPdf(marked.map((sheet) => {
      const { w, h } = fileOf(sheet).pages[sheet.page];
      return { size: [w, h], elements: sheet.marks.filter((mark) => !mark.cover).map(elementOf) };
    }));
    bytes = [await pagesPdf([...bytes, marks], sheets.map((sheet, i) => sheet.marks.length ? { ...picks[i], over: [{ file: used.length, page: marked.indexOf(sheet) }] } : picks[i]))];
    picks = sheets.map((_, page) => ({ file: 0, page }));
    // The other marks are on the page already, so a cover hides them for good too.
    const covered = sheets.filter((sheet) => sheet.marks.some((mark) => mark.cover));
    if (covered.length) {
      const read = await run("read", await pagesPdf(bytes, covered.map((sheet) => picks[sheets.indexOf(sheet)])));
      if (read.ok === false) throw new Error(`Nothing can be blacked out here: ${read.message}`);
      const picture = readPicture(read.packed), flats = await sheetsPdf(covered.map((sheet, page) => {
        const size = fileOf(sheet).pages[sheet.page];
        return { size: [size.w, size.h], elements: [flat(picture, page, sheet, size)] };
      }));
      bytes = [await pagesPdf([...bytes, flats], sheets.map((sheet, i) => covered.includes(sheet) ? { file: 1, page: covered.indexOf(sheet) } : picks[i]))];
    }
  }
  if (numbers || watermark) {
    bytes = [...bytes, await sheetsPdf(sheets.map((sheet, i) => {
      const page = fileOf(sheet).pages[sheet.page], [w, h] = sheet.turn % 180 ? [page.h, page.w] : [page.w, page.h];
      return { size: [w, h], elements: [...(watermark ? [watermarkElement(watermark, w, h)] : []), ...(numbers ? [numberElement(numbers, all.indexOf(sheet), all.length, w, h)] : [])] };
    }))];
  }
  return pagesPdf(bytes, sheets.map((sheet, page) => ({ ...picks[page], turn: sheet.turn, ...((numbers || watermark) && { over: [{ file: bytes.length - 1, page }] }) })), finish);
}

export function save(name: string, bytes: Uint8Array | string, type: string) {
  const link = Object.assign(document.createElement("a"), { download: name, href: URL.createObjectURL(new Blob([bytes as BlobPart], { type })) });
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 60_000);
}
export const sizeOf = (bytes: number) => bytes < 1e6 ? `${Math.max(1, Math.round(bytes / 1000))} KB` : `${(bytes / 1e6).toFixed(1)} MB`;
export const fileName = (name: string) => name.trim().replace(/[\\/:*?"<>|\u0000-\u001f]+/g, "-").replace(/^\.+/, "") || "Pages";
