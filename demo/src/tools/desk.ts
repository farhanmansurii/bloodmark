/** What lies on the desk: the PDFs that people opened, and the pages of the new one in their order. */

import type { Picture } from "@bloodmark/core";
import { run } from "./engine";

/** Something that people put on a page, in points from its top left corner. A drawn one has `strokes`, from 0 to 1 in both directions. */
export type Mark = { x: number; y: number; w: number; h: number; strokes?: [number, number][][]; src?: string };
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

const elementOf = (mark: Mark) => mark.src
  ? { type: "image", x: mark.x, y: mark.y, w: mark.w, h: mark.h, src: mark.src, fit: "contain" }
  : { type: "path", d: pathOf(mark), fill: "none", stroke: PEN, stroke_width: n(penOf(mark)), line_cap: "round", line_join: "round" };

/** The PDF of these sheets. The old pages are copied as they are, and marks are printed on top. */
export async function makePdf(files: Pdf[], sheets: Sheet[]): Promise<Uint8Array> {
  const used = files.filter((file) => sheets.some((sheet) => sheet.file === file.id));
  const signed = sheets.filter((sheet) => sheet.marks.length), bytes = used.map((file) => file.bytes);
  const pageOf = (sheet: Sheet) => used.find((file) => file.id === sheet.file)!.pages[sheet.page];
  if (signed.length) bytes.push(await run("pdf", { version: 1, kind: "document", pages: signed.map((sheet) => ({ size: [pageOf(sheet).w, pageOf(sheet).h], elements: sheet.marks.map(elementOf) })) }));
  const pdf = await run("pages", bytes, sheets.map((sheet) => ({
    file: used.findIndex((file) => file.id === sheet.file), page: sheet.page, turn: sheet.turn,
    over: sheet.marks.length ? [{ file: used.length, page: signed.indexOf(sheet) }] : [],
  })));
  if (!pdf) throw new Error("These pages cannot be put together.");
  return pdf;
}

export function save(name: string, bytes: Uint8Array | string, type: string) {
  const link = Object.assign(document.createElement("a"), { download: name, href: URL.createObjectURL(new Blob([bytes as BlobPart], { type })) });
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 60_000);
}
export const fileName = (name: string) => name.trim().replace(/[\\/:*?"<>|\u0000-\u001f]+/g, "-").replace(/^\.+/, "") || "Pages";
