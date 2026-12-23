/** The desk under the pages: it places them, and moves them for scroll, zoom and a pinch. There is one desk, and the stage hands it its element. */

import type { Box } from "@bloodmark/core";
import { anchorAt, arrange, between, pointOf, type Anchor, type Edges, type Place, type Size } from "./layout";
import { spring } from "./spring";
import { calm, look, phone, show, type View } from "./view";

type Point = { x: number; y: number };

/** CSS pixels per point at 100%. */
export const FULL = 96 / 72;
export const A4: Size = { w: 595.28, h: 841.89 };
const STEPS = [25, 33, 50, 67, 80, 100, 125, 150, 200, 300, 400];
const LEAST = 0.25 * FULL;
const MOST = 4 * FULL;
/** The strip with the name of the file. The pages scroll under it. */
const STRIP = 52;
/** The foot has room for the notice and the zoom. The gap is so high that a page at its place has nothing of the page before under the strip. */
const WIDE: Edges = { side: 44, top: STRIP + 12, gap: 96, bottom: 44 };
/** How far the number of a page reaches below it */
const NUMBER = 28;
const NARROW: Edges = { side: 16, top: 22, gap: 48, bottom: 64 };

let scroller: HTMLElement;
/** Holds the size of the desk, so that the scroll range does not change while a pinch pulls the pages past the edge. */
let space: HTMLElement;
let desk: HTMLElement;
let sizes: Size[] = [A4];
let room: Size = { w: 0, h: 0 };
/** How much of the room the panel covers on a phone. */
let covered = 0;
let places: Place[] = [];
let lastTouch = 0;
let resting = 0;
/** Zoom by hand: the point of the page that stays under the pointer or between the fingers. */
let held: (Point & { anchor: Anchor; scale: number }) | null = null;
let fingers = false;
/** How far the hand pulls the pages past the edge of the desk. They slide back when it lets go. */
let pull: Point = { x: 0, y: 0 };
/** Stops the pages while they slide back or fly to another size. */
let slide: (() => void) | null = null;
/** The size at the end of a flight. The next step counts from there. */
let goal: number | null = null;
/** The size before a double-click. The next one goes back to it. */
let before: View["fit"] | number = null;

const edges = (): Edges => (phone.matches ? NARROW : room.w < 560 ? { ...WIDE, side: 26 } : WIDE);
const open = () => room.h - covered;
/** Move only for a hand. What someone does with the keyboard is there at once. */
export const byHand = () => performance.now() - lastTouch < 600;

function planFor(scale: number) {
  const { side, top, gap, bottom } = edges();
  // On a phone the first page stays at the top, or it would jump each time the panel moves.
  return arrange(sizes, scale, phone.matches ? { w: room.w, h: 0 } : room, { side, top, gap, bottom: bottom + covered }, devicePixelRatio);
}
function lay(scale: number) {
  const plan = planFor(scale);
  places = plan.places;
  space.style.width = `${plan.w}px`;
  space.style.height = `${plan.h}px`;
  places.forEach((place, i) => {
    const { style } = desk.children[i] as HTMLElement;
    style.left = `${place.x}px`;
    style.top = `${place.y}px`;
    style.width = `${place.w}px`;
    style.height = `${place.h}px`;
  });
}

/** Changes the size of the pages while one point stays where it is. With `loose` it stays there even past the edge of the desk. */
function move(scale: number, anchor: Anchor, at: Point, loose = 0) {
  lay(scale);
  const point = pointOf(anchor, places, scale);
  const left = point.x - at.x;
  const top = point.y - at.y;
  scroller.scrollTo({ left, top, behavior: "instant" });
  pull = { x: (scroller.scrollLeft - left) * loose, y: (scroller.scrollTop - top) * loose };
  desk.style.transform = pull.x || pull.y ? `translate(${pull.x}px, ${pull.y}px)` : "";
  show({ scale });
  watch();
}

/** A place in the window, seen from the corner of the view. The scrollbar has room on both sides, so the view does not start at the edge of the element. */
function pointIn(clientX: number, clientY: number): Point {
  const box = space.getBoundingClientRect();
  return { x: clientX - box.left - scroller.scrollLeft, y: clientY - box.top - scroller.scrollTop };
}
const anchorOn = (at: Point) => anchorAt(places, look().scale, scroller.scrollLeft + at.x - pull.x, scroller.scrollTop + at.y - pull.y);

/** Finds the pages near the view. When nothing moves any more, the pages get sharp paint. */
function watch() {
  const top = scroller.scrollTop;
  const near = (place: Place) => place.y < top + 2 * room.h && place.y + place.h > top - room.h;
  const end = top > 0 && top >= space.offsetHeight - room.h - 2;
  const front = places.findIndex((place) => place.y + place.h > top + room.h * 0.3);
  show({ moving: true, first: Math.max(0, places.findIndex(near)), last: Math.max(0, places.findLastIndex(near)), page: end || front < 0 ? places.length - 1 : front, under: places.some(({ y, h }) => y < top + STRIP - 4 && y + h + NUMBER > top) });
  clearTimeout(resting);
  resting = window.setTimeout(rest, 140);
}
function rest() {
  clearTimeout(resting);
  if (fingers || slide) return;
  if (held && (pull.x || pull.y)) return letGo();
  held = null;
  show({ painted: look().scale, rest: look().rest + 1, moving: false });
}

/** At the start the whole page is in view. On a phone it would be too small to read, so there it is as wide as the screen. */
export const fitNow = (fit: View["fit"]) => (fit === "auto" ? (phone.matches ? "width" : "page") : fit);

function scaleFor(fit: View["fit"]): number {
  if (!fit) return look().scale;
  const { side, top, bottom } = edges();
  const width = (room.w - 2 * side) / Math.max(...sizes.map((size) => size.w));
  const height = (open() - top - bottom) / Math.max(...sizes.map((size) => size.h));
  return between(fitNow(fit) === "page" ? Math.min(width, height) : width, LEAST, MOST);
}

/** The window or the panel changed. The top of the view stays in place. */
function fitRoom() {
  // With the scrollbar at the foot. It comes and goes during a zoom, and that must not stop the zoom.
  const next = { w: scroller.clientWidth, h: scroller.offsetHeight };
  const first = !room.w;
  if (next.w === room.w && next.h === room.h) return;
  catchPages();
  const anchor = first ? null : anchorOn({ x: room.w / 2, y: 0 });
  // The keyboard of a phone takes room, and that is no reason to make the page small.
  const keep = phone.matches && next.w === room.w;
  room = next;
  show({ open: open() });
  const scale = keep ? look().scale : scaleFor(look().fit);
  if (anchor) return move(scale, anchor, { x: room.w / 2, y: 0 });
  lay(scale);
  show({ scale, painted: scale });
  watch();
}

export function setPages(next: Size[]) {
  sizes = next;
  const scale = scaleFor(look().fit);
  lay(scale);
  if (scale !== look().scale) show({ scale, painted: scale });
  watch();
}

/** On a phone the panel covers the foot of the desk. The pages get that much more room to scroll. */
export function cover(pixels: number) {
  if (pixels === covered) return;
  covered = pixels;
  if (space) lay(look().scale);
  show({ open: open() });
}
/** The panel moves down: the end of the last page stays at its edge. */
export function uncover(pixels: number) {
  const last = places.at(-1);
  if (last) scroller.scrollTop = Math.min(scroller.scrollTop, last.y + last.h + edges().bottom + pixels - room.h);
}

/** Goes to another size. The point `at` stays under the pointer, but a page that fits in the view goes to its own place. */
function fly(fit: View["fit"], scale: number, at: Point) {
  catchPages();
  held = null;
  const anchor = anchorOn(at);
  const from = look().scale;
  let to = at;
  if (fitNow(fit) === "page") {
    const plan = planFor(scale);
    const { x, y } = pointOf(anchor, plan.places, scale);
    to = { x: x - (plan.w - room.w) / 2, y: y - between(plan.places[anchor.page].y - edges().top, 0, plan.h - room.h) };
  }
  show({ fit });
  const step = (part: number) => move(from * (scale / from) ** part, anchor, { x: at.x + (to.x - at.x) * part, y: at.y + (to.y - at.y) * part });
  if (!byHand()) {
    step(1);
    return rest();
  }
  goal = scale;
  slide = spring(300, 0, 0, (left) => step(1 - left / 300), () => {
    catchPages();
    rest();
  });
}
/** A share of 100%, or a size that follows the window. */
export function zoomTo(size: number | NonNullable<View["fit"]>) {
  before = null;
  const middle = { x: room.w / 2, y: (edges().top + open() - edges().bottom) / 2 };
  if (typeof size === "number") fly(null, between(size * FULL, LEAST, MOST), middle);
  else fly(size, scaleFor(size), middle);
}
export function zoomStep(way: 1 | -1) {
  const now = ((goal ?? look().scale) / FULL) * 100;
  const next = way > 0 ? STEPS.find((step) => step > now + 0.5) : STEPS.findLast((step) => step < now - 0.5);
  if (next) zoomTo(next / 100);
}
/** Closer to one place of the paper, or out again from a large size. The next time it goes back. */
export function zoomHere(clientX: number, clientY: number) {
  const at = pointIn(clientX, clientY);
  const { fit, scale } = look();
  const to = before ?? (scale < FULL * 0.95 ? FULL : "auto");
  before = before === null ? fit ?? scale : null;
  if (typeof to === "number") fly(null, to, at);
  else fly(to, scaleFor(to), at);
}

/** Other work starts at the top of its first page. */
export function startOver() {
  catchPages();
  before = null;
  const scale = scaleFor("auto");
  lay(scale);
  scroller.scrollTo({ left: 0, top: 0, behavior: "instant" });
  show({ fit: "auto", scale, painted: scale });
  watch();
}

function glide(left: number, top: number) {
  catchPages();
  pull = { x: 0, y: 0 };
  desk.style.transform = "";
  // Only when it helps to see where the page went.
  const soft = !calm.matches && byHand() && Math.abs(top - scroller.scrollTop) < room.h * 2;
  scroller.scrollTo({ left, top, behavior: soft ? "smooth" : "instant" });
}
export function goToPage(page: number) {
  const place = places[between(page, 0, places.length - 1)];
  glide(scroller.scrollLeft, place.y - edges().top);
}

/** The part of the desk that a person can see. */
export function seen() {
  const { scrollLeft: left, scrollTop: top } = scroller;
  return { left, top: phone.matches ? top : top + STRIP, right: left + room.w, bottom: top + open() };
}
/** Where a printed box lies on the desk. */
export function boxOnDesk(page: number, box: Box): Place {
  const { scale } = look();
  const place = places[page];
  return { x: place.x + box.x * scale, y: place.y + box.y * scale, w: box.w * scale, h: box.h * scale };
}
/** Scrolls only when the box is not in view. */
export function reveal(page: number, box: Box) {
  if (!places[page]) return;
  const { x, y, w, h } = boxOnDesk(page, box);
  const { left, top, right, bottom } = seen();
  const edge = 16;
  const wide = x >= left && x + w <= right;
  const high = y >= top + edge && y + h <= bottom - edge;
  if (wide && high) return;
  const middle = (at: number, size: number, from: number, to: number) => at - Math.max(edge, (to - from - size) / 2);
  glide(wide ? left : middle(x, w, left, right), high ? top : middle(y, h, top, bottom));
}

/** The box under a pointer, and the point of the page: the top one, and a small one before the group around it. */
export function boxAt(boxes: Box[][], clientX: number, clientY: number, reach: number): { page: number; box: Box; x: number; y: number } | null {
  const { page, ...point } = anchorOn(pointIn(clientX, clientY));
  const { scale } = look();
  if (Math.abs(point.dx) + Math.abs(point.dy) > 0) return null;
  const { w, h } = sizes[page];
  const slack = reach / scale;
  const inside = (from: number, size: number, most: number) => Math.max(0, Math.min(most, from + size) - Math.max(0, from));
  const under = (boxes[page] ?? []).filter((box) => {
    const more = (size: number) => Math.max(0, slack - size / 2);
    // A background that fills the page is not what someone points at.
    return inside(box.x, box.w, w) * inside(box.y, box.h, h) < w * h * 0.9 && box.w + box.h > 0
      && point.x >= box.x - more(box.w) && point.x <= box.x + box.w + more(box.w) && point.y >= box.y - more(box.h) && point.y <= box.y + box.h + more(box.h);
  });
  const top = under.at(-1);
  const box = top && (under.findLast((inner) => inner.id.startsWith(`${top.id}.`)) ?? top);
  return box ? { page, box, x: point.x, y: point.y } : null;
}

/* The pinch */

/** Beyond the smallest and the largest size the pages follow less and less. */
function stretch(scale: number) {
  const end = between(scale, LEAST, MOST);
  return end * (scale / end) ** 0.3;
}
function catchPages() {
  slide?.();
  slide = goal = null;
}
function grip(at: Point) {
  catchPages();
  before = null;
  held = { ...at, anchor: anchorOn(at), scale: look().scale };
}
function pinch(scale: number, at: Point) {
  show({ fit: null });
  move(stretch(scale), held!.anchor, at, 1);
  Object.assign(held!, at);
}
function letGo() {
  fingers = false;
  if (!held) return;
  const { anchor, x, y } = held;
  const { scale } = look();
  const end = between(scale, LEAST, MOST);
  if (end === scale && !pull.x && !pull.y) return rest();
  slide = spring(300, 0, 0, (left) => move(end + ((scale - end) * left) / 300, anchor, { x, y }, left / 300), () => {
    slide = null;
    rest();
  });
}

export function attach(stage: HTMLElement): () => void {
  scroller = stage;
  space = stage.firstElementChild as HTMLElement;
  desk = space.firstElementChild as HTMLElement;
  room = { w: 0, h: 0 };
  fitRoom();

  /** A trackpad sends a pinch as wheel turns with ctrl. The number is the exact growth, so the pages follow the fingers. */
  function wheel(event: WheelEvent) {
    if (!event.ctrlKey && !event.metaKey) return;
    event.preventDefault();
    const at = pointIn(event.clientX, event.clientY);
    if (!held || slide || Math.hypot(held.x - at.x, held.y - at.y) > 1) grip(at);
    const turn = between(event.deltaMode ? event.deltaY * 16 : event.deltaY, -25, 25);
    show({ fit: null });
    move(between(look().scale * Math.exp(-turn / 100), LEAST, MOST), held!.anchor, at, 1);
  }
  let span = 0;
  function touch(event: TouchEvent) {
    const [a, b] = [...event.touches].filter((finger) => scroller.contains(finger.target as Node));
    if (!b) {
      if (fingers) letGo();
      return;
    }
    if (event.cancelable) event.preventDefault();
    const at = pointIn((a.clientX + b.clientX) / 2, (a.clientY + b.clientY) / 2);
    const now = Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY);
    if (event.type === "touchmove" && fingers) return pinch((held!.scale * now) / span, at);
    fingers = true;
    span = now;
    grip(at);
  }
  /** Safari on a Mac has its own events for a trackpad pinch. */
  function gesture(event: Event) {
    event.preventDefault();
    const { scale, clientX, clientY } = event as Event & { scale: number; clientX: number; clientY: number };
    if (event.type === "gesturestart" && !fingers) grip(pointIn(clientX, clientY));
    else if (event.type === "gesturechange" && !fingers && held) pinch(held.scale * scale, pointIn(clientX, clientY));
    else if (event.type === "gestureend" && !fingers) letGo();
  }
  const press = () => { lastTouch = performance.now(); };

  const size = new ResizeObserver(fitRoom);
  size.observe(scroller);
  const active = { passive: false };
  scroller.addEventListener("scroll", watch, { passive: true });
  scroller.addEventListener("wheel", wheel, active);
  for (const name of ["touchstart", "touchmove", "touchend", "touchcancel"] as const) scroller.addEventListener(name, touch, active);
  for (const name of ["gesturestart", "gesturechange", "gestureend"]) scroller.addEventListener(name, gesture, active);
  addEventListener("pointerdown", press, true);
  return () => {
    size.disconnect();
    clearTimeout(resting);
    removeEventListener("pointerdown", press, true);
  };
}
