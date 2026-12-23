/** Puts blocks on the page. The panel, the search, the "/" menu and agents all come through here. */

import { newId, type Element, type Json } from "@bloodmark/editor";
import type { Block, Data } from "../blocks.ts";
import { kindOf } from "../names.ts";
import type { Session } from "../session.ts";
import { remember } from "./lately.ts";
import { lookOf } from "./look.ts";
import { after, boxOf, drawBlock, moved } from "./make.ts";
import { EDGE, freePlace } from "./place.ts";

export type Spot = { page?: number; x?: number; y?: number; w?: number; h?: number };

/** What a block starts with, in the language of the editor. */
const inWords = (value: Json, t: (words: string) => string): Json =>
  typeof value === "string" ? value.split("\n").map(t).join("\n")
  : Array.isArray(value) ? value.map((one) => inWords(one, t))
  : value && typeof value === "object" ? Object.fromEntries(Object.entries(value).map(([key, one]) => [key, inWords(one as Json, t)])) as Json
  : value;

/** The name that an element gets from its block. What has the same name of its own needs no other one. */
export const nameFor = (session: Session, block: Block, el: Element): { name?: string } => {
  const name = session.t(block.name);
  return (["text", "table", "image", "line"].includes(el.type) && !block.form?.length) || session.t(kindOf({ type: el.type })) === name ? {} : { name };
};

/** A block as a new element at 0, 0, in the look of the document and as wide as the page allows. */
export function madeOf(session: Session, block: Block, data: Data = {}, { page = session.front, w, h }: Spot = {}): Element | null | Promise<Element | null> {
  const { size, keepRatio } = block;
  const paper = session.sizeOf(session.now.doc.pages[page]);
  const share = keepRatio && size.h ? (w ? w / size.w : h ? h / size.h : 1) : 1;
  const own = { w: w ?? Math.min(size.w * share, paper.w - 2 * EDGE), h: h ?? (size.h ?? 0) * share };
  return after(drawBlock(session, block, own, { data: { ...(inWords(block.data ?? {}, session.t) as Data), ...data }, look: lookOf(session.editor.doc) }), (el) =>
    el && { ...el, id: newId(el.type), ...nameFor(session, block, el) });
}

/** Left edges that the texts of a page share. A new text looks best on one of them. */
export function edgesOf(session: Session, page: number): number[] {
  const count = new Map<number, number>();
  for (const { el, x, group } of session.page(page)!.frames.values()) if (el.type === "text" && !group) count.set(Math.round(x), (count.get(Math.round(x)) ?? 0) + 1);
  return [...count].sort((a, b) => b[1] - a[1]).slice(0, 3).map(([x]) => x);
}

/**
 * Puts a block on a page as one step. Without a place it stands in free space near the middle of what people see.
 * With `byHand` people go on with it at once: a text is ready to type. Returns the id, or null when the block made nothing.
 */
export function insertBlock(session: Session, which: Block | string, data?: Data, at: Spot = {}, byHand = false): string | null | Promise<string | null> {
  const block = typeof which === "string" ? session.blocks.find(({ id }) => id === which) : which;
  if (!block) throw new Error(`There is no block "${which}".`);
  session.endTyping();
  const page = at.page ?? session.front;
  return after(madeOf(session, block, data, { ...at, page }), (el) => {
    const drawn = el && session.page(page);
    if (!drawn) return null;
    const { w, h } = boxOf(session, [el]);
    const seen = session.desk.seen(page);
    const { x, y } = at.x !== undefined && at.y !== undefined ? (at as { x: number; y: number }) : freePlace(drawn, seen.w > 40 && seen.h > 40 ? seen : { x: 0, y: 0, w: drawn.w, h: drawn.h }, { w, h }, el.type === "text" ? edgesOf(session, page) : []);
    return keep(session, block, moved(el, at.x ?? x, at.y ?? y), page, byHand);
  });
}

/** Adds the new element of a block and selects it. */
export function keep(session: Session, block: Block, element: Element, page: number, byHand: boolean): string {
  const id = element.id!;
  if (byHand) remember(block.id);
  const add = [{ op: "add" as const, page, element }];
  // The words wait for other words. The text and what people type in it are one step. The words of a date come from its form.
  if (byHand && element.type === "text" && !block.form?.length) session.type(id, null, add);
  else if (session.run(add)) session.select([id]);
  session.show(id);
  return id;
}
