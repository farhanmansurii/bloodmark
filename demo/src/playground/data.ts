/** Reads and changes the data JSON for the form. Parts that did not change stay the same objects, so 60 rows do not draw again. */

import { useMemo, useSyncExternalStore } from "react";
import { flushSync } from "react-dom";
import { formatJson, type Problem } from "@bloodmark/core";
import { dismissToast, toast } from "@bloodmark/react/ui";
import { get, onChange, setData, useStore, type State } from "./store";
import { isIn, pathOf, readNumber, type Step } from "./values";

let last = { text: "{}", root: {} as unknown };

/** The parsed data. Throws on broken JSON. An empty text is empty data. */
export function read(text: string): unknown {
  if (text !== last.text) last = { text, root: JSON.parse(text.trim() || "{}") };
  return last.root;
}

export function write(root: unknown) {
  const text = formatJson(root);
  last = { text, root };
  setData(text);
}

const step = (value: any, key: Step) => value?.[key];
export const valueAt = (steps: Step[]) => steps.reduce<any>(step, read(get().data));

/* Each row of a list has a key that stays when the row changes or moves, so React moves the row with everything in it. */
const keys = new WeakMap<unknown[], number[]>();
let made = 0;
export function rowKeys(rows: unknown[]): number[] {
  const known = keys.get(rows);
  if (known?.length !== rows.length) keys.set(rows, rows.map((_, i) => known?.[i] ?? (made += 1)));
  return keys.get(rows)!;
}

function replaced(value: any, [key, ...rest]: Step[], next: unknown): unknown {
  if (key === undefined) return next;
  const copy: any = Array.isArray(value) ? [...value] : { ...value };
  if (Array.isArray(value)) keys.set(copy, rowKeys(value));
  copy[key] = replaced(value?.[key], rest, next);
  return copy;
}
export const edit = (steps: Step[], value: unknown) => write(replaced(read(get().data), steps, value));

/** Changes the rows of a list. `to` gives the new place of each old row, or null when it is gone. */
export function editRows(steps: Step[], rows: unknown[], to: (index: number) => number | null = (index) => index) {
  const kept: number[] = [];
  rowKeys(valueAt(steps) ?? []).forEach((key, i) => {
    const place = to(i);
    if (place !== null) kept[place] = key;
  });
  keys.set(rows, Array.from(rows, (_, i) => kept[i] ?? (made += 1)));

  const list = `${pathOf(steps)}[`;
  const moved: Record<string, Draft> = {};
  for (const [path, draft] of Object.entries(drafts)) {
    const end = path.indexOf("]", list.length);
    const place = path.startsWith(list) ? to(Number(path.slice(list.length, end))) : undefined;
    if (place !== null) moved[place === undefined ? path : `${list}${place}${path.slice(end)}`] = draft;
  }
  drafts = moved;
  edit(steps, rows);
  tell();
}

/* An empty list remembers a row that it had, so the next one gets the same fields. */
const shapes = new WeakMap<unknown[], unknown>();
export const shapeOf = (rows: unknown[]) => shapes.get(rows);
export function emptyList(row: unknown): unknown[] {
  const rows: unknown[] = [];
  shapes.set(rows, row);
  return rows;
}

/** Takes one row out of a list and offers to put it back. `show` can move the other rows while the screen changes. */
export function removeRow(steps: Step[], index: number, what: string, show = (change: () => void) => change()) {
  const all = valueAt(steps) as unknown[];
  const rest = all.length > 1 ? all.toSpliced(index, 1) : emptyList(all[index]);
  const { name } = get();
  show(() => flushSync(() => editRows(steps, rest, (i) => (i === index ? null : i > index ? i - 1 : i))));
  toast(`${what} removed`, {
    action: {
      label: "Put it back",
      run: () => {
        const left: unknown = valueAt(steps);
        // Another file may be open by now.
        if (!Array.isArray(left) || get().name !== name) return;
        const place = Math.min(index, left.length);
        editRows(steps, left.toSpliced(place, 0, all[index]), (i) => (i >= place ? i + 1 : i));
      },
    },
  });
}

/** Offers to take the last change back. The offer ends as soon as anything else changes, so it never takes more than it says. */
export function offerUndo(title: string, run: () => void, { note, before = get() }: { note?: string; before?: Pick<State, "template" | "data"> } = {}) {
  const known = [before, get()];
  const id = toast(title, { note, action: { label: "Undo", run } });
  const stop = onChange(() => {
    const now = get();
    if (known.some(({ template }) => template === now.template) && known.some(({ data }) => data === now.data)) return;
    stop();
    dismissToast(id);
  });
}

/* Text in a number field. It stays next to the data and never goes into it. */
export type Draft = {
  text: string;
  /** The value in the data when this was typed. A draft is over when the data changed somewhere else. */
  over: unknown;
  /** The person is still in the field. */
  typing?: boolean;
};
let drafts: Record<string, Draft> = {};
const NONE: Record<string, Draft> = {};
const watchers = new Set<() => void>();
const watch = (watcher: () => void) => {
  watchers.add(watcher);
  return () => watchers.delete(watcher);
};
const tell = () => { for (const watcher of watchers) watcher(); };

export function setDrafts(change: Record<string, Draft | undefined>) {
  drafts = Object.fromEntries(Object.entries({ ...drafts, ...change }).filter(([, draft]) => draft)) as Record<string, Draft>;
  tell();
}

/** Takes back typed text that a paste brought in. */
export const dropDrafts = (paths: string[]) => setDrafts(Object.fromEntries(paths.map((path) => [path, undefined])));

export function useDraft(path: string, value: unknown): Draft | undefined {
  const draft = useSyncExternalStore(watch, () => drafts[path]);
  return draft && Object.is(draft.over, value) ? draft : undefined;
}

function mistakeIn(draft: Draft): { message: string; hint: string } | null {
  if (readNumber(draft.text) !== null || (draft.typing && !/[\p{L}\d]/u.test(draft.text))) return null;
  const shown = draft.over === null || draft.over === "" ? "nothing" : String(draft.over);
  return { message: draft.text.trim() ? `“${draft.text.trim()}” is not a number.` : "Type a number.", hint: `The page still shows ${shown}.` };
}

const stepsOf = (path: string) => path.split(/[.[\]]+/).filter(Boolean);

/** All typed text that is no number, for the problem list. */
export function useTyped(): Problem[] {
  const all = useSyncExternalStore(watch, () => drafts);
  const text = useStore((s) => s.data);
  return useMemo(() => {
    const entries = Object.entries(all);
    if (!entries.length) return NO_PROBLEMS;
    let root: unknown;
    try {
      root = read(text);
    } catch {
      return NO_PROBLEMS;
    }
    return entries.flatMap(([path, draft]) => {
      const mistake = Object.is(stepsOf(path).reduce<any>(step, root), draft.over) ? mistakeIn(draft) : null;
      return mistake ? [{ level: "error" as const, code: "not_a_number", in: "data" as const, path, ...mistake }] : [];
    });
  }, [all, text]);
}

const NO_PROBLEMS: Problem[] = [];

/** What is wrong in a part of the data, by path: typed text that is no number, and problems that the check found there. */
export function useMistakes(parent: string, value: unknown): Record<string, string> {
  // Without a mistake here, both are always the same object. Then this part does not draw again.
  const typed = useSyncExternalStore(watch, () => (Object.keys(drafts).some((path) => isIn(path, parent)) ? drafts : NONE));
  const found = useStore((s) => (s.problems.some((p) => p.in === "data" && isIn(p.path, parent)) ? s.problems : NO_PROBLEMS));
  return useMemo(() => {
    const wrong: Record<string, string> = {};
    for (const p of found) if (p.in === "data" && isIn(p.path, parent)) wrong[p.path] = [p.message, p.hint].filter(Boolean).join(" ");
    for (const [path, draft] of Object.entries(typed)) {
      if (!isIn(path, parent)) continue;
      const now = stepsOf(path.slice(parent.length)).reduce<any>(step, value);
      const mistake = Object.is(now, draft.over) ? mistakeIn(draft) : null;
      if (mistake) wrong[path] = `${mistake.message} ${mistake.hint}`;
    }
    return wrong;
  }, [typed, found, parent, value]);
}
