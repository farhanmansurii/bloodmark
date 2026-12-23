/** Dragging pages. A picture of them hangs on the pointer, and a line shows where they land. */

import type { Rect } from "../geometry.ts";
import { land } from "./motion.ts";
import { gapAt } from "./order.ts";

/** A finger that stays this long wants the page. Before that it scrolls. */
const HOLD = 320;

type Pull = {
  list: HTMLElement;
  /** The pressed tile. */
  tile: HTMLElement;
  /** The tiles stand in rows. */
  across: boolean;
  /** The drag starts. Says which pages go along. */
  start: () => string[];
  show: (now: { ids: string[]; line: Rect | null } | null) => void;
  /** `from` is where the picture was when people let go. */
  drop: (ids: string[], gap: number, from: DOMRect) => void;
};

export function pull(press: PointerEvent, { list, tile, across, start, show, drop }: Pull) {
  const stop = new AbortController();
  const on = { signal: stop.signal };
  const isMouse = press.pointerType === "mouse";
  const view = list.closest<HTMLElement>(".ed-body, .ed-spread")!;
  const picture = tile.querySelector("canvas")!;
  /** The outer part follows the pointer, the inner one is a bit smaller, so the line stays in sight. */
  const ghost = document.createElement("div");
  const lift = document.createElement("div");
  let at = { x: press.clientX, y: press.clientY };
  let ids: string[] | null = null;
  let tiles: Rect[] = [];
  let gap: number | null = null;
  let shown = "";
  let frame = 0;
  const hold = isMouse ? 0 : window.setTimeout(() => begin(), HOLD);

  function begin() {
    ids = start();
    tiles = [...list.querySelectorAll<HTMLElement>("[data-id]")].map((one) => ({ x: one.offsetLeft, y: one.offsetTop, w: one.offsetWidth, h: one.offsetHeight }));
    const box = picture.getBoundingClientRect();
    const twin = picture.cloneNode() as HTMLCanvasElement;
    if (picture.width) twin.getContext("2d")!.drawImage(picture, 0, 0);
    Object.assign(ghost, { className: "ed-pulled", popover: "manual" });
    Object.assign(ghost.style, { left: `${box.left}px`, top: `${box.top}px` });
    lift.style.transformOrigin = `${press.clientX - box.left}px ${press.clientY - box.top}px`;
    if (ids.length > 1) lift.dataset.count = String(ids.length);
    lift.append(twin);
    ghost.append(lift);
    list.closest(".ed")!.append(ghost);
    ghost.showPopover();
    list.toggleAttribute("data-pulling", true);
    navigator.vibrate?.(8);
    move();
    scroll();
  }
  const move = () => { ghost.style.transform = `translate(${at.x - press.clientX}px, ${at.y - press.clientY}px)`; };
  function find() {
    const room = view.getBoundingClientRect();
    const start = list.getBoundingClientRect();
    // Far away from the pages people let go of the idea.
    const isNear = at.x > room.left - 60 && at.x < room.right + 60 && at.y > room.top - 60 && at.y < room.bottom + 60;
    const next = isNear ? gapAt(tiles, { x: at.x - start.left, y: at.y - start.top }, across) : null;
    const key = next ? `${next.gap} ${next.line.x} ${next.line.y}` : "none";
    if (key === shown) return;
    shown = key;
    gap = next?.gap ?? null;
    show({ ids: ids!, line: next?.line ?? null });
  }
  /** The pages scroll while the pointer is at their edge. */
  function scroll() {
    frame = requestAnimationFrame(scroll);
    const { top, bottom } = view.getBoundingClientRect();
    const by = at.y < top + 36 ? at.y - top - 36 : at.y > bottom - 36 ? at.y - bottom + 36 : 0;
    if (by) view.scrollBy({ top: Math.max(-14, Math.min(14, by / 4)) });
    find();
  }
  function end(keep: boolean) {
    stop.abort();
    clearTimeout(hold);
    cancelAnimationFrame(frame);
    if (!ids) return;
    list.removeAttribute("data-pulling");
    // The click that comes now belongs to the drag.
    const swallow = (event: Event) => { event.stopPropagation(); event.preventDefault(); };
    addEventListener("click", swallow, true);
    setTimeout(() => removeEventListener("click", swallow, true));
    const from = lift.firstElementChild!.getBoundingClientRect();
    if (keep && gap !== null) {
      ghost.remove();
      show(null);
      return drop(ids, gap, from);
    }
    ghost.remove();
    show(null);
    land(tile, from);
  }

  addEventListener("pointermove", (event) => {
    if (event.pointerId !== press.pointerId) return;
    at = { x: event.clientX, y: event.clientY };
    const far = Math.hypot(at.x - press.clientX, at.y - press.clientY);
    if (ids) move();
    else if (isMouse && far > 4) begin();
    else if (!isMouse && far > 10) end(false);
  }, on);
  addEventListener("pointerup", (event) => { if (event.pointerId === press.pointerId) end(true); }, on);
  addEventListener("pointercancel", (event) => { if (event.pointerId === press.pointerId) end(false); }, on);
  addEventListener("keydown", (event) => {
    if (event.key !== "Escape" || !ids) return;
    event.preventDefault();
    event.stopPropagation();
    end(false);
  }, { ...on, capture: true });
}
