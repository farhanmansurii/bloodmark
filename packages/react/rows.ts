/** The rows of the list of elements. Many neighbours of one kind without a name share one row, so the others stay easy to find. */

import type { Element } from "@bloodmark/editor";
import { isGroup, kidsOf } from "./draw.ts";
import { keptOf } from "./insert/make.ts";
import { kindOf, ownName } from "./names.ts";

export type Row = {
  key: string;
  /** One element, or all that the row stands for. */
  els: Element[];
  depth: number;
  /** The group around them. */
  parent: string | null;
  /** The place of the first one in the document. */
  at: number;
  /** Only a row with something inside can be open. */
  open?: boolean;
};

/** So many neighbours share a row. */
const MANY = 4;

type Item = { el: Element; at: number };
/** Cuts a list into single elements and runs. */
function runsOf(list: Element[]): Item[][] {
  const runs: Item[][] = [];
  let before: Element | null = null;
  list.forEach((el, at) => {
    if (el.selectable === false) return;
    const isPlain = !ownName(el);
    if (isPlain && before && kindOf(before) === kindOf(el)) runs.at(-1)!.push({ el, at });
    else runs.push([{ el, at }]);
    before = isPlain ? el : null;
  });
  return runs.flatMap((run) => (run.length < MANY ? run.map((item) => [item]) : [run]));
}

/** The names under which a row is open. A run has one for each element, so it stays open when another one becomes the first. */
export const doorsOf = (els: Element[]) => (els.length > 1 ? els.map((el) => `run ${el.id}`) : [els[0].id!]);

export function rowsOf(list: Element[], open: Set<string>, depth = 0, parent: string | null = null): Row[] {
  const rowOf = (items: Item[], depth: number): Row[] => {
    const els = items.map((item) => item.el);
    const doors = doorsOf(els);
    // The parts of a block belong together.
    const hasMore = els.length > 1 || (isGroup(els[0]) && !keptOf(els[0]));
    const row: Row = { key: doors[0], els, depth, parent, at: items[0].at, open: hasMore ? doors.some((door) => open.has(door)) : undefined };
    if (!row.open) return [row];
    return [row, ...(els.length > 1 ? items.flatMap((item) => rowOf([item], depth + 1)) : rowsOf(kidsOf(els[0]), open, depth + 1, els[0].id!))];
  };
  return runsOf(list).flatMap((run) => rowOf(run, depth));
}

/** What has to be open to see an element. Null when it is not in the list. */
export function doorsTo(list: Element[], id: string): string[] | null {
  for (const run of runsOf(list)) {
    for (const { el } of run) {
      const own = run.length > 1 ? [`run ${el.id}`] : [];
      if (el.id === id) return own;
      const inner = doorsTo(kidsOf(el), id);
      if (inner) return [...own, el.id!, ...inner];
    }
  }
  return null;
}
