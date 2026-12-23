/** The desk under the pages: it places them, and moves them for scroll, zoom and a pinch. */

import { between, type Point, type Rect } from "./geometry.ts";
import { Store } from "./store.ts";

type Size = { w: number; h: number };
/** A point of a page. What lies beside the page keeps its distance in pixels. */
type Anchor = { page: number; x: number; y: number; dx: number; dy: number };
export type Fit = "page" | "width";
export type View = {
  /** CSS pixels per point. It changes with every frame of a pinch. */
  scale: number;
  /** The scale of the paint on the pages. It follows `scale` when the pages come to rest. */
  painted: number;
  /** Counts up each time the pages come to rest. */
  rest: number;
  /** How the scale follows the window. */
  fit: Fit | null;
  /** The page in front, and the first and the last page that need paint. */
  page: number;
  first: number;
  last: number;
  /** A page lies under the strip with the name. */
  under: boolean;
};

/** CSS pixels per point at 100%. */
export const FULL = 96 / 72;
export const A4: Size = { w: 595.28, h: 841.89 };
const STEPS = [25, 33, 50, 67, 80, 100, 125, 150, 200, 300, 400];
const LEAST = 0.25 * FULL;
const MOST = 4 * FULL;
/** So far people turn the wheel past the smallest size before all pages come into view. */
const FAR = 60;
/** The strip with the name of the file. The pages scroll under it. */
export const HEAD = 52;
/** The dock with the tools, and the space around it. */
export const FOOT = 66;
/** The space around the pages: for the rulers on the left and above, and for the tools at the foot. */
const WIDE = { side: 44, top: 68, gap: 60, bottom: 72 };
const NARROW = { side: 16, top: 64, gap: 48, bottom: 76 };
const phone = "(max-width: 759.98px)";
const calm = "(prefers-reduced-motion: reduce)";

export class Desk {
  view = new Store<View>({ scale: 1, painted: 1, rest: 0, fit: matchMedia(phone).matches ? "width" : "page", page: 0, first: 0, last: 0, under: false });
  #scroller: HTMLElement;
  /** Holds the size of the desk, so the scroll range stays while a pinch pulls the pages past the edge. */
  #space: HTMLElement;
  #desk: HTMLElement;
  #sizes: Size[] = [A4];
  #ids: string[] = [];
  #room: Size = { w: 0, h: 0 };
  #places: Rect[] = [];
  #resting = 0;
  /** The page that people went to or work on. It stays in front until they scroll, also when it is too short to reach the top. */
  #meant: number | null = null;
  /** The desk scrolls by itself right now. */
  #gliding = false;
  #past = 0;
  /** People go further away than the smallest size. */
  far = () => {};
  #lastTouch = 0;
  /** The last thing that people did came from the pointer, not from a key. Then a soft motion helps the eye. */
  byHand = true;
  /** The point of the page that stays under the fingers. */
  #held: (Point & { anchor: Anchor; scale: number }) | null = null;
  #fingers = false;
  #release = () => {};

  get #edges() { return matchMedia(phone).matches ? NARROW : WIDE; }

  #lay(scale: number) {
    const { side, top, gap, bottom } = this.#edges;
    // Whole device pixels, or the browser blurs the canvas.
    const snap = (value: number) => Math.round(value * devicePixelRatio) / devicePixelRatio;
    const w = Math.max(this.#room.w, snap(Math.max(...this.#sizes.map((size) => size.w)) * scale) + 2 * side);
    const h = this.#sizes.reduce((sum, size) => sum + snap(size.h * scale), top + gap * (this.#sizes.length - 1) + bottom);
    let y = top + snap(Math.max(0, this.#room.h - h) / 2);
    this.#places = this.#sizes.map((size) => {
      const place = { x: snap((w - size.w * scale) / 2), y, w: snap(size.w * scale), h: snap(size.h * scale) };
      y += place.h + gap;
      return place;
    });
    this.#space.style.width = `${w}px`;
    this.#space.style.height = `${Math.max(this.#room.h, h)}px`;
    this.#places.forEach((place, i) => {
      const paper = this.#desk.children[i] as HTMLElement | undefined;
      if (paper) Object.assign(paper.style, { left: `${place.x}px`, top: `${place.y}px`, width: `${place.w}px`, height: `${place.h}px` });
    });
  }

  #anchorOn(at: Point): Anchor {
    const [x, y] = [this.#scroller.scrollLeft + at.x, this.#scroller.scrollTop + at.y];
    const below = this.#places.findIndex((place, i) => y < (place.y + place.h + (this.#places[i + 1]?.y ?? Infinity)) / 2);
    const page = below < 0 ? this.#places.length - 1 : below;
    const place = this.#places[page];
    const inX = between(x - place.x, 0, place.w);
    const inY = between(y - place.y, 0, place.h);
    const { scale } = this.view.now;
    return { page, x: inX / scale, y: inY / scale, dx: x - place.x - inX, dy: y - place.y - inY };
  }

  /** Changes the size of the pages while one point stays where it is. `loose` lets the pages leave the edge under the fingers. */
  #move(scale: number, anchor: Anchor, at: Point, loose = 0) {
    this.#lay(scale);
    const place = this.#places[anchor.page];
    const left = place.x + anchor.x * scale + anchor.dx - at.x;
    const top = place.y + anchor.y * scale + anchor.dy - at.y;
    this.#gliding = true;
    this.#scroller.scrollTo({ left, top, behavior: "instant" });
    this.#desk.style.transform = loose ? `translate(${(this.#scroller.scrollLeft - left) * loose}px, ${(this.#scroller.scrollTop - top) * loose}px)` : "";
    this.view.set({ scale });
    this.#watch();
  }

  /** Finds the pages near the view. When nothing moves any more, the pages get sharp paint. */
  #watch = () => {
    const top = this.#scroller.scrollTop;
    const { h } = this.#room;
    const near = (place: Rect) => place.y < top + 2 * h && place.y + place.h > top - h;
    const end = top > 0 && top >= this.#space.offsetHeight - h - 2;
    const front = this.#places.findIndex((place) => place.y + place.h > top + h * 0.4);
    this.view.set({
      first: Math.max(0, this.#places.findIndex(near)), last: Math.max(0, this.#places.findLastIndex(near)),
      page: this.#meant ?? (end || front < 0 ? this.#places.length - 1 : front),
      under: this.#places.some((place) => place.y < top + HEAD && place.y + place.h > top),
    });
    clearTimeout(this.#resting);
    this.#resting = window.setTimeout(this.#rest, 140);
  };
  #rest = () => {
    if (this.#fingers) return;
    this.#held = null;
    this.#gliding = false;
    this.view.set({ painted: this.view.now.scale, rest: this.view.now.rest + 1 });
  };

  #scaleFor(fit: Fit | null): number {
    if (!fit) return this.view.now.scale;
    const { side, top, bottom } = this.#edges;
    const width = (this.#room.w - 2 * side) / Math.max(...this.#sizes.map((size) => size.w));
    const height = (this.#room.h - top - bottom) / (this.#sizes[this.view.now.page] ?? this.#sizes[0]).h;
    return between(fit === "page" ? Math.min(width, height) : width, LEAST, MOST);
  }

  /** The window or a panel changed. The top of the view stays in place. */
  #fitRoom = () => {
    const next = { w: this.#scroller.clientWidth, h: this.#scroller.clientHeight };
    if (!next.w || (next.w === this.#room.w && next.h === this.#room.h)) return;
    const first = !this.#room.w;
    const { page } = this.view.now;
    const anchor = first ? null : this.#anchorOn({ x: this.#room.w / 2, y: HEAD });
    this.#room = next;
    const scale = this.#scaleFor(this.view.now.fit);
    if (anchor) {
      this.#move(scale, anchor, { x: next.w / 2, y: HEAD });
      if (this.view.now.fit === "page") this.toPage(page);
      return;
    }
    this.#lay(scale);
    this.view.set({ scale, painted: scale });
    this.#watch();
  };

  setPages(pages: (Size & { id: string })[]) {
    const { page } = this.view.now;
    const [id, before] = [this.#ids[page], this.#places[page]];
    const isOther = !pages.some((one) => this.#ids.includes(one.id));
    this.#sizes = pages;
    this.#ids = pages.map((one) => one.id);
    const now = this.#ids.indexOf(id);
    if (this.#meant !== null) this.#meant = now < 0 ? null : now;
    if (!this.#room.w) return;
    if (now >= 0) this.view.set({ page: now });
    const scale = this.#scaleFor(this.view.now.fit);
    this.#lay(scale);
    this.view.set({ scale });
    if (isOther) this.#scroller.scrollTo({ top: 0, behavior: "instant" });
    // The page in front stays where it is when others come, go or move.
    if (before && now >= 0 && this.#places[now].y !== before.y) {
      this.#gliding = true;
      this.#scroller.scrollBy({ top: this.#places[now].y - before.y, behavior: "instant" });
    }
    this.#watch();
  }

  /** A share of 100%, or a size that follows the window. */
  zoomTo(size: number | Fit) {
    this.#release();
    const fit = typeof size === "number" ? null : size;
    const { page } = this.view.now;
    const middle = { x: this.#room.w / 2, y: this.#room.h / 2 };
    this.#move(typeof size === "number" ? between(size * FULL, LEAST, MOST) : this.#scaleFor(fit), this.#anchorOn(middle), middle);
    this.view.set({ fit });
    this.#rest();
    if (fit === "page") this.toPage(page);
  }
  /** Goes to 100% at a place, and from 100% back to the whole page. */
  zoomAt(clientX: number, clientY: number) {
    const isFull = Math.abs(this.view.now.scale / FULL - 1) < 0.005;
    this.#grip(this.#inView(clientX, clientY));
    this.view.set({ fit: isFull ? "page" : null });
    this.#settle(isFull ? this.#scaleFor("page") : FULL);
  }
  zoomStep(way: 1 | -1) {
    const now = (this.view.now.scale / FULL) * 100;
    const next = way > 0 ? STEPS.find((step) => step > now + 0.5) : STEPS.findLast((step) => step < now - 0.5);
    if (next) this.zoomTo(next / 100);
    else if (way < 0) this.far();
  }

  #glide(left: number, top: number, motion = true) {
    // Move only for a hand, and only when it helps to see where the page went.
    const soft = motion && !matchMedia(calm).matches && performance.now() - this.#lastTouch < 600 && Math.abs(top - this.#scroller.scrollTop) < this.#room.h * 2;
    this.#gliding = true;
    this.#scroller.scrollTo({ left, top, behavior: soft ? "smooth" : "instant" });
    this.#watch();
  }
  /** Makes this the page in front, without a scroll. */
  mean(page: number) {
    this.#meant = page;
    this.view.set({ page });
  }
  toPage(page: number, motion = true) {
    const to = between(page, 0, this.#places.length - 1);
    if (!this.#places[to]) return;
    this.mean(to);
    this.#glide(this.#scroller.scrollLeft, this.#places[to].y - this.#edges.top, motion);
  }
  /** Where the view stands, to come back to it with `goTo`. */
  get place() { return { left: this.#scroller.scrollLeft, top: this.#scroller.scrollTop }; }
  goTo({ left, top }: { left: number; top: number }) { this.#scroller.scrollTo({ left, top, behavior: "instant" }); }
  /** Scrolls only when the box is not in view. */
  reveal(page: number, box: Rect) {
    const place = this.#places[page];
    if (!place) return;
    this.mean(page);
    const { scale } = this.view.now;
    const { scrollLeft: left, scrollTop: top } = this.#scroller;
    const { w, h } = this.#room;
    const [x, y] = [place.x + box.x * scale, place.y + box.y * scale];
    const edge = 16;
    const wide = x >= left && x + box.w * scale <= left + w;
    const high = y >= top + HEAD + edge && y + box.h * scale <= top + h - this.#edges.bottom + edge;
    if (wide && high) return;
    const middle = (at: number, size: number, room: number) => at - Math.max(edge, (room - size) / 2);
    this.#glide(wide ? left : middle(x, box.w * scale, w), high ? top : middle(y, box.h * scale, h - HEAD) - HEAD);
  }

  /** A point of the window, counted from where the pages start. A scrollbar can take room on the left too. */
  #inView(clientX: number, clientY: number): Point {
    const start = this.#space.getBoundingClientRect();
    return { x: clientX - start.left - this.#scroller.scrollLeft, y: clientY - start.top - this.#scroller.scrollTop };
  }
  /** Where a point of the window lies on a page, in points. Without `page` it is the nearest one. */
  spot(clientX: number, clientY: number, page?: number): Point & { page: number } {
    const at = this.#inView(clientX, clientY);
    const near = page ?? this.#anchorOn(at).page;
    const place = this.#places[near];
    const { scale } = this.view.now;
    return { page: near, x: (at.x + this.#scroller.scrollLeft - place.x) / scale, y: (at.y + this.#scroller.scrollTop - place.y) / scale };
  }
  /** A box of a page, in the window. */
  inWindow(page: number, { x, y, w, h }: Rect): Rect {
    const start = this.#space.getBoundingClientRect();
    const place = this.#places[page];
    const { scale } = this.view.now;
    return { x: start.left + place.x + x * scale, y: start.top + place.y + y * scale, w: w * scale, h: h * scale };
  }
  /** What people see between the strip and the dock, in pixels from the corner of a page. */
  sight(page: number): Rect {
    const { x, y } = this.#places[page];
    const { scrollLeft, scrollTop } = this.#scroller;
    return { x: scrollLeft - x, y: scrollTop + HEAD - y, w: this.#room.w, h: this.#room.h - HEAD - FOOT };
  }
  /** The middle of the view on a page, in points. */
  middle(page: number): Point {
    const view = this.#scroller.getBoundingClientRect();
    return this.spot(view.left + view.width / 2, view.top + view.height / 2, page);
  }
  /** The part of a page that people see, in points. Without a size when the page is out of view. */
  seen(page: number): Rect {
    const view = this.#scroller.getBoundingClientRect();
    const { w, h } = this.#sizes[page];
    const from = this.spot(view.left, view.top + HEAD, page);
    const to = this.spot(view.right, view.bottom - FOOT, page);
    const [x, y] = [between(from.x, 0, w), between(from.y, 0, h)];
    return { x, y, w: between(to.x, x, w) - x, h: between(to.y, y, h) - y };
  }
  /** Is a point of the window over the desk, and not over a panel? */
  under(clientX: number, clientY: number): boolean {
    const view = this.#scroller.getBoundingClientRect();
    return clientX > view.left && clientX < view.right && clientY > view.top && clientY < view.bottom;
  }
  /** The keys go to the pages. */
  focus() {
    this.#scroller.focus({ preventScroll: true });
  }
  /** Moves the view while a drag is at its edge. Returns true when it moved. */
  push(clientX: number, clientY: number): boolean {
    const view = this.#scroller.getBoundingClientRect();
    const pull = (at: number, low: number, high: number) => (at < low + 28 ? at - low - 28 : at > high - 28 ? at - high + 28 : 0) / 3;
    const { scrollLeft, scrollTop } = this.#scroller;
    this.#scroller.scrollBy({ left: between(pull(clientX, view.left, view.right), -16, 16), top: between(pull(clientY, view.top + HEAD - 28, view.bottom), -16, 16), behavior: "instant" });
    return scrollLeft !== this.#scroller.scrollLeft || scrollTop !== this.#scroller.scrollTop;
  }

  /* The pinch */

  #grip(at: Point) {
    this.#release();
    this.#held = { ...at, anchor: this.#anchorOn(at), scale: this.view.now.scale };
  }
  #pinch(scale: number, at: Point) {
    this.view.set({ fit: null });
    // Beyond the smallest and the largest size the pages follow less and less.
    const end = between(scale, LEAST, MOST);
    this.#move(end * (scale / end) ** 0.3, this.#held!.anchor, at, 1);
    Object.assign(this.#held!, at);
  }
  /** Fingers left the glass. Pages that were pulled too far spring back. */
  #letGo() {
    this.#fingers = false;
    if (!this.#held) return;
    const { scale } = this.view.now;
    const end = between(scale, LEAST, MOST);
    if (scale < LEAST * 0.92) this.far();
    if (end === scale && !this.#desk.style.transform) this.#rest();
    else this.#settle(end);
  }
  /** Goes to a size like a spring, around the point that is held. */
  #settle(end: number) {
    const { anchor, x, y } = this.#held!;
    const { scale } = this.view.now;
    const start = performance.now();
    const step = (now: number) => {
      const t = Math.max(0, now - start) / 1000;
      const left = matchMedia(calm).matches ? 0 : (1 + 17 * t) * Math.exp(-17 * t);
      this.#move(end + (scale - end) * (left < 0.003 ? 0 : left), anchor, { x, y }, left < 0.003 ? 0 : left);
      if (left < 0.003) return this.#rest();
      frame = requestAnimationFrame(step);
    };
    let frame = requestAnimationFrame(step);
    this.#release = () => {
      cancelAnimationFrame(frame);
      this.#release = () => {};
      this.#desk.style.transform = "";
    };
  }

  attach(stage: HTMLElement): () => void {
    this.#scroller = stage;
    this.#space = stage.firstElementChild as HTMLElement;
    this.#desk = this.#space.firstElementChild as HTMLElement;
    this.#room = { w: 0, h: 0 };
    this.#fitRoom();

    /** A trackpad sends a pinch as wheel turns with ctrl. The number is the exact growth, so the pages follow the fingers. */
    const wheel = (event: WheelEvent) => {
      if (!event.ctrlKey && !event.metaKey) return;
      event.preventDefault();
      const at = this.#inView(event.clientX, event.clientY);
      if (!this.#held || Math.hypot(this.#held.x - at.x, this.#held.y - at.y) > 1) this.#grip(at);
      const turn = between(event.deltaMode ? event.deltaY * 16 : event.deltaY, -25, 25);
      this.#past = turn > 0 && this.view.now.scale <= LEAST ? this.#past + turn : 0;
      if (this.#past > FAR) {
        this.#past = 0;
        return this.far();
      }
      this.view.set({ fit: null });
      this.#move(between(this.view.now.scale * Math.exp(-turn / 100), LEAST, MOST), this.#held!.anchor, at);
    };
    let span = 0;
    const touch = (event: TouchEvent) => {
      const [a, b] = [...event.touches].filter((finger) => stage.contains(finger.target as Node));
      if (!b) {
        if (this.#fingers) this.#letGo();
        return;
      }
      if (event.cancelable) event.preventDefault();
      const at = this.#inView((a.clientX + b.clientX) / 2, (a.clientY + b.clientY) / 2);
      const now = Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY);
      if (event.type === "touchmove" && this.#fingers) return this.#pinch((this.#held!.scale * now) / span, at);
      this.#fingers = true;
      span = now;
      this.#grip(at);
    };
    /** Safari on a Mac has its own events for a trackpad pinch. */
    const gesture = (event: Event) => {
      event.preventDefault();
      if (this.#fingers) return;
      const { scale, clientX, clientY } = event as Event & { scale: number; clientX: number; clientY: number };
      if (event.type === "gesturestart") this.#grip(this.#inView(clientX, clientY));
      else if (event.type === "gestureend") this.#letGo();
      else if (this.#held) this.#pinch(this.#held.scale * scale, this.#inView(clientX, clientY));
    };
    const press = () => { this.#lastTouch = performance.now(); this.byHand = true; };
    /** People scroll, so the page in front is the one that they see. */
    const scroll = () => {
      if (!this.#gliding) this.#meant = null;
      this.#watch();
    };
    const own = () => { this.#gliding = false; };

    const size = new ResizeObserver(this.#fitRoom);
    size.observe(stage);
    const stop = new AbortController();
    const active = { passive: false, signal: stop.signal };
    stage.addEventListener("scroll", scroll, { passive: true, signal: stop.signal });
    for (const name of ["wheel", "touchmove"]) stage.addEventListener(name, own, { passive: true, signal: stop.signal });
    stage.addEventListener("wheel", wheel, active);
    for (const name of ["touchstart", "touchmove", "touchend", "touchcancel"] as const) stage.addEventListener(name, touch, active);
    for (const name of ["gesturestart", "gesturechange", "gestureend"]) stage.addEventListener(name, gesture, active);
    addEventListener("pointerdown", press, { capture: true, signal: stop.signal });
    addEventListener("keydown", () => { this.byHand = false; }, { capture: true, signal: stop.signal });
    return () => {
      size.disconnect();
      stop.abort();
      clearTimeout(this.#resting);
      this.#release();
    };
  }
}
