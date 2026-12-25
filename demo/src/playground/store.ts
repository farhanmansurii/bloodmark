/** The state of the playground. Everything on screen reads from here, and an AI agent drives the page through it. */

import { useSyncExternalStore } from "react";
import { formatJson, readPicture, type Box, type Files, type Picture, type Problem } from "@bloodmark/core";
import { takeOver } from "../handoff";
import type { Answer, Ask, Drawn, Filled, Work } from "./engine.worker";
import { EXAMPLES } from "./examples";
import { liftFiles } from "./lift";

export type Pane = "data" | "template" | "document";

export type State = {
  /** Shown in the bar, and the name of the exported file. */
  name: string;
  template: string;
  data: string;
  files: Files;

  /** The last pages that could be drawn. They stay on screen while there is an error. */
  picture: Picture | null;
  /** For each page: the printed boxes, with the template path of the element as id. */
  boxes: Box[][];
  /** The text that these pages are made of. Someone can type on while the engine draws. */
  drawn: Work;
  document: string;
  problems: Problem[];
  /** True while the pages are older than the text, because an error stops them. */
  stale: boolean;
  ready: boolean;
  /** The engine itself did not start or stopped. */
  broken: string | null;

  pane: Pane;
  dataView: "form" | "json";
  /** Template path of the element that is selected on the page. */
  selected: string | null;
  /** Data path of the field that has focus, such as `lines[2].rate`. */
  field: string | null;
  /** Counts up when a click should move the caret or the scroll position to `selected` or `field`. */
  jump: number;
};

const WORK = "bloodmark:work";
type Saved = Pick<State, "name" | "template" | "data">;

function saved(): Saved | null {
  try {
    const work = JSON.parse(localStorage.getItem(WORK) ?? "") as Saved;
    return typeof work.template === "string" && typeof work.data === "string" ? work : null;
  } catch {
    return null;
  }
}

let state: State = {
  name: "", template: "", data: "", files: {},
  picture: null, boxes: [], drawn: { template: "", data: "" }, document: "", problems: [], stale: false, ready: false, broken: null,
  pane: "data", dataView: "form", selected: null, field: null, jump: 0,
};
const watchers = new Set<() => void>();

export const get = () => state;
export function set(change: Partial<State>) {
  state = { ...state, ...change };
  for (const watcher of watchers) watcher();
}
/** Runs after each change. Returns what stops it. */
export function onChange(watcher: () => void) {
  watchers.add(watcher);
  return () => { watchers.delete(watcher); };
}
export function useStore<T>(pick: (state: State) => T): T {
  return useSyncExternalStore(onChange, () => pick(state));
}

/* The engine */

const worker = new Worker(new URL("./engine.worker.ts", import.meta.url), { type: "module" });
const ask = (message: Ask) => worker.postMessage(message);
const waiting = new Map<number, { done: (answer: Answer) => void }>();
let count = 0;
let busy = false;
let again = false;

worker.onmessage = ({ data }: MessageEvent<Answer>) => {
  waiting.get(data.id)?.done(data);
  waiting.delete(data.id);
};
worker.onerror = (event) => set({ broken: event.message || "The engine did not start." });

function request(message: { do: "draw" | "pdf"; embedSource?: boolean; files?: Files } | { do: "each"; template: string; lines: object[]; make: boolean } | { do: "join"; pdfs: Uint8Array[] }, work = { template: state.template, data: state.data }): Promise<Answer> {
  count += 1;
  const id = count;
  return new Promise((done) => {
    waiting.set(id, { done });
    ask({ ...message, id, work } as Ask);
  });
}

/** Draws the newest text. While one drawing runs, all later changes wait and become one drawing. */
async function draw() {
  if (busy) {
    again = true;
    return;
  }
  busy = true;
  const work = { template: state.template, data: state.data };
  const answer = await request({ do: "draw" }, work);
  busy = false;
  if ("drawn" in answer) show(answer.drawn, work);
  else if ("failed" in answer) set({ broken: answer.failed, ready: true });
  if (again) {
    again = false;
    void draw();
  }
}

function show({ problems, sheet }: Drawn, { template, data }: Work = state) {
  if (!sheet) return set({ problems, stale: true, ready: true, broken: null });
  set({ problems, stale: false, ready: true, broken: null, picture: readPicture(sheet.packed), boxes: sheet.boxes, drawn: { template, data }, document: sheet.document });
}

/** Fills a small template with the data of now. The pages on screen stay as they are. */
export async function tryOut(template: object): Promise<Drawn | null> {
  const answer = await request({ do: "draw" }, { template: JSON.stringify(template), data: state.data });
  return "drawn" in answer ? answer.drawn : null;
}

const drawings = new Map<string, Drawn>();
/** Draws an example for the shelf. A click on it then has its pages at once. */
export async function drawExample(id: string): Promise<Picture | null> {
  if (!drawings.has(id)) {
    const { template, data, files } = await loadExample(id);
    const answer = await request({ do: "draw", files }, { template, data });
    if ("drawn" in answer) drawings.set(id, answer.drawn);
  }
  const sheet = drawings.get(id)?.sheet;
  return sheet ? readPicture(sheet.packed) : null;
}

/** Makes the PDF from what is on screen now. */
export async function makePdf(options: { embedSource?: boolean } = {}): Promise<Uint8Array> {
  const answer = await request({ do: "pdf", embedSource: options.embedSource ?? false });
  if ("pdf" in answer) return answer.pdf;
  throw new Error("failed" in answer ? answer.failed : "The PDF could not be made.");
}

/** Fills the template once for each line of a spreadsheet, and makes the PDFs when `make` is on. */
export async function fillEach(template: string, lines: object[], make: boolean): Promise<Filled[]> {
  const answer = await request({ do: "each", template, lines, make });
  if ("each" in answer) return answer.each;
  throw new Error("failed" in answer ? answer.failed : "The PDFs could not be made.");
}
export async function joinPdfs(pdfs: Uint8Array[]): Promise<Uint8Array> {
  const answer = await request({ do: "join", pdfs });
  if ("pdf" in answer) return answer.pdf;
  throw new Error("failed" in answer ? answer.failed : "The PDFs could not be joined.");
}

/** Waits until the pages and the problems belong to the newest text. */
export async function settled(): Promise<State> {
  while (busy || again || !state.ready) await new Promise((next) => setTimeout(next, 10));
  return state;
}

/* Changes */

let saving = 0;
function keep() {
  clearTimeout(saving);
  saving = window.setTimeout(() => {
    const { name, template, data } = state;
    try {
      localStorage.setItem(WORK, JSON.stringify({ name, template, data }));
    } catch {
      // The browser has no room. The work stays open in this tab.
    }
  }, 300);
}

function change(next: Partial<State>) {
  set(next);
  if (next.files) ask({ do: "files", files: next.files });
  keep();
  void draw();
}

export const setTemplate = (template: string) => change({ template });
export const setData = (data: string) => change({ data });
export const rename = (name: string) => { set({ name }); keep(); };

/** Puts one value into the data. `path` is like `boat.name` or `days[2].km`. */
export function setValue(path: string, value: unknown) {
  const root = JSON.parse(state.data) as unknown;
  const steps = path.split(/[.[\]]+/).filter(Boolean);
  const last = steps.pop()!;
  const parent = steps.reduce<any>((at, step) => at[step], root);
  parent[last] = value;
  setData(formatJson(root));
}

export function open(work: { name: string; template: string; data: string; files?: Files }) {
  const template = liftFiles(work.template, work.files);
  const data = liftFiles(work.data, { ...work.files, ...template.files });
  const files = { ...work.files, ...template.files, ...data.files };
  later(async () => {
    await caches.delete(FILES).catch(() => false);
    await storeFiles(files);
  });
  change({ name: work.name, template: template.text, data: data.text, files, selected: null, field: null, problems: [], jump: state.jump + 1 });
}

type Opened = Saved & Pick<State, "files">;
const examples = new Map<string, Promise<Opened>>();

/** An example with its files. The page fetches it once. */
export function loadExample(id: string): Promise<Opened> {
  const example = EXAMPLES.find((e) => e.id === id) ?? EXAMPLES[0];
  const known = examples.get(example.id);
  if (known) return known;
  const load = async (file: string) => {
    const answer = await fetch(new URL(`examples/${file}`, document.baseURI));
    if (!answer.ok) throw new Error(`The example "${example.name}" did not load.`);
    return answer;
  };
  const work = (async () => {
    const [template, data, ...files] = await Promise.all([
      load(`${example.id}.template.json`).then((answer) => answer.text()),
      load(`${example.id}.data.json`).then((answer) => answer.text()),
      ...example.files.map(async (file) => [file, await dataUri(await (await load(file)).blob())] as const),
    ]);
    return { name: example.name, template, data, files: Object.fromEntries(files) };
  })();
  examples.set(example.id, work);
  work.catch(() => examples.delete(example.id));
  return work;
}

export async function openExample(id: string) {
  open(await loadExample(id));
  const drawn = drawings.get(id);
  if (drawn) show(drawn);
}

/* Files. The text goes to localStorage, but photos are too large for it. */

const FILES = "bloodmark-files";
/** One job after the other, so the files of the work that opened last win. */
let filing: Promise<unknown> = Promise.resolve();
const later = (job: () => Promise<unknown>) => { filing = filing.then(job, job); };

export function dataUri(blob: Blob): Promise<string> {
  return new Promise((done, fail) => {
    const reader = new FileReader();
    reader.onload = () => done(reader.result as string);
    reader.onerror = () => fail(reader.error);
    reader.readAsDataURL(blob);
  });
}
async function storeFiles(files: Files) {
  try {
    const cache = await caches.open(FILES);
    await Promise.all(Object.entries(files).map(([name, uri]) => cache.put(`/files/${encodeURIComponent(name)}`, new Response(uri))));
  } catch {
    // No storage in a private window. The files stay open in this tab.
  }
}
async function storedFiles(): Promise<Files> {
  try {
    const cache = await caches.open(FILES);
    const names = await cache.keys();
    return Object.fromEntries(await Promise.all(names.map(async (request) => [
      decodeURIComponent(new URL(request.url).pathname.split("/").pop()!), await (await cache.match(request))!.text(),
    ])));
  } catch {
    return {};
  }
}
export function keepFiles(added: Files) {
  later(() => storeFiles(added));
  change({ files: { ...state.files, ...added } });
}
export async function addFiles(list: Iterable<File>) {
  keepFiles(Object.fromEntries(await Promise.all([...list].map(async (file) => [file.name, await dataUri(file)]))));
}
export function removeFile(name: string) {
  const { [name]: _, ...files } = state.files;
  later(async () => (await caches.open(FILES)).delete(`/files/${encodeURIComponent(name)}`));
  change({ files });
}

/* Moving between the page, the template and the data */

export function selectElement(path: string | null) {
  set({ selected: path, field: null, jump: state.jump + 1 });
}
export function focusField(path: string | null) {
  if (path !== state.field) set({ field: path, selected: null });
}

export async function start() {
  const url = new URL(import.meta.env.VITE_ENGINE, document.baseURI).href;
  // Only a request of the page itself uses the preloaded file. When this fails, the worker tries the address.
  const compiled = async () => WebAssembly.compileStreaming(fetch(url));
  compiled().catch(() => url).then((source) => ask({ do: "start", source }));
  const wanted = new URLSearchParams(location.search).get("example");
  if (wanted) history.replaceState(null, "", location.pathname);
  const handed = await takeOver("bloodmark:template").catch(() => null);
  if (handed) return open(JSON.parse(handed));
  const work = wanted ? null : saved();
  if (!work) return openExample(wanted ?? EXAMPLES[0].id).catch((error: Error) => set({ ready: true, broken: error.message }));
  change({ ...work, files: await storedFiles() });
}
