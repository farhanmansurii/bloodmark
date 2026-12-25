/** What is on screen now: the size of the pages, the page in front, the open window. It is not part of the work and is not saved. */

import { useEffect, useState, useSyncExternalStore } from "react";
import type { HtmlNote } from "@bloodmark/core";
import { useStore, type State } from "./store";

export type Work = Pick<State, "name" | "template" | "data" | "files">;
export type Stop = "low" | "half" | "full";
export type View = {
  /** CSS pixels per point. It changes with every frame of a pinch. */
  scale: number;
  /** The scale of the paint on the pages. It follows `scale` when the pages come to rest. */
  painted: number;
  /** Counts up each time the pages come to rest. */
  rest: number;
  /** The pages scroll or change their size. */
  moving: boolean;
  /** How the scale follows the window. "auto" is the start, before someone chooses. */
  fit: "auto" | "width" | "page" | null;
  /** The page in front, and the first and the last page that need paint. */
  page: number;
  first: number;
  last: number;
  /** A page is scrolled under the strip. */
  under: boolean;
  /** The data that prints under the pointer on the page, such as `parts[2].weight`. A sum names the list that it counts. */
  over: string[];
  /** The data of the row under the pointer in the panel. The page shows where it prints. */
  aim: string | null;
  /** The element that is marked on the page, as its place in the template. */
  pick: string | null;
  /** The data of that element, as in `over`. */
  made: string[];

  /** How far the panel is open on a phone. */
  stop: Stop;
  /** The height of the free part of the desk, in pixels. On a phone the panel and the keyboard cover the rest. */
  open: number;
  /** The hint for a first visit. */
  hint: boolean;

  window: "commands" | "agent" | "sheet" | "notes" | null;
  /** The spreadsheet that makes one PDF for each line. */
  sheet: File | null;
  /** What the web page has that was opened last, and does not print. */
  notes: HtmlNote[];
  /** Someone came near the shelf, so its small pages are drawn. */
  shelf: boolean;
  theme: "light" | "dark" | "system";
  exporting: "busy" | "done" | null;
  /** The next PDF carries its source data. */
  embed: boolean;
  /** Someone's own work, each time something else was opened over it. */
  before: Work[];
};

let view: View = {
  scale: 1, painted: 1, rest: 0, moving: false, fit: "auto", page: 0, first: 0, last: 0, under: false, over: [], aim: null, pick: null, made: [],
  stop: "low", open: 0, hint: !localStorage.getItem("bloodmark:hint"),
  window: null, sheet: null, notes: [], shelf: false, theme: "system", exporting: null, embed: false, before: [],
};
const watchers = new Set<() => void>();

export const look = () => view;
export function show(change: Partial<View>) {
  if (Object.entries(change).every(([key, value]) => view[key as keyof View] === value)) return;
  view = { ...view, ...change };
  for (const watcher of watchers) watcher();
}
export function useView<T>(pick: (view: View) => T): T {
  return useSyncExternalStore((watcher) => { watchers.add(watcher); return () => watchers.delete(watcher); }, () => pick(view));
}

export const phone = matchMedia("(max-width: 759.98px)");
export const calm = matchMedia("(prefers-reduced-motion: reduce)");
export function useMedia(query: MediaQueryList): boolean {
  return useSyncExternalStore((watcher) => { query.addEventListener("change", watcher); return () => query.removeEventListener("change", watcher); }, () => query.matches);
}

/** True when an error stops the pages and the typing has paused. A half-typed word is not worth a warning. */
export function useStuck(): boolean {
  const stale = useStore((s) => s.stale);
  const template = useStore((s) => s.template);
  const data = useStore((s) => s.data);
  const [paused, setPaused] = useState(false);
  useEffect(() => {
    if (!stale) return setPaused(false);
    const timer = setTimeout(() => setPaused(true), 700);
    return () => clearTimeout(timer);
  }, [stale, template, data]);
  return stale && paused;
}
