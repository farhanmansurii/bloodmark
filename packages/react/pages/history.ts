/** What is different between two states of a document, and which old states are worth their place. */

import { sheetsOf, type Doc, type Element, type Page } from "@bloodmark/editor";
import { isGroup, kidsOf } from "../draw.ts";
import { kindOf, manyOf, ownName } from "../names.ts";

/** How a state differs from the one before it. */
export type What = {
  /** Elements that are new, gone or different: how many of each type. */
  counts: Record<string, number>;
  /** The words or the name of the element, when it is the only one. */
  only?: string;
  /** All of these elements are new, or all of them are gone. */
  how?: "added" | "deleted";
  /** Pages that are new, that are gone, and that have another size or colour. */
  added: number;
  removed: number;
  looks: number;
  /** Something stands in another order. */
  order: "pages" | "elements" | null;
};
/** The first page that shows a difference, and the elements to point at. */
export type Spots = { page: number; ids: string[] };

const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);
/** The page itself, without what lies on it. */
const lookOf = ({ elements: _, id, name, meta, ...look }: Page) => look;
/** What stands on every page counts like one more page. */
const sheets = (doc: Doc): Page[] => sheetsOf(doc).map((page, i) => (i < doc.pages.length ? page : { ...page, id: "every page" }));

/** The order of what both have. */
const shared = (list: { id?: string }[], other: { id?: string }[]) => list.map((one) => one.id).filter((id) => other.some((two) => two.id === id));

/** The elements that differ. A group that changed as a whole is one, and not all that lies in it. */
function different(before: Element[], after: Element[], known: Map<string, Element>): Element[] {
  const now = new Set(after.map((el) => el.id));
  const gone = before.filter((el) => !now.has(el.id));
  const changed = after.flatMap((el): Element[] => {
    const old = known.get(el.id!);
    if (!old) return [el];
    if (same(old, el)) return [];
    if (!isGroup(el) || !isGroup(old)) return [el];
    const { elements: a, ...oldGroup } = old;
    const { elements: b, ...group } = el;
    const inside = different(kidsOf(old), kidsOf(el), known);
    return !same(oldGroup, group) || !inside.length || inside.length >= kidsOf(el).length ? [el] : inside;
  });
  return [...changed, ...gone];
}

/** What people did between two states. `spots` is where to look in the later one. */
export function changes(before: Doc, after: Doc): { what: What; spots: Spots } {
  const [old, now] = [sheets(before), sheets(after)];
  const what: What = { counts: {}, added: 0, removed: old.filter((page) => !now.some(({ id }) => id === page.id)).length, looks: 0, order: null };
  const known = new Map<string, Element>();
  const learn = (list: Element[]) => list.forEach((el) => { known.set(el.id!, el); learn(kidsOf(el)); });
  old.forEach((page) => learn(page.elements));
  const later = new Set<string>();
  const list = (elements: Element[]) => elements.forEach((el) => { later.add(el.id!); list(kidsOf(el)); });
  now.forEach((page) => list(page.elements));
  const ids: string[] = [];
  const all: Element[] = [];
  let first = -1;
  now.forEach((page, index) => {
    const from = old.find(({ id }) => id === page.id);
    // An element that left for another page is no loss there.
    const found = from ? different(from.elements.filter((el) => !elsewhere(now, page, el.id!)), page.elements, known) : [];
    const look = from && !same(lookOf(from), lookOf(page));
    if (!from) what.added += 1;
    if (look) what.looks += 1;
    if (from && !found.length && !same(shared(from.elements, page.elements), shared(page.elements, from.elements))) what.order = "elements";
    if (first < 0 && (!from || look || found.length)) first = index;
    all.push(...found);
    ids.push(...found.map((el) => el.id!).filter((id) => holds(page.elements, id)));
  });
  for (const { type } of all) what.counts[type] = (what.counts[type] ?? 0) + 1;
  if (all.length === 1 && ownName(all[0])) what.only = ownName(all[0]);
  if (all.length && all.every((el) => !known.has(el.id!))) what.how = "added";
  if (all.length && all.every((el) => !later.has(el.id!))) what.how = "deleted";
  if (!same(shared(before.pages, after.pages), shared(after.pages, before.pages))) what.order = "pages";
  return { what, spots: { page: Math.max(0, Math.min(first, after.pages.length - 1)), ids } };
}
const holds = (list: Element[], id: string): boolean => list.some((el) => el.id === id || holds(kidsOf(el), id));
const elsewhere = (all: Page[], page: Page, id: string) => all.some((other) => other !== page && other.elements.some((el) => el.id === id));

/** "3 texts, 1 new page". Empty when nothing changed. */
export function inWords({ counts, only, how, added, removed, looks, order }: What, t: (words: string) => string): string {
  const some = (count: number, one: string, many: string) => (count ? [`${count} ${t(count === 1 ? one : many)}`] : []);
  const kinds = new Map<string, { count: number; one: string }>();
  for (const [type, count] of Object.entries(counts)) {
    const many = manyOf({ type });
    kinds.set(many, { count: count + (kinds.get(many)?.count ?? 0), one: kindOf({ type }).toLowerCase() });
  }
  const elements = [...kinds].sort(([, a], [, b]) => b.count - a.count);
  const parts = only !== undefined ? [`${t(kindOf({ type: Object.keys(counts)[0] }))}: ${only}`] : elements.flatMap(([many, { count, one }]) => some(count, one, many));
  if (how) parts[parts.length - 1] += ` ${t(how)}`;
  parts.push(...some(added, "new page", "new pages"), ...some(removed, "page deleted", "pages deleted"), ...some(looks, "page with another look", "pages with another look"));
  if (!parts.length && order) parts.push(t(order === "pages" ? "Pages in another order" : "Elements in another order"));
  return parts.join(", ");
}

/** The versions that can go when there are more than `most`: the ones that stand closest to their neighbours for their age. So the last hour has many and the last month a few. The newest, the first and all with a name stay. `list` starts with the newest. */
export function thin(list: { id: number; time: number; name?: string }[], now: number, most = 50): number[] {
  const rest = [...list];
  const gone: number[] = [];
  while (rest.filter((one) => !one.name).length > most) {
    let least = Infinity;
    let at = -1;
    for (let i = 1; i < rest.length - 1; i += 1) {
      const room = (rest[i - 1].time - rest[i + 1].time) / (now - rest[i].time + 1);
      if (!rest[i].name && room < least) [least, at] = [room, i];
    }
    if (at < 0) break;
    gone.push(...rest.splice(at, 1).map((one) => one.id));
  }
  return gone;
}
