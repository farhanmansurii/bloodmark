/** Keeps the document in this browser while people work, and versions of it to go back to. */

import { paintPage } from "@bloodmark/core";
import { newId, type Doc } from "@bloodmark/editor";
import { loadFaces } from "../faces.ts";
import { joinFiles } from "../files.ts";
import type { Session } from "../session.ts";
import { Store } from "../store.ts";
import { toast } from "../ui";
import { changes, inWords, thin } from "./history.ts";
import { addVersion, allWorks, changeVersion, clearUnsaved, forget, HERE, isFull, makeRoom, noteUnsaved, read, saveWork, setPicture, versionsOf, type Kept, type Version, type Why } from "./room.ts";

/** While people work, there is a new version at most this often, and only when their hands rest. */
const OFTEN = 5 * 60_000;
const REST = 4_000;
const DAY = 86_400_000;
/** The picture in the list, in CSS pixels. */
export const PICTURE = { w: 56, h: 72 };
/** The picture of a document on the shelf. */
export const COVER = { w: 148, h: 190 };
/** So many outlines still help to see what changed. */
const MARKS = 24;

export type History = {
  /** The newest first. */
  list: Version[];
  /** The panel is open. */
  open: boolean;
  /** The version that the pages show right now. */
  shown: number | null;
  /** The one that people clicked. It stays on the pages when the pointer leaves the list. */
  stays: number | null;
  /** The one that gets its name right now. */
  naming: number | null;
  /** This browser cannot keep anything more. */
  full: boolean;
};
type Pictures = Record<"version" | "work", Promise<Blob | undefined>>;

const same = (a: Doc, b: Doc) => JSON.stringify(a) === JSON.stringify(b);
const until = (session: Session, test: () => boolean) => new Promise<void>((done) => {
  if (test()) return done();
  const stop = session.store.watch(() => { if (test()) { stop(); done(); } });
});
const pause = (time: number) => new Promise((next) => { setTimeout(next, time); });

export class Versions {
  state = new Store<History>({ list: [], open: false, shown: null, stays: null, naming: null, full: false });
  /** Without a name from the app, this browser keeps nothing. */
  readonly on: boolean;
  /** The work that is open. Each document has its own versions. */
  id: string | null = null;
  /** The id for the document that opens next. */
  next: string | null;
  #session: Session;
  /** The document of the newest version. */
  #base: Doc | null = null;
  /** The document as it was opened, until someone changes it. */
  #still: Doc | null = null;
  #dirty = false;
  #saving = 0;
  #resting = 0;
  /** One job after the other, so that each version is compared with the one before it. */
  #jobs: Promise<unknown> = Promise.resolve();
  #release = () => {};
  #listening: AbortController | null = null;
  /** What the pages show in place of the document. */
  #past: Doc | null = null;
  #kept = new Map<number, Promise<Kept | null>>();
  #turn = 0;
  #place: { left: number; top: number } | null = null;

  constructor(session: Session, id: string | null) {
    this.#session = session;
    this.on = id !== null;
    this.next = id;
    session.store.watch(() => {
      const { doc, selection, tool } = session.now;
      // Whatever else changes the pages also ends the look at a version. Work on the page ends all of it.
      if (this.#past && doc !== this.#past) this.#forgetPast(null);
      if (this.state.now.open && (selection.length || tool !== "select")) this.open(false);
    });
  }
  start() {
    const on = { signal: (this.#listening = new AbortController()).signal };
    const leave = () => {
      if (!this.id || !this.#dirty) return;
      noteUnsaved({ id: this.id, name: this.#session.now.name, time: Date.now(), doc: this.#now.doc });
      void this.flush();
    };
    addEventListener("pagehide", leave, on);
    document.addEventListener("visibilitychange", () => { if (document.hidden) leave(); }, on);
    void this.#later(async () => { if (this.id) await this.#claim(this.id); });
  }
  /** The editor leaves the page of an app. */
  stop() {
    this.#listening?.abort();
    this.leave();
    void this.#later(async () => this.#release());
  }
  /** The document with the words that someone types right now. A version on the pages does not count. */
  get #now(): Kept {
    const { editor, now: { doc, typing, files } } = this.#session;
    return { doc: typing && !this.#past ? doc : editor.doc, files };
  }

  #later<T>(job: () => Promise<T>): Promise<T | null> {
    const done = this.#jobs.then(job).catch((cause) => this.#failed(cause, job));
    this.#jobs = done;
    return done;
  }
  async #failed<T>(cause: unknown, again?: () => Promise<T>): Promise<T | null> {
    if (isFull(cause) && again && await makeRoom().catch(() => false)) return again().catch((next) => this.#failed<T>(next));
    if (this.state.now.full) return null;
    this.state.set({ full: true });
    const { t } = this.#session;
    toast(t(isFull(cause) ? "This browser has no room left" : "This browser does not keep your work"), { note: t("Save a copy as a file before you close this tab."), tone: "problem" });
    return null;
  }

  /* The document of now */

  /** Another document is on the pages. Before that, `leave` was called for the one from before. */
  opened() {
    if (!this.on) return;
    const now = this.#now;
    const wanted = this.next ?? newId("work");
    this.next = null;
    // Until it is clear where this document belongs, nothing is written.
    this.id = null;
    this.#dirty = false;
    this.#still = now.doc;
    this.state.set({ open: false, shown: null, stays: null, naming: null });
    void this.#later(async () => {
      this.#base = null;
      this.#kept.clear();
      this.state.set({ list: [] });
      const id = await this.#claim(wanted);
      const works = await allWorks();
      const before = works.find((work) => work.id === id);
      const { touched = false } = works.find((work) => work.id === wanted) ?? {};
      const left = before && await read(id);
      const list = await versionsOf(id);
      this.#base = list.length ? (await read(list[0].id))?.doc ?? null : null;
      this.state.set({ list });
      await saveWork({ id, name: this.#session.now.name, time: Date.now(), touched }, now);
      this.id = id;
      sessionStorage.setItem(HERE, id);
      if (this.#dirty) void this.flush();
      // Documents that somebody only looked at.
      const old = works.filter((work) => !work.touched && work.id !== id && Date.now() - work.time > DAY);
      if (old.length) await forget(old.map((work) => work.id));
      void this.#first(id, now, before && left ? { ...left, time: before.time } : null);
    });
  }
  /** The state in which a document opened is a version too. */
  async #first(id: string, now: Kept, left: (Kept & { time: number }) | null) {
    // Its picture waits for the photos, and stays out of the way of the hands.
    await until(this.#session, () => this.#session.now.ready);
    await pause(800);
    void this.#later(async () => {
      if (this.id !== id || this.#listening?.signal.aborted) return;
      // The app may give another state than the one that was left here. That one must not get lost.
      const isOther = left && !same(left.doc, now.doc);
      if (isOther) await this.#keep("leave", left, this.#picture(left.doc), id, undefined, left.time);
      await this.#keep(left ? "leave" : "start", now, this.#picture(now.doc), id, undefined, isOther ? undefined : left?.time);
    });
  }
  get #newest() { return this.state.now.list[0]?.time ?? 0; }
  /** Two tabs with one document would write over each other. The second one goes on with a copy. */
  async #claim(id: string): Promise<string> {
    this.#release();
    if (!navigator.locks) return id;
    const isFree = await new Promise<boolean>((done) => {
      navigator.locks.request(`bloodmark ${id}`, { signal: AbortSignal.timeout(400) }, () => {
        done(true);
        return new Promise<void>((release) => { this.#release = release; });
      }).catch(() => done(false));
    });
    if (isFree) return id;
    const { t, now: { name } } = this.#session;
    const dirty = this.#dirty;
    // "Letter" goes on as "Letter 2", and that one as "Letter 3".
    this.#session.rename(name.replace(/(?: (\d+))?$/, (_, count) => ` ${Number(count ?? 1) + 1}`));
    this.#dirty = dirty;
    toast(t("This is a copy"), { note: `${name} ${t("is open in another tab. Both keep their own changes.")}` });
    return this.#claim(newId("work"));
  }
  /** Runs before another document opens. */
  leave() {
    if (!this.id || this.#now.doc === this.#still) return;
    void this.flush();
    void this.keep("leave");
  }
  changed() {
    if (!this.on || this.#now.doc === this.#still) return;
    this.#still = null;
    this.renamed();
    clearTimeout(this.#resting);
    if (this.#newest && Date.now() - this.#newest > OFTEN) this.#resting = window.setTimeout(() => void this.keep("work"), REST);
  }
  renamed() {
    if (!this.on) return;
    this.#dirty = true;
    this.#saving ||= window.setTimeout(() => void this.flush(), 400);
  }
  /** Writes the document of now. */
  async flush() {
    clearTimeout(this.#saving);
    this.#saving = 0;
    if (!this.#dirty || !this.id) return;
    this.#dirty = false;
    const now = this.#now;
    const work = { id: this.id, name: this.#session.now.name, time: Date.now(), touched: true };
    const write = () => saveWork(work, now);
    await write().then(clearUnsaved).catch((cause) => { this.#dirty = true; return this.#failed(cause, write); });
  }

  /* The versions */

  /** Keeps the document as it is now. Does nothing when it is still the same as the newest version. */
  async keep(why: Why, name?: string): Promise<Version | null> {
    const { id } = this;
    if (!id) return null;
    const now = this.#now;
    // The picture is drawn at once. In a moment the pages may show another document.
    const picture = this.#picture(now.doc);
    return this.#later(() => this.#keep(why, now, picture, id, name));
  }
  async #keep(why: Why, now: Kept, picture: Pictures, work: string, name?: string, time = Date.now()): Promise<Version> {
    const { list } = this.state.now;
    if (this.#base && same(this.#base, now.doc)) {
      const [newest] = list;
      return name ? this.change(newest.id, { name: newest.name ?? name }) : why === "export" ? this.change(newest.id, { why }) : newest;
    }
    const { what, spots } = changes(this.#base ?? now.doc, now.doc);
    const version = { work, time, why, ...(name ? { name } : {}), what, spots: { ...spots, ids: spots.ids.slice(0, MARKS) }, picture: await picture.version };
    const made = await addVersion(version, now);
    this.#base = now.doc;
    this.state.set({ list: [made, ...list] });
    await this.#thin();
    await setPicture(work, await picture.work);
    return made;
  }
  /** People keep this one themselves. Its name is ready to be typed over. */
  async keepOwn(name?: string) {
    const taken = this.state.now.list.filter((one) => one.name).length;
    const made = await this.keep("own", name ?? `${this.#session.t("Version")} ${taken + 1}`);
    if (!made) return;
    if (name) return void this.change(made.id, { name });
    this.open(true);
    this.state.set({ naming: made.id });
  }
  /** The page that changed for the version, and the first page for the document. */
  #picture(doc: Doc): Pictures {
    const draw = (page: number, { w, h }: { w: number; h: number }): Promise<Blob | undefined> => {
      const drawn = this.#session.page(page, doc);
      if (!drawn) return Promise.resolve(undefined);
      const canvas = document.createElement("canvas");
      paintPage(canvas, drawn.picture, 0, Math.min(w / drawn.w, h / drawn.h), 2);
      return new Promise((done) => { canvas.toBlob((blob) => done(blob ?? undefined), "image/webp", 0.85); });
    };
    return { version: draw(this.#base ? changes(this.#base, doc).spots.page : 0, PICTURE), work: draw(0, COVER) };
  }
  /** Old versions stand further apart. The one after a gap then tells of all that happened since the one before it. */
  async #thin() {
    const { list } = this.state.now;
    const gone = thin(list, Date.now());
    if (!gone.length) return;
    const rest = list.filter(({ id }) => !gone.includes(id));
    for (const [i, version] of rest.entries()) {
      const before = rest[i + 1];
      if (!before || list[list.indexOf(version) + 1] === before) continue;
      const [a, b] = [await read(before.id), await read(version.id)];
      if (!a || !b) continue;
      const { what, spots } = changes(a.doc, b.doc);
      rest[i] = { ...version, what, spots: { ...spots, ids: spots.ids.slice(0, MARKS) } };
      await changeVersion(rest[i]);
    }
    await forget(gone);
    this.state.set({ list: rest });
  }
  async change(id: number, change: Partial<Pick<Version, "name" | "why">>): Promise<Version> {
    const next = { ...this.state.now.list.find((one) => one.id === id)!, ...change };
    if (!next.name) delete next.name;
    this.state.set({ list: this.state.now.list.map((one) => (one.id === id ? next : one)) });
    await changeVersion(next);
    return next;
  }
  /** What people did since the newest version. */
  get since() { return this.#base && changes(this.#base, this.#session.editor.doc); }

  /* Looking at them */

  open(open = !this.state.now.open) {
    if (open === this.state.now.open) return;
    if (open) {
      this.#session.endTyping();
      this.#session.pick("select");
      this.#session.select([]);
    } else void this.look(null);
    this.state.set({ open, stays: null, naming: null });
  }
  /** Shows a version on the pages, or the document of now. */
  async look(id: number | null) {
    const turn = ++this.#turn;
    const session = this.#session;
    if (id === null) {
      if (!this.#past) return;
      this.#forgetPast();
      return session.cancel();
    }
    if (id === this.state.now.shown) return;
    if (!this.#kept.has(id)) this.#kept.set(id, read(id));
    const kept = await this.#kept.get(id)!;
    if (turn !== this.#turn || !kept) return;
    const { doc, files } = joinFiles(kept.doc, kept.files, session.now.files);
    loadFaces(doc, files);
    if (Object.keys(files).length > Object.keys(session.now.files).length) await session.keepFiles(files);
    if (turn !== this.#turn) return;
    this.#place ??= session.desk.place;
    this.#past = null;
    session.preview([{ op: "replace", doc }]);
    this.#past = session.now.doc;
    this.state.set({ shown: id });
    const { page, ids } = this.state.now.list.find((one) => one.id === id)?.spots ?? { page: 0, ids: [] };
    session.hover(...ids);
    // The desk knows the pages of the version after they are drawn.
    requestAnimationFrame(() => {
      if (turn !== this.#turn) return;
      if (ids.length && session.pageOf(ids[0]) >= 0) session.show(ids[0]);
      else if (page !== session.front) session.desk.toPage(page);
    });
  }
  #forgetPast(stays = this.state.now.stays) {
    this.#past = null;
    this.state.set({ shown: null, stays });
    this.#session.hover();
    const place = this.#place;
    this.#place = null;
    if (place) requestAnimationFrame(() => { if (!this.#past) this.#session.desk.goTo(place); });
  }
  /** The version stays on the pages when the pointer leaves the list. */
  stay(id: number | null) {
    this.state.set({ stays: id, naming: null });
    return this.look(id);
  }

  /** Makes an old version the document of now. That is one step, and the document from before is a version too. */
  async goBack(id: number) {
    const session = this.#session;
    const { t } = session;
    await this.keep("back");
    await this.look(id);
    const { doc } = session.now;
    if (this.state.now.shown !== id) return;
    this.#place = null;
    this.#past = null;
    if (!session.run([{ op: "replace", doc }])) return;
    const undo = session.undoLater();
    this.#forgetPast(null);
    this.open(false);
    toast(t("This version is back"), { note: t("What you had before is in the list too."), action: { label: t("Undo"), run: undo } });
  }
  /** Nobody can change what was. A click on the pages says so. */
  hint() {
    const { shown } = this.state.now;
    const { t } = this.#session;
    if (shown !== null) this.#session.say({ icon: "clock", text: t("This is how it was. Go back to it to change it."), action: { label: t("Go back to this"), run: () => void this.goBack(shown) } });
  }
}
