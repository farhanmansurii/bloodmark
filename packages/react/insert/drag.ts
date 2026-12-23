/** A drag from the panel to a page. On its way a picture in the real size follows the pointer. Over a page it is the element itself, with the lines that help. */

import { paintPage } from "@bloodmark/core";
import type { Element } from "@bloodmark/editor";
import type { Block } from "../blocks.ts";
import { lineUp } from "../canvas/smart.ts";
import { around, corners, meets } from "../geometry.ts";
import { neighbours, REACH, START } from "../gestures.ts";
import type { Session } from "../session.ts";
import { keep, madeOf } from "./put.ts";
import { moved } from "./make.ts";
import { sketchOf } from "./Picture.tsx";

type Spot = Pick<PointerEvent, "clientX" | "clientY" | "metaKey" | "ctrlKey">;

/** The picture that hangs on the pointer. `share` is the point of it that people hold. */
function ghostOf(session: Session, tile: HTMLElement, sketch: NonNullable<ReturnType<typeof sketchOf>>, share: { x: number; y: number }) {
  const { ink, drawn } = sketch;
  const { scale } = session.desk.view.now;
  const [w, h] = [ink.w * scale, ink.h * scale];
  const small = tile.querySelector("canvas")!.getBoundingClientRect();
  const ghost = document.createElement("div");
  const picture = document.createElement("canvas");
  ghost.className = "ed-ghost";
  ghost.popover = "manual";
  ghost.append(picture);
  paintPage(picture, drawn.picture, 0, scale, devicePixelRatio, ink, false);
  Object.assign(picture.style, { width: `${w}px`, height: `${h}px`, transformOrigin: `${share.x * 100}% ${share.y * 100}%`, transform: `scale(${Math.min(1, small.width / w, Math.max(small.height, 8) / Math.max(h, 1))})` });
  tile.closest(".ed")!.append(ghost);
  ghost.showPopover();
  // It grows from its small picture to its real size, out of the point that people hold.
  void picture.offsetWidth;
  picture.style.transform = "";
  return {
    move: (x: number, y: number) => { ghost.style.transform = `translate(${x - share.x * w}px, ${y - share.y * h}px)`; },
    show: (on: boolean) => ghost.toggleAttribute("data-off", !on),
    remove() {
      ghost.setAttribute("data-leaving", "");
      setTimeout(() => ghost.remove(), 160);
    },
  };
}

/** A press without a drag stays a click. */
export function dragBlock(session: Session, block: Block, press: PointerEvent, tile: HTMLElement) {
  const stop = new AbortController();
  const on = { signal: stop.signal };
  const small = tile.querySelector("canvas")!.getBoundingClientRect();
  const part = (at: number, from: number, size: number) => Math.min(0.9, Math.max(0.1, (at - from) / (size || 1)));
  const share = { x: part(press.clientX, small.left, small.width), y: part(press.clientY, small.top, small.height) };
  let spot: Spot = press;
  let started = false;
  let frame = 0;
  let ghost: ReturnType<typeof ghostOf> | null = null;
  let made: { el: Element; ink: { x: number; y: number }; box: ReturnType<typeof around> } | null = null;
  /** Where it lies now. Null beside the pages. */
  let place: { element: Element; page: number } | null = null;

  function start() {
    started = true;
    (tile.closest("[popover]") as HTMLElement | null)?.hidePopover();
    tile.closest(".ed")!.setAttribute("data-pulling", "");
    void Promise.resolve(madeOf(session, block)).then((el) => {
      const sketch = el && !stop.signal.aborted && sketchOf(session, [el]);
      if (!sketch) return;
      const own = sketch.drawn.frames.get("0")!;
      made = { el, ink: { x: sketch.ink.x + share.x * sketch.ink.w, y: sketch.ink.y + share.y * sketch.ink.h }, box: around(corners(own, own.m)) };
      ghost = ghostOf(session, tile, sketch, share);
      step();
    });
    const push = () => {
      frame = requestAnimationFrame(push);
      if (place && session.desk.push(spot.clientX, spot.clientY)) step();
    };
    push();
  }
  function step() {
    if (!made || !ghost) return;
    const { desk } = session;
    const { el, ink, box } = made;
    ghost.move(spot.clientX, spot.clientY);
    const { page, ...at } = desk.spot(spot.clientX, spot.clientY);
    const by = { x: at.x - ink.x, y: at.y - ink.y };
    const there = { ...box, x: box.x + by.x, y: box.y + by.y };
    const paper = session.sizeOf(session.now.doc.pages[page]);
    const isOver = desk.under(spot.clientX, spot.clientY) && meets({ ...there, w: Math.max(1, there.w), h: Math.max(1, there.h) }, { x: 0, y: 0, ...paper });
    ghost.show(!isOver);
    if (!isOver) {
      if (place) session.cancel();
      place = null;
      return;
    }
    const near = spot.metaKey || spot.ctrlKey ? null : lineUp(there, neighbours(session, page, []), REACH / desk.view.now.scale);
    place = { page, element: moved(el, by.x + (near?.x ?? 0), by.y + (near?.y ?? 0)) };
    session.preview([{ op: "add", page, element: place.element }]);
    session.store.set({ acting: "move", selection: [el.id!], guides: (near?.lines ?? []).map((line) => ({ ...line, page })) });
  }
  function finish(keeps: boolean) {
    stop.abort();
    cancelAnimationFrame(frame);
    if (!started) return;
    tile.closest(".ed")!.removeAttribute("data-pulling");
    ghost?.remove();
    if (!place) return;
    if (!keeps) return session.cancel();
    session.desk.focus();
    keep(session, block, place.element, place.page, true);
  }
  addEventListener("pointermove", (event) => {
    if (event.pointerId !== press.pointerId) return;
    spot = event;
    if (!started && Math.hypot(event.clientX - press.clientX, event.clientY - press.clientY) < START) return;
    if (!started) start();
    step();
  }, on);
  addEventListener("pointerup", (event) => { if (event.pointerId === press.pointerId) finish(true); }, on);
  addEventListener("pointercancel", (event) => { if (event.pointerId === press.pointerId) finish(false); }, on);
  const key = (event: KeyboardEvent) => {
    if (event.key === "Escape" && event.type === "keydown") {
      if (!started) return;
      event.preventDefault();
      event.stopPropagation();
      return finish(false);
    }
    const { clientX, clientY } = spot;
    spot = { clientX, clientY, metaKey: event.metaKey, ctrlKey: event.ctrlKey };
    if (started) step();
  };
  addEventListener("keydown", key, { ...on, capture: true });
  addEventListener("keyup", key, { ...on, capture: true });
}
