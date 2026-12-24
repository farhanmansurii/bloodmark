/** One open editor: what is on screen, and everything that people can do with it. */

import { createContext, use } from "react";
import { loadEngine, readPicture, type Engine, type Files, type Picture, type Problem, type TableParts } from "@bloodmark/core";
import { applyCommand, Editor, findElement, guardCommand, newId, pageSize, sheetsOf, type Command, type Doc, type Element, type Json, type Page, type Place } from "@bloodmark/editor";
import { t } from "@bloodmark/editor/i18n";
import { ACTIONS, type Action } from "./actions.ts";
import type { Block } from "./blocks.ts";
import { BLOCKS } from "./insert/blocks.ts";
import { lookOf, readable } from "./insert/look.ts";
import { apart, blockAround, comesApart, keptOf, redrawn, retyped, wordsInside } from "./insert/make.ts";
import { Desk, type View } from "./desk.ts";
import { isGroup, kidsOf, Painter, type Drawn, type Frame } from "./draw.ts";
import { loadFaces } from "./faces.ts";
import { freeName, isDrawing, putFiles, readImage, takeFiles, usedFiles, type FontFile } from "./files.ts";
import { align, around, between, corners, meets, spread, union, type Edge, type Line, type Point, type Rect } from "./geometry.ts";
import { fresh, moveBy } from "./moves.ts";
import { wordsOf } from "./names.ts";
import { PageList } from "./pages/list.ts";
import { whole } from "./pages/numbers.ts";
import { Versions } from "./pages/versions.ts";
import type { Plugin } from "./plugins.ts";
import type { Design } from "./start/begin.ts";
import { Store, useStore } from "./store.ts";
import { IN_CELLS } from "./table/actions.ts";
import { choose, leaveCells, returnTo, type Cells } from "./table/cells.ts";
import type { IconName } from "./ui";
import type { Look, Writer } from "./writer.ts";

export type Tool = "select" | "text" | "rect" | "ellipse" | "line" | "star" | "triangle" | "curve" | "image";
/** What the left panel shows. */
export type SideTab = "insert" | "elements" | "pages";
export type Guide = Line & { page: number };
export type Note = { text: string; icon: IconName; action?: { label: string; run: () => void } };

export type State = {
  /** What is on screen. During a drag it is ahead of the saved document. */
  doc: Doc;
  files: Files;
  name: string;
  selection: string[];
  /** The page where people work. What stands on every page has its handles there. */
  sheet: number;
  /** What is chosen inside the one selected element. */
  part: Cells | null;
  /** What the pointer is on, in the list or on a page. */
  hover: string[];
  tool: Tool;
  /** What a drag does right now, or the arrow keys (`push`). */
  acting: "move" | "copy" | "size" | "turn" | "space" | "draw" | "pick" | "order" | "push" | null;
  /** A pointer is down on the pages. */
  held: boolean;
  /** The text that people type in, right on the page. */
  typing: string | null;
  /** How its selected words look, or the place where people type. */
  look: Look | null;
  guides: Guide[];
  /** A value that goes with the pointer during a drag, such as an angle. */
  tag: (Point & { page: number; text: string; finger: boolean }) | null;
  marquee: (Rect & { page: number }) | null;
  /** The menu that is open on the pages: its corner in the window, the place that people pointed at, and what lies there. */
  menu: { x: number; y: number; spot: Point & { page: number }; under: string[] } | null;
  canUndo: boolean;
  canRedo: boolean;
  problems: Problem[];
  ready: boolean;
  /** Why the pages cannot be shown. */
  broken: string | null;
  /** Counts up when a photo is ready to be drawn. */
  photos: number;
  /** One line over the pages, such as "This text is locked". */
  note: Note | null;
  side: SideTab;
  /** What lies open over the pages. */
  window: "search" | "keys" | "start" | null;
};

/** What an app gives the editor. */
export type Host = {
  onChange?: (document: Doc) => void;
  onRename?: (name: string) => void;
  locale: string;
};

export const emptyDoc = (): Doc => ({ version: 1, kind: "document", pages: [{ size: "A4", elements: [] }] });

/** True for JSON that still has to be filled. A finished document says so itself. */
const isTemplate = (doc: Doc) => doc.kind !== "document" && (doc.kind === "template" || Boolean(doc.styles ?? doc.fonts) || /\{\{|"type":"(?:repeat|if)"|"rows":(?:"|\[\{)/.test(JSON.stringify(doc)));

const NONE: string[] = [];

const holds = (list: Element[], id: string): boolean => list.some((el) => el.id === id || holds(kidsOf(el), id));

export class Session {
  editor = new Editor(emptyDoc());
  desk = new Desk();
  host: Host = { locale: "en" };
  store: Store<State>;
  /** The whole editor on the page. */
  root: HTMLElement;
  #ready: (engine: Promise<Engine>) => void;
  #engine = new Promise<Engine>((ready) => { this.#ready = ready; });
  #live: Engine | null = null;
  #painter: Painter | null = null;
  #measured: Doc | null = null;
  #checking = 0;
  #noting = 0;
  /** The document that the app got last. When it comes back, nothing changed. */
  given: Doc | null = null;

  /* What it can do */

  plugins: Plugin[] = [];
  /** Finished pages to begin with. */
  designs: Design[] = [];
  /** Commands of an app come last, and take the place of our own with the same `id`. */
  get actions(): Action[] {
    const all = [...new Map([...ACTIONS, ...this.plugins.flatMap((plugin) => [...(plugin.actions ?? []), ...(plugin.menus ?? []).flatMap((menu) => menu.actions)])].map((action) => [action.id, action])).values()];
    return this.now.part ? all.map((action) => (IN_CELLS[action.id] ? { ...action, ...IN_CELLS[action.id] } : action)) : all;
  }
  get blocks(): Block[] { return [...new Map([...BLOCKS, ...this.plugins.flatMap((plugin) => plugin.blocks ?? [])].map((block) => [block.id, block])).values()]; }
  /** Runs a command by its name. Returns false when it cannot act now. */
  act(id: string, input?: Json): boolean {
    const action = this.actions.find((one) => one.id === id);
    if (!action || (action.when && !action.when(this))) return false;
    void action.run(this, input);
    return true;
  }
  #trying = false;
  /** Shows on the page what a `live` command would do. `act` does it, `cancel` takes it back. */
  try(action: Action, input?: Json) {
    // The next one starts from the saved document, not from what the last one showed.
    this.cancel();
    if (!action.live || (action.when && !action.when(this))) return;
    this.#trying = true;
    try { void action.run(this, input); } finally { this.#trying = false; }
  }

  /** The pages in a row: choosing, moving, copying. */
  pages: PageList;
  /** What this browser keeps of the document, to go back to. */
  versions: Versions;

  /** `keep` is the name under which this browser keeps the document. */
  constructor(name: string, keep?: string) {
    this.store = new Store<State>({
      doc: this.editor.doc, files: {}, name, selection: [], sheet: 0, part: null, hover: NONE, tool: "select", acting: null, held: false, typing: null, look: null, guides: [], tag: null, marquee: null, menu: null,
      canUndo: false, canRedo: false, problems: [], ready: false, broken: null, photos: 0, note: null, side: "insert", window: null,
    });
    this.pages = new PageList(this);
    this.versions = new Versions(this, keep ?? null);
  }

  get now() { return this.store.now; }
  /** The page in front. */
  get front() { return Math.min(this.desk.view.now.page, this.now.doc.pages.length - 1); }
  t = (words: string) => t(words, this.host.locale);

  start(url: string) {
    this.#ready(loadEngine(url));
    this.#engine.then((engine) => {
      this.#live = engine;
      this.#painter = new Painter(engine, () => this.store.set({ photos: this.now.photos + 1 }));
      void this.#painter.load(this.now.files);
      this.store.set({ ready: true });
      this.#check();
    }, () => this.store.set({ broken: this.t("The pages did not load. Check the connection and reload the page.") }));
  }

  /* Opening */

  /** Shows another document. Returns why not when it cannot. */
  async open(json: string | Doc, name?: string): Promise<string | null> {
    let doc: Doc;
    try {
      doc = typeof json === "string" ? JSON.parse(json) : json;
    } catch {
      return this.t("This file is not complete JSON. Check it in the playground, or pick another file.");
    }
    if (!doc || !Array.isArray(doc.pages) || !doc.pages.length) return this.t("This file has no pages. Pick a document that was saved as JSON.");
    let { doc: next, files } = takeFiles(doc);
    if (isTemplate(next)) {
      const filled = (await this.#engine).fill(next, "{}", files);
      if (!filled.ok) return this.t("This is a template that needs data. Fill it first, then open the finished document here.");
      ({ doc: next, files } = takeFiles(filled.document as Doc, files));
    }
    this.#show({ ...next, kind: "document" }, files, name);
    return null;
  }

  #show(doc: Doc, files: Files, name?: string) {
    this.versions.leave();
    const { mentionProvider, mentionTriggers, mentionHooks, selectionPolicy, constraints } = this.editor;
    this.editor = Object.assign(new Editor(doc), { mentionProvider, mentionTriggers, mentionHooks, selectionPolicy, constraints });
    this.#painter?.forget();
    this.#written.clear();
    this.#shelf.clear();
    loadFaces(doc, files);
    this.store.set({ files, part: null, hover: NONE, tool: "select", acting: null, typing: null, look: null, guides: [], marquee: null, problems: [], note: null });
    void this.#painter?.load(files);
    this.#sync();
    this.#check();
    if (name) this.#call(name);
    this.versions.opened();
  }
  #call(name: string) {
    this.store.set({ name });
    this.host.onRename?.(name);
  }
  rename(name: string) {
    this.#call(name);
    this.versions.renamed();
  }

  /** The complete document, with its images inside. */
  get document(): Doc { return putFiles(this.editor.doc, this.now.files); }

  /* The pages */

  sizeOf = (page: Page): { w: number; h: number } => this.#painter?.sheet(page) ?? pageSize(page);
  /** The drawing of a page and the place of its elements. Null until the engine runs. `hide` leaves one element out of the drawing. */
  page(index: number, doc = this.now.doc, hide: string | null = null): Drawn | null {
    return this.#painter && doc.pages[index] ? this.#painter.page(doc, index, this.now.files, hide) : null;
  }
  /** Draws elements that are on no page, to show or to measure them. Their frames are called "0", "1" and so on. */
  sketch(elements: Element[]): Drawn | null {
    const page = { id: "sketch", size: "A4", plain: true, elements: elements.map((el, i) => ({ ...el, id: `${i}` })) };
    return this.page(0, { ...this.now.doc, pages: [page] });
  }
  /** Which fonts of this document can write new words. */
  #written = new Map<string, boolean>();
  hasLetters = (font: string): boolean => {
    const own = this.editor.doc.font_files as { name: string }[] | undefined;
    const file = own?.find(({ name }) => name === font);
    if (!file || !this.#live) return true;
    let has = this.#written.get(font);
    if (has === undefined) {
      const text = "ABCDEFGHIJKLMNOPQRSTUVWXYZ abcdefghijklmnopqrstuvwxyz 0123456789 .,:%-";
      const doc = { version: 1, font_files: [file], pages: [{ elements: [{ type: "text", x: 9, y: 9, font, text }] }] };
      has = !this.#live.check(doc, "{}", usedFiles(doc as Doc, this.now.files)).problems.some(({ code }) => code === "missing_character");
      this.#written.set(font, has);
    }
    return has;
  };
  /** The look that new things get. */
  lookNow = () => readable(lookOf(this.editor.doc), this.hasLetters);
  /** The first page of another document, as a picture. */
  async cover({ pages, ...given }: Doc): Promise<Picture> {
    const { doc, files } = takeFiles({ ...given, pages: pages.slice(0, 1) });
    return readPicture((await this.#engine).render(doc, usedFiles(doc, files)));
  }
  /** The page of an element. One that stands on every page counts for the page where people work, or for the next one that shows it. */
  pageOf = (id: string, doc = this.now.doc): number => {
    const page = doc.pages.findIndex((one) => holds(one.elements, id));
    if (page >= 0 || !this.isEvery(id, doc)) return page;
    const { sheet } = this.now;
    const shows = (at: number) => doc.pages[at] && !doc.pages[at].plain;
    return shows(sheet) ? sheet : doc.pages.findIndex((_, at) => shows(at));
  };
  /** Does it stand on every page? */
  isEvery = (id: string, doc = this.now.doc) => holds(doc.every_page?.elements ?? [], id);
  frameOf = (id: string, doc = this.now.doc): Frame | undefined => this.page(this.pageOf(id, doc), doc)?.frames.get(id);
  framesOf = (ids: string[], doc = this.now.doc) => ids.flatMap((id) => this.frameOf(id, doc) ?? []);
  /** The same for one page. What stands on every page counts only for the page where people work. */
  framesOn = (index: number, ids: string[]): Frame[] => {
    const frames = this.page(index)?.frames;
    return ids.flatMap((id) => {
      const frame = frames?.get(id);
      return frame && (!frame.every || this.pageOf(id) === index) ? [frame] : [];
    });
  };
  /** Where the lines between the cells of a table stand, in its own points. */
  partsOf = (el: Element): TableParts | null => this.#painter?.parts(this.now.doc, el, this.now.files) ?? null;
  /** The frames in the saved document. A drag counts from there. */
  savedFrames = (ids = this.now.selection) => this.framesOf(ids, this.editor.doc);
  elements = (ids = this.now.selection, doc = this.now.doc): Element[] => ids.flatMap((id) => findElement(doc, id)?.el ?? []);
  /** What is printed at a point, also when it belongs to a group or a block. */
  leafAt(page: number, x: number, y: number, slack: number): string | null {
    const drawn = this.page(page);
    return drawn && this.#painter!.at(drawn, { x, y }, slack);
  }
  /** The element that people mean at a point: the group around it, or the element itself when they are already in that group. */
  at(page: number, x: number, y: number, slack: number, deep = false): string | null {
    const id = this.leafAt(page, x, y, slack);
    return id && this.#meant(this.page(page)!, id, deep);
  }
  /** Everything that people can mean at a point, the top one first. */
  under(page: number, x: number, y: number, slack: number): string[] {
    const drawn = this.page(page);
    return drawn ? [...new Set(this.#painter!.under(drawn, { x, y }, slack).map((id) => this.#meant(drawn, id)))] : [];
  }
  #meant({ frames }: Drawn, id: string, deep = false): string {
    const line = [id];
    for (let up = frames.get(id)!.group; up; up = frames.get(up)!.group) line.unshift(up);
    // The parts of a block belong together.
    const whole = line.findIndex((one) => keptOf(frames.get(one)!.el));
    if (whole >= 0) line.length = whole + 1;
    if (deep) return line.at(-1)!;
    const around = new Set(this.now.selection.map((one) => frames.get(one)?.group ?? null));
    const depth = line.findIndex((one) => around.has(one));
    return line[Math.min(depth + 1, line.length - 1)];
  }
  /** Is there anything on the pages? */
  get isEmpty() { return sheetsOf(this.now.doc).every((sheet) => !sheet.elements.length); }

  /* Changes */

  #apply(doc: Doc, commands: Command[]): Doc | null {
    for (const command of commands) {
      const allowed = guardCommand(doc, command, this.editor.constraints, this.editor.bounds);
      if (!allowed) return null;
      doc = applyCommand(doc, redrawn(this, allowed, doc));
    }
    return doc;
  }
  /** The app can keep elements in a box or off a part of the page. These limits need the printed boxes. */
  #measure() {
    const { doc } = this.editor;
    if (this.#measured === doc || !this.#painter) return;
    this.#measured = doc;
    const { frames } = this.page(Math.min(this.desk.view.now.page, doc.pages.length - 1), doc)!;
    this.editor.bounds = [...frames].map(([id, { ink }]) => ({ id, x: ink.x, y: ink.y, w: ink.w, h: ink.h }));
  }
  #preview(given: Command[]) {
    const commands = this.#withFonts(given);
    this.#measure();
    const doc = this.#apply(this.editor.doc, commands);
    if (doc) this.store.set({ doc });
  }
  /** Font files that are here, but in no document yet. The first text that uses one brings it in, so both are one step of undo. */
  #shelf = new Map<string, FontFile>();
  hasFont = (name: string) => this.#shelf.has(name) || ((this.editor.doc.font_files ?? []) as FontFile[]).some((font) => font.name === name);
  async shelve(fonts: { name: string; uri: string }[]) {
    if (!fonts.length) return;
    const engine = await this.#engine;
    const files = { ...this.now.files };
    const made = fonts.map(({ name, uri }): FontFile => {
      const src = Object.keys(files).find((one) => files[one] === uri) ?? freeName(`fonts/${name}.ttf`, files);
      files[src] = uri;
      return { name, src };
    });
    // A broken file says so here, and not in the document.
    engine.render({ version: 1, kind: "document", font_files: made, pages: [{ size: "A4", elements: made.map(({ name }) => ({ type: "text", x: 9, y: 9, font: name, text: "A" })) }] }, files);
    await this.keepFiles(files);
    loadFaces({ ...this.editor.doc, font_files: made as unknown as Json }, files);
    for (const font of made) this.#shelf.set(font.name, font);
  }
  #withFonts(commands: Command[]): Command[] {
    if (!this.#shelf.size || !commands.length) return commands;
    const { doc } = this.editor;
    const own = (doc.font_files ?? []) as FontFile[];
    const words = JSON.stringify(commands);
    const used = [...this.#shelf.keys()].filter((name) => words.includes(JSON.stringify(name)));
    const missing = [...this.#shelf.values()].filter(({ name }) => !own.some((font) => font.name === name) && used.some((one) => name === one || name === `${one} Bold`));
    return missing.length ? [{ op: "replace", doc: { ...doc, font_files: [...own, ...missing] as unknown as Json } }, ...commands] : commands;
  }
  /** Shows what commands would do. Nothing is saved before `run`. */
  preview(commands: Command[]) {
    this.endTyping();
    this.#preview(commands);
  }
  /** Shows what someone types inside an element. It stays on the page until `keep` runs. */
  draft(commands: Command[]) { this.#preview(commands); }
  /** Goes back to the saved document. While someone types, to the words before a pull. */
  cancel() {
    if (this.writer) this.writer.cancel();
    else this.#sync();
  }
  /** Runs commands as one step that undo takes back. */
  run(given: Command[]): boolean {
    if (this.#trying && given.length) {
      this.preview(given);
      return false;
    }
    this.endTyping();
    if (!given.length) {
      this.#sync();
      return false;
    }
    const commands = this.#withFonts(given);
    this.#measure();
    // A new size can become a new drawing, which is more than one command.
    const many = commands.length > 1 || commands[0].op === "resize";
    const doc = many ? this.#apply(this.editor.doc, commands) : null;
    const done = many ? Boolean(doc) && this.editor.dispatch({ op: "replace", doc: doc! }) : this.editor.dispatch(commands[0]);
    this.#sync();
    if (done) this.changed();
    return done;
  }
  /** For a value that people pull at: it shows at once, and counts as one step when they are `done`. */
  change(commands: Command[], done: boolean) {
    if (done) this.run(commands);
    else this.preview(commands);
  }
  patch(change: Record<string, Json>, done = true, ids = this.now.selection) {
    this.change(ids.map((id) => ({ op: "patch", id, patch: change })), done);
  }

  /* Typing on the page */

  /** Runs the field that people type in. */
  writer: Writer | null = null;
  /** Where the pointer opened the text. */
  typingAt: Point | null = null;
  /** What makes a new text, and then what was typed in it. */
  #first: Command[] = [];
  #typed: Command[] = [];

  type(id: string, at: Point | null = null, first: Command[] = []) {
    this.endTyping();
    if (!first.length && this.refuses([id])) return;
    this.typingAt = at;
    this.#first = first;
    this.#typed = [];
    this.#preview(first);
    this.store.set({ typing: id, selection: [id], tool: "select", hover: NONE, acting: null, guides: [] });
  }
  typed(patch: Record<string, Json>) {
    const id = this.now.typing!;
    const doc = (this.#first.length && this.#apply(this.editor.doc, this.#first)) || this.editor.doc;
    // Words that came back to where they were are no change.
    const before = findElement(this.editor.doc, id)?.el;
    const same = before && JSON.stringify({ ...before, ...patch }) === JSON.stringify(before);
    this.#typed = same ? [] : [retyped(this, doc, id, patch) ?? { op: "patch", id, patch }];
    this.#preview([...this.#first, ...this.#typed]);
    this.versions.changed();
  }
  /** Keeps what someone types inside an element, such as in a cell. A field sets it while it is open. */
  keep: (() => void) | null = null;
  /** While someone types a formula in a cell: a press on another cell, and a name from the bar, go into it. */
  formula: { press: (event: PointerEvent) => boolean; put: (words: string) => void } | null = null;
  /** Keeps what was typed as one step. A text without words goes away, but in a block it only stays empty. */
  endTyping() {
    const { keep } = this;
    this.keep = null;
    keep?.();
    const { typing, doc } = this.now;
    if (!typing) return;
    const isNew = this.#first.length > 0;
    const block = blockAround(doc, typing);
    const isEmpty = !block && !wordsOf(findElement(doc, typing)!.el).trim();
    this.writer = null;
    this.store.set({ typing: null, look: null });
    if (isEmpty) this.run(isNew ? [] : [{ op: "delete", ids: [typing] }]);
    else this.run([...this.#first, ...this.#typed]);
    if (block || (isNew && !isEmpty)) this.select([block?.id ?? typing]);
    // What was kept while they typed may be more than what stays.
    this.versions.changed();
  }

  #sync() {
    const { doc, selection, past, future } = this.editor;
    const { part } = this.now;
    const same = selection.length === this.now.selection.length && selection.every((id, i) => id === this.now.selection[i]);
    this.store.set({
      part: part && selection.length === 1 && selection[0] === part.id ? part : null,
      doc, selection: same ? this.now.selection : [...selection], canUndo: past.length > 0, canRedo: future.length > 0,
      acting: null, guides: [], tag: null, marquee: null,
    });
  }
  /** Tells the app, and looks for problems when the hands rest. */
  changed() {
    if (this.host.onChange) {
      this.given = this.document;
      this.host.onChange(this.given);
    }
    this.versions.changed();
    this.#check();
  }
  /** Parts that are a block again are selected as this block. */
  #whole() {
    const { doc, selection } = this.editor;
    this.editor.select([...new Set(selection.map((id) => blockAround(doc, id)?.id ?? id))]);
  }
  undo() {
    if (this.writer) return this.writer.undo();
    if (!this.now.canUndo) return;
    this.editor.undo();
    this.#whole();
    this.#sync();
    returnTo(this, this.editor.future.at(-1)!, true);
    this.changed();
  }
  redo() {
    if (this.writer) return this.writer.redo();
    if (!this.now.canRedo) return;
    this.editor.redo();
    this.#whole();
    this.#sync();
    returnTo(this, this.editor.past.at(-1)!, false);
    this.changed();
  }

  /** For the button in a message: takes this step back, as long as nothing else happened since. */
  undoLater() {
    const step = this.editor.past.at(-1);
    return () => { if (this.editor.past.at(-1) === step) this.undo(); };
  }

  /** Looks for problems when nothing changed for a moment. Photos stay out, because each one takes long to read. */
  #check() {
    clearTimeout(this.#checking);
    this.#checking = window.setTimeout(() => {
      if (!this.#live || this.now.acting) return;
      const { files } = this.now;
      const light = (list: Element[]): Element[] => list.map(({ meta, name, ...el }) => {
        if (isGroup(el)) return { ...el, elements: light(kidsOf(el)) };
        const uri = el.type === "image" ? files[el.src as string] : undefined;
        return uri && !isDrawing(uri) ? { type: "group", id: el.id, elements: [] } : el;
      });
      const { every_page, pages, ...root } = this.editor.doc;
      const doc: Doc = { ...root, pages: pages.map(({ name, meta, ...page }) => ({ ...page, elements: light(page.elements) })), ...(every_page && { every_page: { elements: light(every_page.elements) } }) };
      try {
        this.store.set({ problems: this.#live.check(doc, "{}", usedFiles(doc, files)).problems });
      } catch {
        this.store.set({ problems: [] });
      }
    }, 500);
  }
  /** The element that a problem is about. */
  about({ path }: Problem): string | null {
    let list = path.startsWith("every_page") ? this.editor.doc.every_page?.elements : undefined;
    let id: string | null = null;
    for (const [, key, index] of path.matchAll(/(\w+)\[(\d+)\]/g)) {
      if (key === "pages") list = this.editor.doc.pages[Number(index)]?.elements;
      else if (key === "elements" && list?.[Number(index)]) {
        id = list[Number(index)].id ?? null;
        list = kidsOf(list[Number(index)]);
      }
    }
    return id;
  }

  /* Selecting */

  select(ids: string[], add = false) {
    leaveCells(this);
    this.editor.endStep();
    this.editor.select(ids, add);
    this.store.set({ sheet: this.front });
    this.#sync();
  }
  selectAll() {
    this.editor.page = this.front;
    this.editor.selectAll();
    this.select(this.editor.selection);
  }
  hover(...ids: string[]) {
    const { hover } = this.now;
    if (ids.join() !== hover.join()) this.store.set({ hover: ids.length ? ids : NONE });
  }
  /** After Escape, Tab leaves the pages. */
  leaves = false;
  /** The element after the selected one, or before it. Null at the end, so that Tab can leave the pages. */
  beside(way: 1 | -1): string | null {
    const [chosen] = this.now.selection;
    const found = chosen ? findElement(this.now.doc, chosen) : null;
    if (!found && (way < 0 || this.leaves)) return null;
    const list = (found?.list ?? this.now.doc.pages[this.front].elements).filter((el) => el === found?.el || (el.selectable !== false && !el.hidden));
    return (list[found ? list.indexOf(found.el) + way : 0] ?? found?.parent)?.id ?? null;
  }
  next(way: 1 | -1) {
    const id = this.beside(way);
    if (!id) return;
    this.select([id]);
    this.show(id);
  }
  /** One step back: from a tool, from a group, from the selection. */
  out() {
    if (this.now.tool !== "select") this.pick("select");
    else if (!this.step("out")) this.select([]);
  }
  /** Goes to the first field of the block that is selected. Its form is in the right panel. */
  form: (() => void) | null = null;
  /** To the words of a text or of a block, to the form of a block, to the first cell of a table, or into a group. `leaf` is what lies under the pointer. */
  inside(leaf?: string | null, at: Point | null = null) {
    const [el] = this.elements();
    if (keptOf(el)) {
      const texts = wordsInside(el);
      const text = leaf ? texts.find((one) => one.id === leaf) : texts[0];
      if (text) this.type(text.id!, at);
      else this.form?.();
    } else if (el.type === "text") this.type(el.id!, at);
    else if (el.type === "table") choose(this, { row: 0, col: 0 });
    else this.step("in");
  }
  /** Goes into a group, or out of it. */
  step(way: "in" | "out"): boolean {
    const { selection } = this.now;
    const found = selection.length === 1 ? findElement(this.now.doc, selection[0]) : null;
    const next = way === "in" ? found && kidsOf(found.el).at(-1) : found?.parent;
    if (next) this.select([next.id!]);
    return Boolean(next);
  }
  /** Brings elements of one page into view. */
  show(...ids: string[]) {
    const frames = this.framesOf(ids);
    if (frames.length) this.desk.reveal(this.pageOf(ids[0]), union(frames.map((frame) => frame.ink)));
  }
  pick(tool: Tool) {
    this.store.set({ tool, hover: NONE });
    if (tool !== "select") this.select([]);
  }

  /** What stops a change: the element, a group around it, or something in it. */
  lockOf(id: string): Element | null {
    const inside = (el: Element): Element | null => (el.locked ? el : kidsOf(el).map(inside).find(Boolean) ?? null);
    const found = findElement(this.now.doc, id);
    if (!found) return null;
    let up = found.parent;
    while (up && !up.locked) up = findElement(this.now.doc, up.id!)!.parent;
    return up ?? inside(found.el);
  }
  isLocked = (ids = this.now.selection) => ids.some((id) => this.lockOf(id));
  unlock(ids: string[]) {
    this.run(ids.flatMap((id) => this.lockOf(id)?.id ?? []).map((id) => ({ op: "patch", id, patch: { locked: null } })));
    this.store.set({ note: null });
  }
  isHidden = (ids = this.now.selection) => this.framesOf(ids).some((frame) => frame.hidden);
  /** Says why nothing moves. Returns true when something is locked. */
  refuses(ids = this.now.selection): boolean {
    const locked = ids.map((id) => this.lockOf(id)).find(Boolean);
    if (!locked) return false;
    this.say({ icon: "lock", text: this.t(ids.includes(locked.id!) ? "This element is locked." : "It belongs to a group that is locked."), action: { label: this.t("Unlock"), run: () => this.unlock(ids) } });
    return true;
  }
  say(note: Note | null) {
    clearTimeout(this.#noting);
    this.store.set({ note });
    if (note) this.#noting = window.setTimeout(() => this.store.set({ note: null }), 6000);
  }

  /* What people do with elements */

  add(element: Element, page: number) {
    const made = { ...element, id: element.id ?? newId(element.type) };
    if (this.run([{ op: "add", page, element: made }])) this.select([made.id]);
    this.store.set({ tool: "select" });
    return made.id;
  }
  remove() {
    const { selection } = this.now;
    if (selection.length && !this.refuses()) this.run([{ op: "delete", ids: selection }]);
  }
  /** Runs one command and selects what it made. */
  #make(command: Command) {
    const before = new Set(this.#ids());
    if (this.run([command])) this.select(this.#ids().filter((id) => !before.has(id) && !this.#ids(kidsOf(findElement(this.editor.doc, id)!.el)).includes(id)));
  }
  #ids(list = sheetsOf(this.editor.doc).flatMap((sheet) => sheet.elements)): string[] {
    return list.flatMap((el) => [el.id!, ...this.#ids(kidsOf(el))]);
  }
  /** The selected elements in the order of the document. */
  inOrder = () => this.#ids().filter((id) => this.now.selection.includes(id));
  /** Copies that stand right in front of their originals. */
  twins(): Place[] {
    const seen = new Map<Element[], number>();
    return this.inOrder().map((id) => {
      const { list, index, el, parent, page } = findElement(this.editor.doc, id)!;
      const before = (seen.get(list) ?? 0) + 1;
      seen.set(list, before);
      return { page, parent: parent?.id ?? null, index: index + before, element: fresh(el) };
    });
  }
  /** Adds copies with the fonts that they need: around a point, or to the page in front. There a copy that would hide an element goes a bit lower. */
  put(elements: Element[], fonts: FontFile[] = [], at?: Point & { page: number }) {
    const { doc } = this.editor;
    const page = at?.page ?? Math.min(this.desk.view.now.page, doc.pages.length - 1);
    const known = (doc.font_files ?? []) as FontFile[];
    const missing = fonts.filter(({ name }) => !known.some((font) => font.name === name));
    const copies = elements.map(fresh);
    const ids = copies.map((el) => el.id!);
    const add: Command[] = [
      ...(missing.length ? [{ op: "replace" as const, doc: { ...doc, font_files: [...known, ...missing] as Json } }] : []),
      ...copies.map((element) => ({ op: "add" as const, page, element })),
    ];
    const { frames } = this.page(page, this.#apply(doc, add)!)!;
    const [first] = ids.map((id) => frames.get(id)!);
    const same = (by: number) => [...frames.values()].some(({ el, x, y }) => !ids.includes(el.id!) && el.type === first.el.type && meets({ x: x - 1, y: y - 1, w: 2, h: 2 }, { x: first.x + by, y: first.y + by, w: 0.01, h: 0.01 }));
    let [dx, dy] = [0, 0];
    if (at) {
      const box = boxAround(ids.map((id) => frames.get(id)!));
      const size = this.sizeOf(doc.pages[page]);
      dx = between(at.x - box.w / 2, 0, Math.max(0, size.w - box.w)) - box.x;
      dy = between(at.y - box.h / 2, 0, Math.max(0, size.h - box.h)) - box.y;
    } else while (same(dy)) dx = dy += 12;
    loadFaces({ ...doc, font_files: missing as Json }, this.now.files);
    if (this.run([...add, ...moveBy(ids.map((id) => frames.get(id)!), dx, dy)])) this.select(ids);
    this.show(ids[0]);
  }
  duplicate() {
    const { selection } = this.now;
    if (selection.length) this.#make({ op: "duplicate", ids: selection });
  }
  get canGroup() {
    const places = this.now.selection.map((id) => findElement(this.now.doc, id)?.list);
    return places.length > 1 && places.every((list) => list === places[0]);
  }
  group() {
    if (this.canGroup && !this.refuses()) this.#make({ op: "group", ids: this.now.selection });
  }
  ungroup() {
    const groups = this.elements().filter((el) => comesApart(this, el));
    if (!groups.length || this.refuses()) return;
    const kids = groups.flatMap((el) => (isGroup(el) ? kidsOf(el).map((kid) => kid.id!) : [el.id!]));
    this.run(groups.flatMap(apart));
    this.select(kids.filter((id) => findElement(this.editor.doc, id)));
  }
  order(dir: "front" | "back" | "forward" | "backward") {
    if (this.refuses()) return;
    // The last one that goes to the front ends on top, so the order between them stays.
    const ids = this.inOrder();
    if (dir === "back" || dir === "forward") ids.reverse();
    this.run(ids.map((id) => ({ op: "reorder", id, dir })));
  }
  /** Where the elements of the same list stand that lie over the selected ones and under them, the nearest one first. Only what touches them counts. */
  stack(): { above: number[]; below: number[] } {
    const ids = this.inOrder();
    const list = ids.length ? findElement(this.editor.doc, ids[0])!.list : [];
    const places = ids.map((id) => list.findIndex((el) => el.id === id));
    const drawn = this.page(this.pageOf(ids[0]), this.editor.doc);
    if (!drawn || places.includes(-1)) return { above: [], below: [] };
    const inks = ids.map((id) => drawn.frames.get(id)!.ink);
    const touching = list.flatMap((el, i) => {
      const { ink, hidden } = drawn.frames.get(el.id!)!;
      return !hidden && !places.includes(i) && inks.some((own) => meets(own, ink)) ? [i] : [];
    });
    return { above: touching.filter((i) => i > Math.max(...places)), below: touching.filter((i) => i < Math.min(...places)).reverse() };
  }
  /** Goes over the next element that lies in front, or under the next one behind. Passing one that lies somewhere else would show nothing. */
  pass(way: 1 | -1) {
    const { above, below } = this.stack();
    const next = way > 0 ? above[0] : below[0];
    if (next === undefined) this.order(way > 0 ? "forward" : "backward");
    else if (!this.refuses()) this.place(this.inOrder(), way > 0 ? next + 1 : next);
  }
  /** Puts elements of one list at another place in it. `index` counts in the list as it is now. */
  place(ids: string[], index: number, done = true) {
    let order = findElement(this.editor.doc, ids[0])!.list.map((el) => el.id!);
    const before = order.join();
    const next = order.slice(index).find((id) => !ids.includes(id));
    const commands = ids.map((id): Command => {
      order = order.filter((one) => one !== id);
      const at = next ? order.indexOf(next) : order.length;
      order.splice(at, 0, id);
      return { op: "place", id, index: at };
    });
    if (!done) this.store.set({ acting: "order" });
    this.change(order.join() === before ? [] : commands, done);
  }
  lock(on: boolean) {
    if (on) this.patch({ locked: true });
    else this.unlock(this.now.selection);
  }
  #pushed: Point | null = null;
  /** Moves with the arrow keys. All that happens while a key is down is one step. */
  push(dx: number, dy: number) {
    if (!this.now.selection.length || this.refuses()) return;
    this.#pushed = { x: (this.#pushed?.x ?? 0) + dx, y: (this.#pushed?.y ?? 0) + dy };
    this.store.set({ acting: "push" });
    this.preview(moveBy(this.savedFrames(), this.#pushed.x, this.#pushed.y));
  }
  /** Keeps what the arrow keys did. */
  settle() {
    const by = this.#pushed;
    this.#pushed = null;
    if (by) this.run(moveBy(this.savedFrames(), by.x, by.y));
  }
  /** Puts elements on one line. One element alone goes to that side of the page. */
  align(edge: Edge, done = true) {
    if (this.refuses()) return;
    const frames = this.savedFrames();
    const page = this.sizeOf(this.now.doc.pages[this.pageOf(this.now.selection[0])]);
    const boxes = frames.map(boxOnPage);
    const steps = align(boxes, edge, frames.length > 1 ? undefined : { x: 0, y: 0, ...page });
    this.change(frames.flatMap((frame, i) => moveBy([frame], steps[i].x, steps[i].y)), done);
  }
  spread(axis: "x" | "y", done = true) {
    if (this.refuses()) return;
    const frames = this.savedFrames();
    const steps = spread(frames.map(boxOnPage), axis);
    this.change(frames.flatMap((frame, i) => moveBy([frame], steps[i].x, steps[i].y)), done);
  }

  /* Files */

  /** The middle of what people see, on the page in front. */
  middle(): Point & { page: number } {
    const { page } = this.desk.view.now;
    const { w, h } = this.sizeOf(this.now.doc.pages[page]);
    const { x, y } = this.desk.middle(page);
    return { page, x: Math.min(w, Math.max(0, x)), y: Math.min(h, Math.max(0, y)) };
  }
  async keepFiles(files: Files) {
    this.store.set({ files });
    await this.#painter?.load(files);
  }
  /** Keeps an image, or says why not. */
  takeImage = (file: File) => this.#keepImage(file).catch(() => {
    this.say({ icon: "problem", text: this.t("This image cannot be read. Pick a PNG, JPEG, WebP or SVG file.") });
    return null;
  });
  /** Returns the short name that the document uses for an image. */
  async #keepImage(file: File): Promise<{ src: string; w: number; h: number }> {
    const engine = await this.#engine;
    const page = (uri: string) => ({ version: 1, kind: "document", pages: [{ size: "A4", elements: [{ type: "image", x: 0, y: 0, w: 10, h: 10, data: uri }] }] });
    const uri = await readImage(file, (data) => { try { engine.render(page(data)); return true; } catch { return false; } });
    const known = Object.keys(this.now.files).find((name) => this.now.files[name] === uri);
    const src = known ?? freeName(file.name, this.now.files);
    await this.keepFiles({ ...this.now.files, [src]: uri });
    const photo = this.#painter?.photos.get(src);
    if (photo) return { src, w: photo.w, h: photo.h };
    const drawing = new Image();
    drawing.src = uri;
    await drawing.decode();
    return { src, w: drawing.naturalWidth || 200, h: drawing.naturalHeight || 200 };
  }

  /** `pages` leaves the others out. With `source` the file also carries its document. */
  async pdf({ pages, source }: { pages?: number[]; source?: boolean } = {}): Promise<Uint8Array> {
    const { doc: all } = this.editor;
    const doc: Doc = pages ? { ...all, every_page: undefined, pages: pages.map((page) => whole(all, page)) } : all;
    return (await this.#engine).pdf(doc, { files: usedFiles(doc, this.now.files), embedSource: source });
  }
}

/** The upright box of an element on the page, by its own sides and not by its ink. */
export const boxOnPage = (frame: Frame): Rect => around(corners(frame, frame.m));
export const boxAround = (frames: Frame[]): Rect => union(frames.map(boxOnPage));

export const SessionContext = createContext<Session>(null!);
export const useSession = () => use(SessionContext);
export const useNow = <R,>(pick: (now: State) => R): R => useStore(useSession().store, pick);
export const useView = <R,>(pick: (now: View) => R): R => useStore(useSession().desk.view, pick);
/** The document without the drag that runs now. For lists that would only flicker during one. */
export function useSettled(): Doc {
  const session = useSession();
  return useNow((s) => (s.acting ? session.editor.doc : s.doc));
}
