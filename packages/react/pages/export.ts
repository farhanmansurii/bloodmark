/** Everything that leaves the editor as a file, as an image to paste, or on paper. */

import { paintPage, type Picture } from "@bloodmark/core";
import { FULL } from "../desk.ts";
import { pictureOf } from "../draw.ts";
import type { Rect } from "../geometry.ts";
import { nameOf } from "../names.ts";
import { fileName, inBytes, save } from "../save.ts";
import type { Session } from "../session.ts";
import { Store } from "../store.ts";
import { toast } from "../ui";
import { pagesText } from "./order.ts";
import { toSvg } from "./svg.ts";

export type Format = "pdf" | "png" | "jpeg" | "svg";
export const FORMATS: Record<Format, string> = { pdf: "PDF", png: "PNG", jpeg: "JPEG", svg: "SVG" };
export type Order = {
  format: Format;
  /** Only these pages. An image shows the first of them. Without it: all pages as a PDF, the page in front as an image. */
  pages?: number[];
  /** An image of what is selected, and nothing around it. */
  selected?: boolean;
  /** Pixels of an image: 1 is as large as on screen at 100%. */
  times?: number;
  /** The PDF also carries its document, so it can be opened here again. Whoever has the file can read that. */
  source?: boolean;
};

const KEY = "bloodmark:export";
/** What people chose last. What goes along and which pages is new each time, so nobody sends the wrong thing. */
export const choice = new Store<{ format: Format; times: number }>({ format: "pdf", times: 2 });
try {
  const { format, times } = JSON.parse(localStorage.getItem(KEY) ?? "{}");
  choice.set({ ...(format in FORMATS ? { format } : {}), ...([1, 2, 3].includes(times) ? { times } : {}) });
} catch { /* The browser keeps nothing. */ }
export function choose(next: Partial<typeof choice.now>) {
  choice.set(next);
  try { localStorage.setItem(KEY, JSON.stringify(choice.now)); } catch { /* Then it is only for now. */ }
}

const canvasOf = () => document.createElement("canvas");
/** The part of a drawing that has ink, in points. Strokes and shadows go beyond the box of an element, so only the pixels know. */
function inkIn(picture: Picture): Rect | null {
  const canvas = canvasOf();
  const fine = 2;
  paintPage(canvas, picture, 0, 1, fine, undefined, false);
  const { width, height } = canvas;
  const pixels = new Uint32Array(canvas.getContext("2d")!.getImageData(0, 0, width, height).data.buffer);
  let [left, top, right, bottom] = [width, height, -1, -1];
  for (let y = 0, at = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1, at += 1) {
      if (!pixels[at]) continue;
      if (x < left) left = x;
      if (x > right) right = x;
      if (y < top) top = y;
      bottom = y;
    }
  }
  return right < 0 ? null : { x: left / fine, y: top / fine, w: (right + 1 - left) / fine, h: (bottom + 1 - top) / fine };
}

const pageOf = (session: Session, { selected, pages }: Pick<Order, "selected" | "pages">) => (selected ? session.pageOf(session.now.selection[0]) : pages?.[0] ?? session.front);

export type Cut = { picture: Picture; part: Rect; name: string };
/** A page, or only what is selected. Null when that prints nothing. */
export function cutOf(session: Session, { selected, pages }: Pick<Order, "selected" | "pages">): Cut | null {
  const { doc } = session.editor;
  const { selection } = session.now;
  const index = pageOf(session, { selected, pages });
  const page = doc.pages[index];
  if (!selected) {
    const { picture, w, h } = session.page(index, doc)!;
    return { picture, part: { x: 0, y: 0, w, h }, name: doc.pages.length > 1 ? ` ${typeof page.name === "string" ? page.name : index + 1}` : "" };
  }
  const picture = pictureOf(session.page(index, doc)!, selection);
  const part = inkIn(picture);
  return part && { picture, part, name: selection.length > 1 ? "" : ` ${nameOf(session.elements(selection, doc)[0], session.t).slice(0, 40)}` };
}
export const pixelsOf = ({ part: { w, h } }: Cut, times: number) => `${Math.round(w * FULL * times)} × ${Math.round(h * FULL * times)}`;

/** Only a selection as PNG or SVG keeps its see-through places. */
const blobOf = (cut: Cut, { format, times = 1, selected }: Order) => new Promise<Blob>((done, fail) => {
  const paper = !selected || format === "jpeg";
  if (format === "svg") return done(new Blob([toSvg(cut.picture, 0, cut.part, paper)], { type: "image/svg+xml" }));
  const canvas = canvasOf();
  paintPage(canvas, cut.picture, 0, FULL, times, cut.part, paper);
  canvas.toBlob((blob) => (blob ? done(blob) : fail(new Error("This image is too large for the browser. Export a smaller one."))), `image/${format}`, 0.92);
});

/** What has an error would be missing from the file. Shows it, and returns false. An error on a page that stays here does not count. */
function isGood(session: Session, pages?: number[]): boolean {
  session.endTyping();
  const error = session.now.problems.find((problem) => {
    const id = problem.level === "error" && session.about(problem);
    return problem.level === "error" && !(pages && id && !pages.includes(session.pageOf(id)));
  });
  if (!error) return true;
  const id = session.about(error);
  if (id) {
    session.select([id]);
    session.show(id);
  }
  toast(session.t("Fix this problem first"), { note: `${error.message} ${error.hint ?? ""}`, tone: "problem" });
  return false;
}
const why = (cause: unknown) => (cause instanceof Error ? cause.message : String(cause));
const counted = (session: Session, pages: number) => (pages === 1 ? session.t("1 page") : `${pages} ${session.t("pages")}`);

/** Saves a file. Returns false when there is none. */
export async function exportAs(session: Session, order: Order): Promise<boolean> {
  const { t } = session;
  const { format, pages, source, times = 1 } = order;
  if (!isGood(session, format === "pdf" ? pages : [pageOf(session, order)])) return false;
  const all = session.editor.doc.pages.length;
  try {
    let [content, part, note] = [null as Blob | null, "", ""];
    if (format === "pdf") {
      const pdf = await session.pdf({ pages, source });
      content = new Blob([pdf as BlobPart], { type: "application/pdf" });
      if (pages && pages.length < all) part = ` ${pagesText(pages)}`;
      note = `${counted(session, pages?.length ?? all)}, ${inBytes(pdf.length)}${source ? `, ${t("with its document inside")}` : ""}`;
    } else {
      await session.keepFiles(session.now.files);
      const cut = cutOf(session, order);
      if (!cut) {
        toast(t("There is nothing to export"), { note: t("What is selected prints nothing."), tone: "problem" });
        return false;
      }
      content = await blobOf(cut, order);
      part = cut.name;
      note = `${format === "svg" ? "" : `${pixelsOf(cut, times)} ${t("pixels")}, `}${inBytes(content.size)}`;
    }
    const file = `${fileName(session.now.name + part)}.${format === "jpeg" ? "jpg" : format}`;
    const url = save(file, content);
    void session.versions.keep("export");
    toast(file, { note, action: { label: t("Open"), run: () => window.open(url) } });
    return true;
  } catch (cause) {
    toast(t("The file was not made"), { note: why(cause), tone: "problem" });
    return false;
  }
}

/** What is selected, or else the page in front, as an image to paste into a message. */
export async function copyImage(session: Session) {
  const { t } = session;
  const order: Order = { format: "png", times: 2, selected: session.now.selection.length > 0 };
  if (!isGood(session, [pageOf(session, order)])) return;
  const cut = cutOf(session, order);
  if (!cut) return void toast(t("What is selected prints nothing"), { tone: "problem" });
  try {
    // Safari only takes the promise of an image, and only at once.
    await navigator.clipboard.write([new ClipboardItem({ "image/png": blobOf(cut, order) })]);
    toast(t("Copied as an image"), { note: `${pixelsOf(cut, 2)} ${t("pixels")}` });
  } catch {
    toast(t("The image was not copied"), { note: t("This browser does not let the page copy it. Save it as a PNG file."), tone: "problem", action: { label: t("Save"), run: () => void exportAs(session, order) } });
  }
}

let sheet: HTMLIFrameElement | null = null;
/** Prints the PDF itself, so paper and file are the same. */
export async function printPdf(session: Session) {
  const { t } = session;
  if (!isGood(session)) return;
  try {
    const url = URL.createObjectURL(new Blob([(await session.pdf()) as BlobPart], { type: "application/pdf" }));
    sheet?.remove();
    const frame = sheet = Object.assign(document.createElement("iframe"), { src: url, title: t("Print"), inert: true });
    Object.assign(frame.style, { position: "fixed", width: "0", height: "0", border: "0", visibility: "hidden" });
    frame.onload = () => {
      try {
        frame.contentWindow!.focus();
        frame.contentWindow!.print();
      } catch {
        toast(t("This browser does not print from here"), { note: t("Open the PDF and print it there."), action: { label: t("Open"), run: () => window.open(url) } });
      }
    };
    document.body.append(frame);
  } catch (cause) {
    toast(t("The pages were not printed"), { note: why(cause), tone: "problem" });
  }
}
