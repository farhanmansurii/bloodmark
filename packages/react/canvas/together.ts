/** How several elements stand together: what "Tidy up" makes of them, and the space between them. */

import type { Command } from "@bloodmark/editor";
import type { Frame } from "../draw.ts";
import { around, corners, inverse, type Rect } from "../geometry.ts";
import { moveBy, sizeTo } from "../moves.ts";
import { boxOnPage } from "../session.ts";
import { gapOf, tidy, unitsOf, type Axis, type Order } from "./tidy.ts";

/** `units` are places in `frames`: an element with all that lies on it. Each one has a box, and a place in the order. */
export type Stand = { frames: Frame[]; units: number[][]; boxes: Rect[]; order: Order; /** Nothing is left to tidy. */ isTidy: boolean };

/** Null when they are far from a row, a column or a grid. */
export function standOf(frames: Frame[]): Stand | null {
  if (frames.length < 2) return null;
  const all = frames.map(boxOnPage);
  const units = unitsOf(all);
  const boxes = units.map(([i]) => all[i]);
  const [{ el }, ...others] = units.map(([i]) => frames[i]);
  // Shapes that people drew by eye. Words and photos keep the size that they need.
  const isDrawn = others.length > 1 && ["rect", "ellipse", "circle"].includes(el.type) && [el, ...others.map((one) => one.el)].every((one) => one.type === el.type && !one.transform && !one.matrix);
  const order = tidy(boxes, isDrawn);
  return order && { frames, units, boxes, order, isTidy: order.to.every((to, i) => (["x", "y", "w", "h"] as const).every((key) => Math.abs(to[key] - boxes[i][key]) < 0.05)) };
}

/** Brings each one to its box. What lies on it goes along. */
function bring({ frames, units, boxes }: Stand, to: Rect[]): Command[] {
  return units.flatMap((unit, u) => {
    const [from, next] = [boxes[u], to[u]];
    const [host, ...rest] = unit.map((i) => frames[i]);
    const isSame = Math.abs(from.w - next.w) < 0.01 && Math.abs(from.h - next.h) < 0.01;
    return [...(isSame ? [] : sizeTo(host, around(corners(next, inverse(host.m))))), ...moveBy(isSame ? [host, ...rest] : rest, next.x - from.x, next.y - from.y)];
  });
}
export const tidied = (stand: Stand) => bring(stand, stand.order.to);

/** Gives all columns or rows the same new space. The first one stays. */
export function spaced(stand: Stand, axis: Axis, gap: number): Command[] {
  const tracks = stand.order[axis];
  const to = stand.boxes.map((box) => ({ ...box }));
  tracks.forEach(({ has }, i) => { for (const one of has) to[one][axis] += i * (gap - gapOf(tracks)!); });
  return bring(stand, to);
}
