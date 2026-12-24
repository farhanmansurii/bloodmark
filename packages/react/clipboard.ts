/** Copy, cut and paste. Elements travel as a small document with their images and fonts, so they also arrive in another document. */

import type { ClipboardEvent } from "react";
import type { Doc, Element } from "@bloodmark/editor";
import { packFiles, pickFiles, takeFiles, type FontFile } from "./files.ts";
import { between, type Point, type Rect } from "./geometry.ts";
import { commonText, made } from "./gestures.ts";
import { IMAGES } from "./groups";
import { wordsOf } from "./names.ts";
import type { Session } from "./session.ts";
import { pastedIn, pasteTable, takeCells, type Pasted } from "./table/clip.ts";

const KIND = "application/x-bloodmark";

const inField = ({ target }: ClipboardEvent) => Boolean((target as HTMLElement).closest(".ed-type, input, textarea"));
/** Words that people marked in a panel copy themselves. */
const isMarked = ({ target }: ClipboardEvent) => !getSelection()!.isCollapsed && !(target as HTMLElement).closest(".ed-scroll, .ed-list");

type Copied = Pasted & { /** Elements. */ own?: string };
/** What was copied here last. A menu may not read the clipboard without asking, so it takes this while it is the newest. */
let last: Copied | null = null;
let isNewest = false;
let forget = new AbortController();

function remember(copied: Copied) {
  last = copied;
  isNewest = true;
  forget.abort();
  forget = new AbortController();
  const { signal } = forget;
  const stale = () => { isNewest = false; };
  addEventListener("blur", stale, { signal });
  // Not for the copy that runs now.
  setTimeout(() => { for (const type of ["copy", "cut"]) addEventListener(type, stale, { signal, capture: true }); });
}

function take(session: Session, clipboard: DataTransfer, cut: boolean) {
  const cells = takeCells(session, clipboard, cut);
  if (cells) return remember(cells);
  const elements = session.inOrder().map((id) => session.elements([id])[0]);
  const { doc, files } = session.now;
  const text = JSON.stringify(elements);
  const fonts = ((doc.font_files ?? []) as FontFile[]).filter(({ name }) => text.includes(JSON.stringify(name)));
  const own = JSON.stringify(packFiles({ version: 1, kind: "document", ...(fonts.length ? { font_files: fonts } : {}), pages: [{ elements }] } as Doc, files));
  const words = elements.map(wordsOf).filter(Boolean).join("\n");
  clipboard.setData(KIND, own);
  clipboard.setData("text/plain", words);
  remember({ own, words });
  if (cut) session.remove();
}

export function copy(session: Session, event: ClipboardEvent, cut = false) {
  if (session.pages.copy(event, cut)) return;
  if (!session.now.selection.length || inField(event) || isMarked(event)) return;
  event.preventDefault();
  if (!cut || !session.refuses()) take(session, event.clipboardData, cut);
}
/** Copies from a menu or for an agent. The browser then asks for the data as it does for the keys. */
export function copyNow(session: Session, cut = false, fill = (clipboard: DataTransfer) => take(session, clipboard, cut)) {
  let done = false;
  const give = (event: globalThis.ClipboardEvent) => {
    event.preventDefault();
    event.stopImmediatePropagation();
    fill(event.clipboardData!);
    done = true;
  };
  addEventListener("copy", give, true);
  document.execCommand("copy");
  removeEventListener("copy", give, true);
  if (!done) session.say({ icon: "keyboard", text: session.t("The browser only copies with the keys: Ctrl or ⌘, and C.") });
}

type At = Point & { page: number };
async function put(session: Session, { own, image, ...pasted }: Copied & { image?: File }, at?: At) {
  const words = clean(pasted.words ?? "");
  // A spreadsheet also puts a picture of the cells on the clipboard, so the table comes first.
  if (!own && pasteTable(session, pasted, at)) return;
  if (own) {
    const { doc, files } = takeFiles(JSON.parse(own) as Doc, session.now.files);
    await session.keepFiles(files);
    session.put(doc.pages[0].elements, (doc.font_files ?? []) as FontFile[], at);
  } else if (image) await addImage(session, image, at);
  else if (words) {
    const { x, y } = session.middle();
    const w = 240;
    const element = made("text", "", { x: Math.max(0, x - w / 2), y, w: words.length > 40 || words.includes("\n") ? w : 0, h: 0 }, { x, y }, { x, y }, commonText(session));
    session.put([{ ...element, text: words }], [], at);
  }
}
const clean = (words: string) => words.replace(/\r\n?/g, "\n").trim();

export async function paste(session: Session, event: ClipboardEvent) {
  if (inField(event) || session.pages.paste(event)) return;
  const { clipboardData: data } = event;
  const own = data.getData(KIND);
  const pasted = pastedIn(data);
  const image = [...data.files].find((file) => file.type.startsWith("image/"));
  if (!own && !image && !clean(pasted.words)) return;
  event.preventDefault();
  await put(session, { ...pasted, own, image });
}
/** Pastes from a menu, at the place that people pointed at. */
export async function pasteNow(session: Session, at?: At) {
  if (last && isNewest) return put(session, last, at);
  try {
    const [item] = await navigator.clipboard.read();
    const kind = item?.types.find((type) => type.startsWith("image/"));
    const read = async (type: string) => (item?.types.includes(type) ? await (await item.getType(type)).text() : "");
    const [words, html] = [await read("text/plain"), await read("text/html")];
    const image = kind && new File([await item.getType(kind)], "image", { type: kind });
    if (image || clean(words) || last) await put(session, !image && last && clean(last.words ?? "") === clean(words) ? last : { image, words, html }, at);
    else session.say({ icon: "copy", text: session.t("There is nothing to paste yet. Copy something first.") });
  } catch {
    session.say({ icon: "keyboard", text: session.t("The browser only pastes with the keys: Ctrl or ⌘, and V.") });
  }
}

/** A text that a new image hangs under, at its left edge. */
export type Under = { page: number; box: Rect };
/** Asks for an image and puts it on the page. */
export async function pickImage(session: Session, under?: Under) {
  const [file] = await pickFiles(IMAGES);
  if (file) await addImage(session, file, session.middle(), under);
}

/** Puts an image on a page, in the middle of the view or around a point. */
export async function addImage(session: Session, file: File, at = session.middle(), under?: Under) {
  const page = under?.page ?? at.page;
  const image = await session.takeImage(file);
  if (!image) return;
  const size = session.sizeOf(session.now.doc.pages[page]);
  const w = between(image.w * 0.75, 24, size.w * 0.5);
  const h = (w * image.h) / image.w;
  const fix = (value: number) => Math.round(value * 100) / 100;
  const [x, y] = under ? [under.box.x, under.box.y + under.box.h + 12] : [at.x - w / 2, at.y - h / 2];
  const element: Element = { type: "image", src: image.src, x: fix(between(x, 0, size.w - w)), y: fix(between(y, 0, Math.max(0, size.h - h))), w: fix(w), h: fix(h), fit: "cover" };
  session.add(element, page);
}
