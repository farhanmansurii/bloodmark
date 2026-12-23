/** How pages move to another place. Only after a pointer: what a key does is there at once. All places are read before anything moves, so the browser lays out the page only once. */

import { flushSync } from "react-dom";

const EASE = "cubic-bezier(0.23, 1, 0.32, 1)";
const isCalm = () => matchMedia("(prefers-reduced-motion: reduce)").matches;
export type Box = Pick<DOMRect, "left" | "top" | "bottom" | "width">;
type Move = { own: HTMLElement; from: Box | null; to: Box };

const seen = ({ top, bottom }: Box) => bottom > 0 && top < innerHeight;
export const boxOf = (own: HTMLElement): Box => own.getBoundingClientRect();

/** Lets things come from other places, where they can have another size. What was not in view only appears. */
export function come(moves: Move[]) {
  if (isCalm()) return;
  for (const { own, from, to } of moves) {
    if (!seen(to)) continue;
    if (!from || !seen(from)) own.animate([{ opacity: 0 }, {}], { duration: 160, easing: "ease" });
    else if (from.left !== to.left || from.top !== to.top || from.width !== to.width) own.animate([{ transformOrigin: "0 0", zIndex: 3, transform: `translate(${from.left - to.left}px, ${from.top - to.top}px) scale(${from.width / to.width})` }, { transformOrigin: "0 0", zIndex: 3, transform: "none" }], { duration: 190, easing: EASE });
  }
}

const picture = (tile: HTMLElement) => tile.querySelector<HTMLElement>(".ed-thumb")!;
/** The picture of a page comes from the hand to its own place. */
export const land = (tile: HTMLElement, from: Box) => come([{ own: picture(tile), from, to: boxOf(picture(tile)) }]);

/** Runs a change, then lets each tile slide from where it was. The pulled one comes from the hand. */
export function slide(list: HTMLElement, change: () => void, hand?: { id: string; from: Box }) {
  const tiles = () => [...list.querySelectorAll<HTMLElement>("[data-id]")];
  const before = new Map(tiles().map((tile) => [tile.dataset.id, boxOf(tile)]));
  flushSync(change);
  come(tiles().map((tile): Move => {
    if (tile.dataset.id === hand?.id) return { own: picture(tile), from: hand!.from, to: boxOf(picture(tile)) };
    return { own: tile, from: before.get(tile.dataset.id) ?? null, to: boxOf(tile) };
  }));
}
