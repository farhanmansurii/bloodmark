/** Small pictures of blocks. The same engine and the same painter draw them as the pages, so a picture is what people get. */

import { memo, useLayoutEffect, useRef, useSyncExternalStore } from "react";
import { paintPage } from "@bloodmark/core";
import type { Element } from "@bloodmark/editor";
import type { Block, Data } from "../blocks.ts";
import { kidsOf } from "../draw.ts";
import { number, union, type Rect } from "../geometry.ts";
import { useNow, useSession, type Session } from "../session.ts";
import { onPanel } from "./look.ts";
import { after } from "./make.ts";

/** Ink and ground of the panels as numbers, for a canvas. */
type Ground = { ink: string; sheet: string };
let ground: Ground | null = null;
const watchers = new Set<() => void>();
/** The colours of the panels change with the window and with the switch for light and dark. */
function watchGround(watcher: () => void) {
  const change = () => { ground = null; watcher(); };
  const dark = matchMedia("(prefers-color-scheme: dark)");
  const root = new MutationObserver(change);
  watchers.add(watcher);
  dark.addEventListener("change", change);
  root.observe(document.documentElement, { attributes: true, subtree: false });
  root.observe(document.body, { attributes: true, subtree: false });
  return () => { watchers.delete(watcher); dark.removeEventListener("change", change); root.disconnect(); };
}
function readGround(): Ground {
  if (ground) return ground;
  const probe = document.createElement("i");
  probe.style.cssText = "position:absolute;visibility:hidden;color:var(--ink);background-color:var(--sheet)";
  (document.querySelector(".ed") ?? document.body).append(probe);
  const { color, backgroundColor } = getComputedStyle(probe);
  const dot = document.createElement("canvas").getContext("2d", { willReadFrequently: true })!;
  const hexOf = (css: string) => {
    dot.fillStyle = css;
    dot.fillRect(0, 0, 1, 1);
    return `#${[...dot.getImageData(0, 0, 1, 1).data.slice(0, 3)].map((part) => part.toString(16).padStart(2, "0")).join("")}`;
  };
  ground = { ink: hexOf(color), sheet: hexOf(backgroundColor) };
  probe.remove();
  return ground;
}
export const useGround = () => useSyncExternalStore(watchGround, readGround);

/** Pictures are drawn a few at a time, so that the panel opens at once and a drag never waits for them. */
const waiting = new Set<() => void>();
let running = 0;
function run() {
  const start = performance.now();
  for (const job of waiting) {
    waiting.delete(job);
    job();
    if (performance.now() - start > 6) break;
  }
  running = waiting.size ? requestAnimationFrame(run) : 0;
}
export function whenIdle(job: () => void): () => void {
  waiting.add(job);
  running ||= requestAnimationFrame(run);
  return () => waiting.delete(job);
}

/** What an element covers with ink, half of its line included. */
function inkOf(frame: Rect, el: Element): Rect {
  const line = (one: Element): number => Math.max(one.stroke && one.stroke !== "none" ? number(one.stroke_width, 1) / 2 : one.type === "line" ? number(one.stroke_width, 1) / 2 : 0, ...kidsOf(one).map(line));
  const tip = (one: Element): number => Math.max(one.start || one.end ? 2 + 2 * number(one.stroke_width, 1) : 0, ...kidsOf(one).map(tip));
  const by = Math.max(line(el), tip(el));
  return { x: frame.x - by, y: frame.y - by, w: frame.w + 2 * by, h: frame.h + 2 * by };
}
/** Elements ready to be painted on a small canvas, with the box that their ink covers. */
export function sketchOf(session: Session, elements: Element[]) {
  const drawn = session.sketch(elements);
  if (!drawn || !elements.length) return null;
  return { drawn, ink: union(elements.map((el, i) => { const { ink } = drawn.frames.get(`${i}`)!; return inkOf(ink, el); })) };
}

/** The elements of a block in the size and the colours of its picture. */
export function pictureOf(session: Session, block: Block, colours: Ground, more?: Data): Element[] | Promise<Element[]> {
  const { w, h, data } = { ...block.size, ...block.picture };
  const look = onPanel(session.lookNow(), colours.ink, colours.sheet, block.group);
  const measure = (el: Element) => { const { ink } = sketchOf(session, [el])!; return { w: ink.w, h: ink.h }; };
  return after(block.make({ ...block.data, ...data, ...more }, { w, h: h ?? 0, look, measure, session }), (made) => (Array.isArray(made) ? made : [made]));
}

/** Words of a specimen are a bit larger than in print, as the panel is further away than paper. */
const REAL = 1.2;

/**
 * The small picture of a block, at most `w` x `h` pixels. It has the look of the open document.
 * With `says` it is a specimen: a text block in its real size at the left, which says these words.
 */
export const BlockPicture = memo(function BlockPicture({ block, w = 40, h = 28, says }: { block: Block; w?: number; h?: number; says?: string }) {
  const session = useSession();
  const canvas = useRef<HTMLCanvasElement>(null);
  const colours = useGround();
  const ready = useNow((s) => s.ready);
  const photos = useNow((s) => s.photos);
  const look = useNow(() => session.lookNow());
  useLayoutEffect(() => {
    if (!ready) return;
    let late = false;
    const paint = (elements: Element[]) => {
      const sketch = late ? null : sketchOf(session, elements);
      if (!sketch) return;
      const { ink, drawn } = sketch;
      const scale = Math.min(w / ink.w, h / ink.h, says ? REAL : Infinity);
      const wide = w / scale, high = h / scale;
      const part = { x: says ? ink.x : ink.x + ink.w / 2 - wide / 2, y: ink.y + ink.h / 2 - high / 2, w: wide, h: high };
      paintPage(canvas.current!, drawn.picture, 0, scale, devicePixelRatio, part, false);
      canvas.current!.dataset.drawn = "";
    };
    const stop = whenIdle(() => void after(pictureOf(session, block, colours, says ? { text: says } : undefined), paint));
    return () => { late = true; stop(); };
  }, [ready, look, colours, block, w, h, says, photos]);
  return <canvas ref={canvas} className="ed-picture" width={w} height={h} style={{ width: w, height: h }} aria-hidden="true" />;
});
