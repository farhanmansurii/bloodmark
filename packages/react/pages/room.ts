/** The place in this browser for documents, their versions and their files. A photo lies there once, however many versions print it. */

import type { Files } from "@bloodmark/core";
import type { Doc } from "@bloodmark/editor";
import { putFiles as withFiles, usedFiles } from "../files.ts";
import type { Spots, What } from "./history.ts";

type Light = {
  time: number;
  pages: number;
  picture?: Blob;
  /** The name of each file in the document, and its key in the store. */
  files: Record<string, string>;
};
/** One document, as it is now. */
export type Work = Light & {
  id: string;
  name: string;
  /** Someone changed it here. */
  touched: boolean;
  /** Where it came from, such as the playground. */
  from?: string;
};
export type Why = "start" | "work" | "export" | "leave" | "back" | "own";
/** A document as it was. */
export type Version = Light & { id: number; work: string; why: Why; name?: string; what: What; spots: Spots };
export type Kept = { doc: Doc; files: Files };

let opening: Promise<IDBDatabase> | null = null;
function database(): Promise<IDBDatabase> {
  return (opening ??= new Promise<IDBDatabase>((done, fail) => {
    const asked = indexedDB.open("bloodmark-editor", 1);
    asked.onupgradeneeded = () => {
      const db = asked.result;
      db.createObjectStore("works", { keyPath: "id" });
      db.createObjectStore("versions", { keyPath: "id", autoIncrement: true }).createIndex("work", "work");
      // The documents themselves, as JSON, under the id of their work or version. So a list does not read them.
      db.createObjectStore("texts");
      db.createObjectStore("files");
    };
    asked.onsuccess = () => {
      const db = asked.result;
      // A newer editor in another tab may want to change the store.
      db.onversionchange = () => { db.close(); opening = null; };
      db.onclose = () => { opening = null; };
      done(db);
    };
    asked.onerror = () => { opening = null; fail(asked.error); };
  }));
}

const answer = <T,>(request: IDBRequest<T>) => new Promise<T>((done, fail) => { request.onsuccess = () => done(request.result); request.onerror = () => fail(request.error); });

type Stores = Record<"works" | "versions" | "texts" | "files", IDBObjectStore>;
/** Runs one job that happens as a whole or not at all. Inside of it, only wait for the store. */
async function use<T>(mode: IDBTransactionMode, run: (stores: Stores) => Promise<T>): Promise<T> {
  const names = ["works", "versions", "texts", "files"] as const;
  const job = (await database()).transaction(names, mode);
  const end = new Promise<void>((done, fail) => { job.oncomplete = () => done(); job.onabort = () => fail(job.error); });
  end.catch(() => undefined);
  const result = await run(Object.fromEntries(names.map((name) => [name, job.objectStore(name)])) as Stores);
  await end;
  return result;
}

const keys = new Map<string, string>();
/** A short name for a long text: its length, and 53 bits made of all its letters. */
function keyOf(data: string): string {
  let key = keys.get(data);
  if (key) return key;
  let [a, b] = [0xdeadbeef, 0x41c6ce57];
  for (let i = 0; i < data.length; i += 1) {
    const letter = data.charCodeAt(i);
    a = Math.imul(a ^ letter, 2654435761);
    b = Math.imul(b ^ letter, 1597334677);
  }
  a = Math.imul(a ^ (a >>> 16), 2246822507) ^ Math.imul(b ^ (b >>> 13), 3266489909);
  b = Math.imul(b ^ (b >>> 16), 2246822507) ^ Math.imul(a ^ (a >>> 13), 3266489909);
  key = `${data.length}-${(4294967296 * (2097151 & b) + (a >>> 0)).toString(36)}`;
  keys.set(data, key);
  return key;
}

/** Another tab may have cleared a file that this one saw before, so look each time. */
async function putFiles(store: IDBObjectStore, files: Files): Promise<Record<string, string>> {
  const own: Record<string, string> = {};
  for (const [name, data] of Object.entries(files)) {
    own[name] = keyOf(data);
    if (!(await answer(store.getKey(own[name])))) store.put(data, own[name]);
  }
  return own;
}

export const saveWork = (work: Omit<Work, "files" | "pages">, { doc, files }: Kept) => use("readwrite", async (stores) => {
  const before = await answer(stores.works.get(work.id)) as Work | undefined;
  stores.works.put({ ...before, ...work, pages: doc.pages.length, files: await putFiles(stores.files, usedFiles(doc, files)) });
  stores.texts.put(JSON.stringify(doc), work.id);
});

export const setPicture = (id: string, picture?: Blob) => use("readwrite", async ({ works }) => {
  const work = await answer(works.get(id)) as Work | undefined;
  if (work && picture) works.put({ ...work, picture });
});

export const addVersion = (version: Omit<Version, "id" | "files" | "pages">, { doc, files }: Kept) => use("readwrite", async (stores): Promise<Version> => {
  const whole = { ...version, pages: doc.pages.length, files: await putFiles(stores.files, usedFiles(doc, files)) };
  const id = await answer(stores.versions.add(whole)) as number;
  stores.texts.put(JSON.stringify(doc), id);
  return { ...whole, id };
});
export const changeVersion = (version: Version) => use("readwrite", async ({ versions }) => { versions.put(version); });

const newestFirst = <T extends { time: number }>(list: T[]) => list.sort((a, b) => b.time - a.time);
export const allWorks = () => use("readonly", async ({ works }) => newestFirst(await answer(works.getAll()) as Work[]));
export const versionsOf = (work: string) => use("readonly", async ({ versions }) => newestFirst(await answer(versions.index("work").getAll(work)) as Version[]));

/** The document of a work or of a version, with its files. */
export const read = (id: string | number) => use("readonly", async ({ works, versions, texts, files }): Promise<Kept | null> => {
  const text = await answer(texts.get(id)) as string | undefined;
  const light = await answer(typeof id === "string" ? works.get(id) : versions.get(id)) as Light | undefined;
  if (!text || !light) return null;
  const own = await Promise.all(Object.entries(light.files).map(async ([name, key]) => [name, await answer(files.get(key))]));
  return { doc: JSON.parse(text) as Doc, files: Object.fromEntries(own.filter(([, data]) => data)) as Files };
});

/** Takes works (with all their versions) or versions away, and the files that nothing prints any more. */
export const forget = (ids: (string | number)[]) => use("readwrite", async (stores) => {
  for (const id of ids) {
    stores.texts.delete(id);
    if (typeof id === "number") stores.versions.delete(id);
    else {
      stores.works.delete(id);
      for (const version of await answer(stores.versions.index("work").getAllKeys(id))) {
        stores.versions.delete(version);
        stores.texts.delete(version);
      }
    }
  }
  const rest = [...await answer(stores.works.getAll()), ...await answer(stores.versions.getAll())] as Light[];
  const used = new Set(rest.flatMap((one) => Object.values(one.files)));
  for (const key of await answer(stores.files.getAllKeys())) if (!used.has(key as string)) stores.files.delete(key);
});

export const isFull = (cause: unknown) => (cause as DOMException | null)?.name === "QuotaExceededError";
/** Gives up the older half of all versions without a name. Returns false when there is nothing to give up. */
export async function makeRoom(): Promise<boolean> {
  const all = newestFirst(await use("readonly", async ({ versions }) => await answer(versions.getAll()) as Version[])).filter((one) => !one.name);
  const old = all.slice(Math.floor(all.length / 2)).map((one) => one.id);
  if (old.length) await forget(old);
  return old.length > 0;
}

/* The last words before a tab closes. The store above takes a moment, and a closing tab does not wait. */

const UNSAVED = "bloodmark:unsaved";
type Unsaved = { id: string; name: string; time: number; doc: Doc };
export function noteUnsaved(note: Unsaved) {
  // Too long for this storage: then the store is the only chance.
  try { localStorage.setItem(UNSAVED, JSON.stringify(note)); } catch { /* It has the document from a moment before. */ }
}
export const clearUnsaved = () => localStorage.removeItem(UNSAVED);

/** This tab goes on with its own document after a reload. */
export const HERE = "bloodmark:here";

/** The document that people worked on last: in this tab, or else in this browser. Its `id` is what `keep` of the editor wants. */
export async function lastWork(): Promise<{ id: string; name: string; document: Doc } | null> {
  try {
    const unsaved = JSON.parse(localStorage.getItem(UNSAVED) ?? "null") as Unsaved | null;
    if (unsaved) {
      const { id, name, time, doc } = unsaved;
      const kept = (await allWorks()).find((work) => work.id === id);
      if (!kept || kept.time < time) await saveWork({ id, name, time, touched: true }, { doc, files: (await read(id))?.files ?? {} });
      clearUnsaved();
    }
    const works = await allWorks();
    const here = sessionStorage.getItem(HERE);
    const work = works.find(({ id }) => id === here) ?? works[0];
    const kept = work && await read(work.id);
    return kept ? { id: work.id, name: work.name, document: withFiles(kept.doc, kept.files) } : null;
  } catch {
    // No storage in this window.
    return null;
  }
}
