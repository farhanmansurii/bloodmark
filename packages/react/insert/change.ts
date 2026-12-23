/** Changes blocks and shapes that are on a page already. */

import { findElement, type Command, type Element } from "@bloodmark/editor";
import type { Block, Look } from "../blocks.ts";
import { readHex } from "../color.ts";
import { number } from "../geometry.ts";
import type { Session } from "../session.ts";
import { lookOf, softOf } from "./look.ts";
import { after, blockOf, drawBlock, keptOf, moved, redraw, type Change, type Kept } from "./make.ts";
import { nameFor } from "./put.ts";
import { SHAPES } from "./shapes.ts";

let turn = 0;
/** Draws a block again with other values. It shows at once, and counts as one step when people are `done`. Throws what the block says about a wrong value. */
export function changeBlock(session: Session, id: string, change: (kept: Kept) => Change, done = true): void | Promise<void> {
  const { doc } = session.editor;
  const { el } = findElement(doc, id)!;
  // A block can take a while. Only the last change counts then.
  const mine = ++turn;
  return after(redraw(session, el, session.frameOf(id, doc)!, change(keptOf(el)!)), (command) => {
    if (command && mine === turn) session.change([command], done);
  });
}

/** What makes the outline of an element. All other keys are its look, and stay when it gets another shape. */
const OUTLINE = new Set(["type", "x", "y", "w", "h", "width", "height", "cx", "cy", "r", "r2", "rx", "ry", "points", "d", "radius", "radii", "corner_radius", "fill_rule", "meta", "name"]);

/** Another shape in the same place, with the same size and colours. */
export function reshaped(session: Session, id: string, block: Block): Command[] {
  const { doc } = session.editor;
  const { el, parent, index } = findElement(doc, id)!;
  const { x, y, w, h } = session.frameOf(id, doc)!;
  const fill = readHex(String(el.fill ?? ""));
  const made = drawBlock(session, block, { w, h }, { data: block.data ?? {}, look: { ...lookOf(doc), ...(fill ? { accent: fill } : {}) } });
  if (!made || made instanceof Promise) return [];
  const look = Object.fromEntries(Object.entries(el).filter(([key]) => !OUTLINE.has(key)));
  return [{ op: "restore", items: [{ page: session.pageOf(id, doc), parent: parent?.id ?? null, index, element: { ...moved(made, x, y), ...look, id, ...nameFor(session, block, made) } }] }];
}

/** The shape that an element has, as far as it says so itself. */
export function shapeOf(session: Session, el: Element): Block | undefined {
  const own = el.type === "rect" ? (number(el.radius) || el.radii ? "round-rect" : "rect") : ["ellipse", "circle"].includes(el.type) ? "circle" : keptOf(el)?.block ?? null;
  const named = el.name && SHAPES.find(({ name }) => session.t(name) === el.name);
  return named || SHAPES.find(({ id }) => id === own) || (el.type === "star" ? SHAPES.find(({ id }) => id === (number(el.points, 5) === 5 ? "star" : `star-${el.points}`)) : undefined);
}

const seen = new WeakMap<Element, Set<keyof Look>>();
/** The parts of the look that a block draws with. Only these stand in the right panel. */
export function looksOf(session: Session, el: Element): Set<keyof Look> {
  const known = seen.get(el);
  if (known) return known;
  const { data, look } = keptOf(el)!;
  const block = blockOf(session, el)!;
  const { w, h } = session.frameOf(el.id!) ?? { w: 100, h: 100 };
  const used = new Set<keyof Look>();
  const watched = new Proxy(look, { get: (all, key) => { used.add(key as keyof Look); return all[key as keyof Look]; } });
  // Only the reading counts here. A block that cannot draw itself says so in its form.
  (async () => block.make(data, { w, h: block.size.h ? h : 0, look: watched, measure: () => ({ w: 10, h: 10 }), session }))().catch(() => {});
  seen.set(el, used);
  return used;
}

/** Another colour for what stands out. A ground that was a light tint of it goes along. */
export const withAccent = (look: Look, accent: string): Partial<Look> => ({ accent, ...(look.soft === softOf(look.accent) && readHex(accent) ? { soft: softOf(accent) } : {}) });
/** The colour that people see first in a block: what stands out, or its words when nothing does. */
export const mainOf = (session: Session, el: Element): "accent" | "ink" => (looksOf(session, el).has("accent") ? "accent" : "ink");
/** The commands that give a block another colour. A block that has to wait for something keeps its colour in a group of others. */
export function recoloured(session: Session, el: Element, color: string): Command[] {
  const { doc } = session.editor;
  const { el: own } = findElement(doc, el.id!)!;
  const command = redraw(session, own, session.frameOf(el.id!, doc)!, { look: mainOf(session, own) === "ink" ? { ink: color } : withAccent(keptOf(own)!.look, color) });
  return command && !(command instanceof Promise) ? [command] : [];
}
