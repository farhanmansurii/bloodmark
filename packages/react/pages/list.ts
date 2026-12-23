/** The pages as things: which ones are chosen, and what people do with them. The tab Pages and the view of all pages both show this. */

import type { ClipboardEvent } from "react";
import { flushSync } from "react-dom";
import { newId, type Doc, type Element, type Json, type Page } from "@bloodmark/editor";
import { isGroup, kidsOf } from "../draw.ts";
import { loadFaces } from "../faces.ts";
import { packFiles, takeFiles, type FontFile } from "../files.ts";
import { FULL } from "../desk.ts";
import { between } from "../geometry.ts";
import { wordsOf } from "../names.ts";
import type { Session } from "../session.ts";
import { Store, useStore } from "../store.ts";
import { toast } from "../ui";
import { moved, range } from "./order.ts";

/** Pages on the clipboard. Single elements have another kind. */
const KIND = "application/x-bloodmark-pages";

export type PagesNow = {
  /** The chosen pages, when there are several. One alone is always the page in front. */
  many: string[];
  /** The page that gets its name right now. */
  naming: string | null;
  /** All pages stand in rows, in place of the desk. */
  spread: boolean;
};

/** The same element without ids. The editor gives new ones to it. */
const bare = ({ id: _, ...el }: Element): Element => ({ ...el, ...(isGroup(el) ? { elements: kidsOf(el).map(bare) as Json } : {}) });
const twinOf = (page: Page): Page => ({ ...page, id: newId("page"), elements: page.elements.map(bare) });
/** An empty page of the same size, on the same paper. */
const emptyLike = ({ name: _, meta, plain, ...page }: Page): Page => ({ ...page, id: newId("page"), elements: [] });
const wordsIn = (list: Element[]): string[] => list.flatMap((el) => (isGroup(el) ? wordsIn(kidsOf(el)) : wordsOf(el) || []));

export class PageList {
  state = new Store<PagesNow>({ many: [], naming: null, spread: false });
  #session: Session;
  /** Where a row of chosen pages starts, and its end that Shift moves. */
  #from: string | null = null;
  #to: string | null = null;
  /** What was copied here last, for the menu. A page cannot read the clipboard by itself. */
  #copied: string | null = null;

  constructor(session: Session) {
    this.#session = session;
    session.desk.far = () => this.spread(true);
    // Work on an element or with a tool happens on the desk.
    session.store.watch(() => { if (this.state.now.spread && (session.now.selection.length || session.now.tool !== "select")) this.spread(false); });
  }

  get #pages() { return this.#session.now.doc.pages; }
  /** The pages to change, with the words that someone types right now. Null while the desk shows a version from before. */
  #saved(): Page[] | null {
    const session = this.#session;
    session.endTyping();
    if (session.versions.state.now.shown === null) return session.editor.doc.pages;
    session.versions.hint();
    return null;
  }
  get #front() { return this.#pages[this.#session.front].id!; }
  #at = (id: string | null) => this.#pages.findIndex((page) => page.id === id);

  /** The chosen pages, in the order of the document. */
  get chosen(): string[] {
    const { many } = this.state.now;
    const ids = this.#pages.map((page) => page.id!).filter((id) => many.includes(id));
    return ids.length > 1 ? ids : [this.#front];
  }
  /** The page that the arrow keys go on from. */
  get cursor(): number {
    return this.state.now.many.length && this.#at(this.#to) >= 0 ? this.#at(this.#to) : this.#session.front;
  }

  /* Choosing */

  /** One page alone is always the one in front. */
  only(page: number) {
    this.#session.desk.mean(page);
    this.#session.store.set({ sheet: page });
    this.state.set({ many: [] });
  }
  /** Goes to a page on the desk. */
  go(page: number) {
    if (!this.#pages[page]) return;
    if (this.#session.now.selection.length) this.#session.select([]);
    this.only(page);
    this.#session.desk.toPage(page);
  }
  #choose(ids: string[], from: string, to: string) {
    [this.#from, this.#to] = [from, to];
    this.state.set({ many: ids });
  }
  /** Chooses everything from where people started up to this page. */
  reach(page: number) {
    const to = this.#pages[between(page, 0, this.#pages.length - 1)].id!;
    const from = this.state.now.many.length && this.#at(this.#from) >= 0 ? this.#from! : this.#front;
    this.#choose(range(this.#pages, from, to), from, to);
  }
  toggle(page: number) {
    const { id } = this.#pages[page];
    const now = this.chosen;
    const next = now.includes(id!) ? now.filter((one) => one !== id) : [...now, id!];
    if (next.length > 1) this.#choose(next, id!, id!);
    else if (next.length) this.only(this.#at(next[0]));
  }
  all() {
    const ids = this.#pages.map((page) => page.id!);
    if (ids.length > 1) this.#choose(ids, ids[0], ids.at(-1)!);
  }

  /* Changing */

  /** One step of undo. Then these pages are the chosen ones, and the first of them stands in front. */
  #change(pages: Page[], chosen: string[], root: Partial<Doc> = {}): boolean {
    const session = this.#session;
    let done = false;
    // The desk has to know the new places before it goes to one of them.
    flushSync(() => { done = session.run([{ op: "replace", doc: { ...session.editor.doc, ...root, pages } }]); });
    if (!done) return false;
    this.go(this.#at(chosen[0]));
    if (chosen.length > 1) this.#choose(chosen, chosen[0], chosen.at(-1)!);
    return true;
  }
  /** The gap after the chosen pages. */
  get #after() { return this.#at(this.chosen.at(-1)!) + 1; }

  add(gap = this.#after) {
    const pages = this.#saved();
    if (!pages) return;
    const page = emptyLike(pages[Math.max(0, gap - 1)]);
    this.#change([...pages.slice(0, gap), page, ...pages.slice(gap)], [page.id!]);
  }
  duplicate(ids = this.chosen, gap = this.#at(ids.at(-1)!) + 1) {
    const pages = this.#saved();
    if (!pages) return;
    const twins = pages.filter((page) => ids.includes(page.id!)).map((page) => twinOf({ ...page, name: undefined }));
    this.#change([...pages.slice(0, gap), ...twins, ...pages.slice(gap)], twins.map((page) => page.id!));
  }
  /** Is there something to delete? The last page only loses what lies on it. */
  get canRemove() { return this.#pages.length > 1 || this.#pages[0].elements.length > 0; }
  remove(ids = this.chosen) {
    const session = this.#session;
    const { t } = session;
    const pages = this.canRemove ? this.#saved() : null;
    if (!pages) return;
    const first = pages.findIndex((page) => ids.includes(page.id!));
    const rest = pages.filter((page) => !ids.includes(page.id!));
    const left = rest.length ? rest : [emptyLike(pages[0])];
    if (!this.#change(left, [left[Math.min(first, left.length - 1)].id!])) return;
    toast(`${ids.length > 1 ? `${ids.length} ${t("pages")}` : `${t("Page")} ${first + 1}`} ${t("deleted")}`, { action: { label: t("Undo"), run: session.undoLater() } });
  }
  move(ids: string[], gap: number) {
    const pages = this.#saved();
    if (!pages) return;
    const next = moved(pages, ids, gap);
    if (next.some((page, i) => page !== pages[i])) this.#change(next, ids);
    else if (ids.length < 2) this.go(this.#at(ids[0]));
  }
  /** Where the chosen pages would go with one step. Null at the end. */
  step(way: 1 | -1): number | null {
    const at = this.chosen.map(this.#at);
    const gap = way < 0 ? at[0] - 1 : at.at(-1)! + 2;
    return gap < 0 || gap > this.#pages.length ? null : gap;
  }
  shift(way: 1 | -1) {
    const gap = this.step(way);
    if (gap !== null) this.move(this.chosen, gap);
  }
  rename(id: string, name: string) {
    const pages = this.#saved();
    if (!pages || (pages.find((page) => page.id === id)?.name ?? "") === name) return;
    const { doc } = this.#session.editor;
    this.#session.run([{ op: "replace", doc: { ...doc, pages: pages.map((page) => (page.id === id ? { ...page, name: name || undefined } : page)) } }]);
  }

  /** On a small screen the left panel lies over the pages. */
  #aside() { this.#session.root.querySelector<HTMLElement>(".ed-side:popover-open")?.hidePopover(); }
  /** Puts all pages in rows, or goes back to the desk. */
  spread(on = !this.state.now.spread) {
    const session = this.#session;
    if (on === this.state.now.spread || (on && this.#pages.length < 2)) return;
    if (on) {
      session.endTyping();
      session.pick("select");
      session.select([]);
      this.#aside();
    }
    flushSync(() => this.state.set({ spread: on, naming: null }));
  }
  /** Goes from the rows to one page on the desk. */
  enter(id = this.#pages[this.cursor].id!) {
    const { desk } = this.#session;
    this.only(this.#at(id));
    // Whoever came here by a zoom out wants to see more of the page than before.
    if (desk.view.now.scale < FULL / 2) desk.zoomTo("page");
    desk.toPage(this.#at(id), false);
    this.spread(false);
    this.#aside();
    desk.focus();
  }

  /* The clipboard */

  /** Returns true when the pages are what people copy. */
  copy(event: ClipboardEvent, cut = false): boolean {
    if (!(event.target as HTMLElement).closest(".ed-thumbs") || (event.target as HTMLElement).closest("input")) return false;
    event.preventDefault();
    this.take(event.clipboardData, cut);
    return true;
  }
  /** Pages travel as a small document with their images and fonts. */
  take(clipboard: DataTransfer, cut: boolean) {
    const { doc, files } = this.#session.now;
    const { chosen } = this;
    const pages = doc.pages.filter((page) => chosen.includes(page.id!));
    const text = JSON.stringify(pages);
    const fonts = ((doc.font_files ?? []) as FontFile[]).filter(({ name }) => text.includes(JSON.stringify(name)));
    this.#copied = JSON.stringify(packFiles({ version: 1, kind: "document", ...(fonts.length ? { font_files: fonts } : {}), pages } as Doc, files));
    clipboard.setData(KIND, this.#copied);
    clipboard.setData("text/plain", pages.map((page) => wordsIn(page.elements).join("\n")).join("\n\n"));
    if (cut) this.remove();
  }
  /** Returns true when there are pages on the clipboard. */
  paste(event: ClipboardEvent): boolean {
    const own = event.clipboardData.getData(KIND);
    if (!own) return false;
    event.preventDefault();
    void this.put(own);
    return true;
  }
  get canPut() { return this.#copied !== null; }
  /** Puts copied pages after the chosen ones. */
  async put(json = this.#copied, gap = this.#after) {
    if (!json) return;
    const session = this.#session;
    const { doc, files } = takeFiles(JSON.parse(json) as Doc, session.now.files);
    await session.keepFiles(files);
    const known = (session.editor.doc.font_files ?? []) as FontFile[];
    const fonts = ((doc.font_files ?? []) as FontFile[]).filter(({ name }) => !known.some((font) => font.name === name));
    if (fonts.length) loadFaces({ ...doc, font_files: fonts as Json }, files);
    const pages = this.#saved();
    const twins = doc.pages.map(twinOf);
    if (pages) this.#change([...pages.slice(0, gap), ...twins, ...pages.slice(gap)], twins.map((page) => page.id!), fonts.length ? { font_files: [...known, ...fonts] as Json } : {});
  }
}

export const usePages = <R,>(session: Session, pick: (now: PagesNow) => R): R => useStore(session.pages.state, pick);
