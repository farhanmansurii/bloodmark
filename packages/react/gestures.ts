/** What a pointer does on the pages: select, move, resize, turn, draw, and mark an area. */

import { newId, type Command, type Element, type Place } from "@bloodmark/editor";
import { isGroup } from "./draw.ts";
import { angleOf, around, between, center, inside, inverse, map, meets, MM, number, pull, snap, STILL, type Handle, type Line, type Matrix, type Point, type Rect } from "./geometry.ts";
import { distances, lineUp, marginOf, type Around } from "./canvas/smart.ts";
import { changeBlock } from "./insert/change.ts";
import { blockOf, keptOf, setOf } from "./insert/make.ts";
import { spaced, standOf } from "./canvas/together.ts";
import { gapOf, type Axis } from "./canvas/tidy.ts";
import { endsOf, endsTo, gripOf, growText, growWords, moveBy, sizeAll, sizeTo, turnAll, turnOf, turnTo, wordsIn } from "./moves.ts";
import { boxAround, boxOnPage, type Guide, type Session, type State, type Tool } from "./session.ts";
import { cellAt, choose, extend, typeIn } from "./table/cells.ts";
import { fitLine, startPull } from "./table/pull.ts";
import { mod } from "./ui";

/** Where the pointer is, and which keys are down. A key can change a drag without a move. */
type Spot = Pick<PointerEvent, "clientX" | "clientY" | "shiftKey" | "altKey" | "metaKey" | "ctrlKey">;
export type Live = {
  acting: State["acting"];
  /** The commands for a place of the pointer. Null when the drag changes no element. */
  move: (spot: Spot) => { commands: Command[]; lines?: Line[]; acting?: State["acting"]; /** Stands at the pointer, such as an angle. */ tag?: string } | null;
  /** After a press without a drag. */
  click?: () => void;
  /** After the drag was kept. */
  done?: () => void;
  /** After it was taken back, or came to nothing. */
  stop?: () => void;
  /** Takes the commands instead of a run. */
  keep?: (commands: Command[]) => void;
  /** Nothing moves under the pointer, so the bar beside the selection stays. */
  still?: boolean;
};

/** Pixels before a press becomes a drag. */
export const START = 3;
/** Pixels at which a box jumps to a line. */
export const REACH = 6;

/** Runs a drag from the press to the end. Escape takes it back. */
function follow(session: Session, page: number, press: PointerEvent, live: Live) {
  const stop = new AbortController();
  const on = { signal: stop.signal };
  let spot: Spot = press;
  let started = false;
  let frame = 0;
  let commands: Command[] = [];
  session.store.set({ held: !live.still });

  const step = () => {
    const next = live.move(spot);
    session.store.set({
      acting: next?.acting ?? live.acting, guides: (next?.lines ?? []).map((line) => ({ ...line, page })),
      tag: next?.tag ? { ...session.desk.spot(spot.clientX, spot.clientY, page), text: next.tag, finger: press.pointerType === "touch" } : null,
    });
    if (!next) return;
    // Something large, such as a long table, is only drawn again when it changes.
    if (next.commands === commands) return;
    commands = next.commands;
    session.preview(commands);
  };
  const push = () => {
    frame = requestAnimationFrame(push);
    if (session.desk.push(spot.clientX, spot.clientY)) step();
  };
  const finish = (keep: boolean) => {
    stop.abort();
    cancelAnimationFrame(frame);
    session.store.set({ held: false });
    // A long press opened the menu, and that is all it does.
    if (!started) return keep && !session.now.menu ? live.click?.() : undefined;
    if (!keep || !commands.length) {
      session.cancel();
      return live.stop?.();
    }
    if (live.keep) return live.keep(commands);
    if (session.run(commands)) live.done?.();
    else live.stop?.();
  };
  addEventListener("pointermove", (event) => {
    if (event.pointerId !== press.pointerId || session.now.menu) return;
    spot = event;
    if (!started && Math.hypot(event.clientX - press.clientX, event.clientY - press.clientY) < START) return;
    if (!started) push();
    started = true;
    step();
  }, on);
  addEventListener("pointerup", (event) => { if (event.pointerId === press.pointerId) finish(true); }, on);
  addEventListener("pointercancel", (event) => { if (event.pointerId === press.pointerId) finish(false); }, on);
  const key = (event: KeyboardEvent) => {
    if (event.key === "Escape" && event.type === "keydown") {
      event.preventDefault();
      event.stopPropagation();
      return finish(false);
    }
    const { shiftKey, altKey, metaKey, ctrlKey } = event;
    spot = { clientX: spot.clientX, clientY: spot.clientY, shiftKey, altKey, metaKey, ctrlKey };
    if (started) step();
  };
  addEventListener("keydown", key, { ...on, capture: true });
  addEventListener("keyup", key, { ...on, capture: true });
}

/** What a drag can line up with: the page and its margins, and what lies beside the moving elements. */
export function neighbours(session: Session, page: number, moving: string[]): Around {
  const { doc } = session.editor;
  const { frames, w, h } = session.page(page, doc)!;
  const group = frames.get(moving[0])?.group ?? null;
  const others = [...frames.values()].filter((frame) => frame.group === group && !frame.hidden && !moving.includes(frame.el.id!));
  const space = marginOf(doc.pages.flatMap((one) => one.elements.map((el) => number(el.x, number(el.x1)))), { w, h });
  return { page: { x: 0, y: 0, w, h }, margin: { x: space, y: space, w: w - 2 * space, h: h - 2 * space }, others: others.map(boxOnPage) };
}
/** For one point, such as the end of a line. */
const linesOf = ({ page, margin, others }: Around) => [page, margin, ...others];

/** The box after a pull at a handle, on the lines and with the sizes that it comes close to. `m` brings it to the page. */
function settled(box: Rect, handle: Handle, dx: number, dy: number, keep: boolean, least: number, beside: Around | null, reach: number, m: Matrix = STILL): { to: Rect; lines?: Line[] } {
  const own = { x: handle.includes("w") ? [0] : handle.includes("e") ? [1] : [], y: handle.includes("n") ? [0] : handle.includes("s") ? [1] : [] };
  const to = pull(box, handle, dx, dy, keep, least);
  if (!beside) return { to };
  const find = (one: Rect, far: number) => lineUp(around([map(m, one), map(m, { x: one.x + one.w, y: one.y + one.h })]), beside, far, { how: "size", own });
  const near = find(to, reach);
  const [x, y] = [near.x / m[0], near.y / m[3]];
  if (!keep) return { to: pull(box, handle, dx + x, dy + y, false, least), lines: near.lines };
  // With its proportions kept only one side can stop where it should: the nearer one.
  const isMet = (axis: "x" | "y") => near.lines.some((line) => (line.axis === axis) !== Boolean(line.gap));
  if (!isMet("x") && !isMet("y")) return { to };
  const axis = isMet("x") && (!isMet("y") || Math.abs(x) <= Math.abs(y)) ? "x" : "y";
  const [across, down] = [own.x[0] ? 1 : -1, own.y[0] ? 1 : -1];
  const grow = axis === "x" ? (to.w + across * x) / box.w : (to.h + down * y) / box.h;
  const done = pull(box, handle, (grow - 1) * box.w * across, (grow - 1) * box.h * down, true, least);
  return { to: done, lines: find(done, 0.02).lines };
}

function startMove(session: Session, page: number, from: Point, click?: () => void): Live {
  const ids = session.now.selection;
  const frames = session.savedFrames(ids);
  const box = boxAround(frames);
  const beside = neighbours(session, page, ids);
  // A copy lines up with its original too.
  const all = { ...beside, others: [...beside.others, ...frames.map(boxOnPage)] };
  const { scale } = session.desk.view.now;
  const order = session.inOrder().map((id) => frames.find((frame) => frame.el.id === id)!);
  // With Alt the originals stay and copies move.
  let twins: Place[] | null = null;
  let copies = false;
  return {
    acting: "move", click,
    done: () => { if (copies) session.select(twins!.map((twin) => twin.element.id!)); },
    move(spot) {
      const at = session.desk.spot(spot.clientX, spot.clientY, page);
      let [dx, dy] = [at.x - from.x, at.y - from.y];
      const flat = Math.abs(dx) > Math.abs(dy);
      if (spot.shiftKey) [dx, dy] = flat ? [dx, 0] : [0, dy];
      const free = spot.metaKey || spot.ctrlKey;
      const own = { x: spot.shiftKey && !flat ? [] : [0, 0.5, 1], y: spot.shiftKey && flat ? [] : [0, 0.5, 1] };
      const near = free ? null : lineUp({ ...box, x: box.x + dx, y: box.y + dy }, spot.altKey ? all : beside, REACH / scale, { own });
      const [x, y] = [dx + (near?.x ?? 0), dy + (near?.y ?? 0)];
      copies = spot.altKey;
      if (copies) twins ??= session.twins();
      session.store.set({ selection: copies ? twins!.map((twin) => twin.element.id!) : ids });
      if (!copies) return { commands: moveBy(frames, x, y), lines: near?.lines };
      const moved = order.map((frame, i) => ({ ...frame, el: twins![i].element }));
      return { commands: [{ op: "restore", items: twins! }, ...moveBy(moved, x, y)], lines: near?.lines, acting: "copy" };
    },
  };
}

function startSize(session: Session, page: number, from: Point, handle: Handle): Live {
  const id = session.now.selection[0];
  const [frame] = session.savedFrames([id]);
  const { el } = frame;
  const { box, m } = gripOf(frame);
  const back = inverse(m);
  const start = map(back, from);
  const upright = Math.abs(m[1]) < 1e-6 && m[0] > 0;
  const beside = upright ? neighbours(session, page, [id]) : null;
  const { scale } = session.desk.view.now;
  // The letters of a group grow with a corner, and the photo in a stretched image would lose its shape. So there the corners keep it.
  const words = handle.length === 2 && wordsIn([el]).length > 0;
  const whole = handle.length === 2 && ((el.type === "image" && (el.fit ?? "fill") === "fill") || el.type === "qr" || Boolean(blockOf(session, el)?.keepRatio));
  return {
    acting: "size",
    move(spot) {
      const at = map(back, session.desk.spot(spot.clientX, spot.clientY, page));
      const keep = words || spot.shiftKey !== whole;
      const least = words || el.type === "text" || el.type === "table" ? 12 : 0;
      const { to, lines } = settled(box, handle, at.x - start.x, at.y - start.y, keep, least, spot.metaKey || spot.ctrlKey ? null : beside, REACH / scale, m);
      return { commands: [...sizeTo(frame, to), ...(words ? growWords([el], to.w / box.w) : [])], lines };
    },
  };
}

/** A corner of a text. The letters grow along the line from one corner to the other. */
function startGrow(session: Session, page: number, from: Point, handle: Handle): Live {
  const [frame] = session.savedFrames(session.now.selection.slice(0, 1));
  const back = inverse(frame.m);
  const start = map(back, from);
  const [across, down] = [handle.includes("e") ? frame.w : -frame.w, handle.includes("s") ? frame.h : -frame.h];
  return {
    acting: "size",
    move(spot) {
      const at = map(back, session.desk.spot(spot.clientX, spot.clientY, page));
      return { commands: growText(frame, handle, 1 + ((at.x - start.x) * across + (at.y - start.y) * down) / (across ** 2 + down ** 2)) };
    },
  };
}

/** The frame around several elements. */
function startSizeAll(session: Session, page: number, from: Point, handle: Handle): Live {
  const ids = session.now.selection;
  const frames = session.savedFrames(ids);
  const box = boxAround(frames);
  const beside = neighbours(session, page, ids);
  const { scale } = session.desk.view.now;
  const words = handle.length === 2 && wordsIn(frames.map((frame) => frame.el)).length > 0;
  return {
    acting: "size",
    move(spot) {
      const at = session.desk.spot(spot.clientX, spot.clientY, page);
      const { to, lines } = settled(box, handle, at.x - from.x, at.y - from.y, words || spot.shiftKey, 12, spot.metaKey || spot.ctrlKey ? null : beside, REACH / scale);
      return { commands: sizeAll(frames, box, to, words), lines };
    },
  };
}

/** Moves one end of a line. */
function startEnd(session: Session, page: number, end: 1 | 2): Live {
  const [frame] = session.savedFrames(session.now.selection.slice(0, 1));
  const { el, m } = frame;
  const others = linesOf(neighbours(session, page, [el.id!]));
  const { scale } = session.desk.view.now;
  const ends = endsOf(el);
  const fixed = map(m, ends[2 - end]);
  return {
    acting: "size",
    move(spot) {
      const at = session.desk.spot(spot.clientX, spot.clientY, page);
      const near = spot.metaKey || spot.ctrlKey || spot.shiftKey ? null : snap({ x: at.x, y: at.y, w: 0, h: 0 }, [...others, { ...fixed, w: 0, h: 0 }], REACH / scale, { x: [0], y: [0] });
      const to = map(inverse(m), spot.shiftKey ? inSteps(fixed, at) : { x: at.x + (near?.x ?? 0), y: at.y + (near?.y ?? 0) });
      return { commands: [endsTo(el, end === 1 ? [to, ends[1]] : [ends[0], to])], lines: near?.lines };
    },
  };
}
/** A line that goes flat, straight up or halfway between. */
function inSteps(from: Point, to: Point): Point {
  const angle = (Math.round(Math.atan2(to.y - from.y, to.x - from.x) / (Math.PI / 4)) * Math.PI) / 4;
  const length = Math.hypot(to.x - from.x, to.y - from.y);
  return { x: from.x + Math.cos(angle) * length, y: from.y + Math.sin(angle) * length };
}

function startTurn(session: Session, page: number, from: Point): Live {
  const frames = session.savedFrames();
  const [frame] = frames;
  const alone = frames.length === 1;
  const middle = alone ? map(frame.m, center(frame)) : center(boxAround(frames));
  const angle = (at: Point) => (Math.atan2(at.y - middle.y, at.x - middle.x) * 180) / Math.PI;
  // Several count from where they stand now. In a turned group the angle of the group is already there.
  const start = alone ? turnOf(frame.el) : 0;
  const outer = alone ? angleOf(frame.up) : 0;
  const first = angle(from);
  return {
    acting: "turn",
    move(spot) {
      const free = start + outer + angle(session.desk.spot(spot.clientX, spot.clientY, page)) - first;
      const step = spot.shiftKey ? 15 : 90;
      const near = Math.round(free / step) * step;
      const snaps = spot.shiftKey || (Math.abs(free - near) < 3 && !spot.metaKey && !spot.ctrlKey);
      const to = snaps ? near : Math.round(free);
      return { commands: alone ? turnTo(frame, to - outer) : turnAll(frames, middle, to), tag: `${to - 360 * Math.round(to / 360)}°` };
    },
  };
}

/** Pulls one space of a row, a column or a grid, and all follow. The first one stays, and the pulled space goes with the pointer. */
function startSpace(session: Session, page: number, from: Point, axis: Axis, index: number): Live {
  const stand = standOf(session.savedFrames())!;
  const { scale } = session.desk.view.now;
  const tracks = stand.order[axis];
  const gaps = tracks.length - 1;
  const [now, across] = [gapOf(tracks)!, gapOf(stand.order[axis === "x" ? "y" : "x"])];
  const all = linesOf(neighbours(session, page, session.now.selection));
  const taken = tracks.reduce((sum, { size }) => sum + size, tracks[0].at);
  // It stops at the space of the other direction, and where the last one meets a line.
  const stops = [...(across === null ? [] : [across]), ...all.flatMap((box) => [box[axis], box[axis] + box[axis === "x" ? "w" : "h"]]).map((line) => (line - taken) / gaps)].filter((gap) => gap >= 0);
  return {
    acting: "space",
    move(spot) {
      const free = now + (session.desk.spot(spot.clientX, spot.clientY, page)[axis] - from[axis]) / (index + 0.5);
      const far = (gap: number) => Math.abs(gap - free) * (index + 0.5);
      const [near] = spot.metaKey || spot.ctrlKey ? [] : stops.filter((gap) => far(gap) < REACH / scale).sort((a, b) => far(a) - far(b));
      const grain = (spot.shiftKey ? 1 : 0.1) * MM;
      return { commands: spaced(stand, axis, Math.max(0, near ?? Math.round(free / grain) * grain)) };
    },
  };
}

/** Marks an area and selects what it touches. */
function startMarquee(session: Session, page: number, from: Point, add: string[], click: () => void): Live {
  // What stands on every page is not part of this one.
  const frames = [...session.page(page)!.frames.values()].filter((frame) => frame.group === null && !frame.every && !frame.hidden && frame.el.selectable !== false);
  return {
    acting: "pick", click,
    move(spot) {
      const at = session.desk.spot(spot.clientX, spot.clientY, page);
      const area = around([from, at]);
      // An element that the area starts in is a background, not something to pick.
      const found = frames.filter((frame) => meets(area, { ...frame.ink, w: frame.ink.w || 1, h: frame.ink.h || 1 }) && !meets({ ...from, w: 0.01, h: 0.01 }, frame.ink)).map((frame) => frame.el.id!);
      session.select([...new Set([...add, ...found])]);
      session.store.set({ marquee: { ...area, page } });
      return null;
    },
  };
}

/* The cells of a table */

/** The cell of the selected table under the pointer. */
function cellUnder(session: Session, page: number, spot: { clientX: number; clientY: number }) {
  const frame = session.frameOf(session.now.selection[0]);
  return frame && cellAt(session, frame, session.desk.spot(spot.clientX, spot.clientY, page));
}
/** A click on a star of a rating or a day of a calendar sets this value. */
function setUnder(session: Session, page: number, at: Point, slack: number): boolean {
  const leaf = session.leafAt(page, at.x, at.y, slack);
  const set = leaf && setOf(session.elements([leaf])[0]);
  if (set) void changeBlock(session, session.now.selection[0], () => ({ data: set }));
  return Boolean(set);
}
/** In a table with a chosen cell, a press chooses another one, and a drag all cells between. */
function startCells(session: Session, page: number, event: PointerEvent): Live {
  const at = cellUnder(session, page, event)!;
  if (event.shiftKey) extend(session, at);
  else choose(session, at);
  return { acting: null, still: true, move(spot) { extend(session, cellUnder(session, page, spot)!); return null; } };
}

/* Drawing something new */

const GREY = "#d5dae1";
export const INK = "#1f2933";
const NORMAL: Record<Exclude<Tool, "select" | "image" | "text">, { w: number; h: number }> = {
  rect: { w: 160, h: 100 }, ellipse: { w: 120, h: 120 }, line: { w: 160, h: 0 }, star: { w: 90, h: 90 }, triangle: { w: 120, h: 104 }, curve: { w: 160, h: 60 },
};

/** A new element in a box. `from` and `to` are the two ends that people drew. */
export function made(tool: Tool, id: string, { x, y, w, h }: Rect, from: Point, to: Point, look: Element | undefined): Element {
  const fix = (value: number) => Math.round(value * 100) / 100;
  const box = { x: fix(x), y: fix(y), w: fix(w), h: fix(h) };
  if (tool === "text") {
    const { font = "Helvetica", font_size = 12, color = INK } = (look ?? {}) as Partial<Element>;
    return { type: "text", id, x: box.x, y: box.y, ...(w > 12 ? { max_width: box.w } : {}), text: "", font, font_size, color };
  }
  if (tool === "ellipse") return { type: "ellipse", id, ...box, fill: GREY };
  if (tool === "line") return { type: "line", id, x1: fix(from.x), y1: fix(from.y), x2: fix(to.x), y2: fix(to.y), stroke: INK, stroke_width: 1 };
  if (tool === "star") return { type: "star", id, cx: fix(x + w / 2), cy: fix(y + h / 2), r: fix(Math.max(4, Math.max(w, h) / 2)), points: 5, fill: GREY };
  if (tool === "triangle") return { type: "polygon", id, points: [[fix(x + w / 2), box.y], [fix(x + w), fix(y + h)], [box.x, fix(y + h)]], fill: GREY };
  if (tool === "curve") return { type: "path", id, d: `M ${box.x} ${fix(y + h)} C ${fix(x + w / 3)} ${fix(y - h / 3)}, ${fix(x + (w * 2) / 3)} ${fix(y + h * 1.3)}, ${fix(x + w)} ${box.y}`, fill: "none", stroke: INK, stroke_width: 1.5 };
  return { type: "rect", id, ...box, fill: GREY };
}

/** The text that is most common in the document. A new text copies its look. */
export function commonText(session: Session): Element | undefined {
  const count = new Map<string, { el: Element; n: number }>();
  const visit = (list: Element[]) => list.forEach((el) => {
    if (isGroup(el)) return visit(el.elements as Element[]);
    if (el.type !== "text" || !readable(el.color)) return;
    const key = `${el.font} ${el.font_size} ${el.color}`;
    const known = count.get(key);
    if (known) known.n += String(el.text ?? "").length;
    else count.set(key, { el, n: String(el.text ?? "").length });
  });
  session.editor.doc.pages.forEach((page) => visit(page.elements));
  return [...count.values()].sort((a, b) => b.n - a.n)[0]?.el;
}
/** White text from a dark header would not show on the paper. */
const readable = (color: unknown) => color === undefined || (typeof color === "string" && /^#(?:[0-9a-b][0-9a-f]){3}$|^#[0-9a-b]{3}$/i.test(color));

function startDraw(session: Session, page: number, from: Point): Live {
  const tool = session.now.tool as Exclude<Tool, "select" | "image">;
  const id = newId(tool);
  const look = commonText(session);
  const beside = neighbours(session, page, []);
  const { scale } = session.desk.view.now;
  const add = (element: Element): Command[] => [{ op: "add", page, element }];
  const done = () => {
    session.store.set({ tool: "select" });
    session.select([id]);
  };
  return {
    acting: "draw", done,
    // A new text waits for its words. The text and its words are one step.
    keep: tool === "text" ? (commands) => session.type(id, null, commands) : undefined,
    move(spot) {
      let to: Point = session.desk.spot(spot.clientX, spot.clientY, page);
      // The end of a line also meets its start. All else is a box, which can become as wide or as high as another one.
      const near = spot.shiftKey || spot.metaKey || spot.ctrlKey ? null : tool === "line" ? snap({ ...to, w: 0, h: 0 }, [...linesOf(beside), { ...from, w: 0, h: 0 }], REACH / scale, { x: [0], y: [0] })
        : lineUp(around([from, to]), beside, REACH / scale, { how: "size", own: { x: [to.x < from.x ? 0 : 1], y: [to.y < from.y ? 0 : 1] } });
      if (near) to = { x: to.x + near.x, y: to.y + near.y };
      if (spot.shiftKey && tool === "line") to = inSteps(from, to);
      else if (spot.shiftKey) {
        const side = Math.max(Math.abs(to.x - from.x), Math.abs(to.y - from.y));
        to = { x: from.x + side * Math.sign(to.x - from.x || 1), y: from.y + side * Math.sign(to.y - from.y || 1) };
      }
      const box = around([from, to]);
      session.store.set({ selection: [id] });
      return { commands: add(made(tool, id, { ...box, w: Math.max(1, box.w), h: Math.max(1, box.h) }, from, to, look)), lines: near?.lines };
    },
    click() {
      // The first line of a new text goes through the point of the click.
      const { w, h } = tool === "text" ? { w: 0, h: number(look?.font_size, 12) * 1.2 } : NORMAL[tool];
      const size = session.sizeOf(session.now.doc.pages[page]);
      const start = { x: between(from.x - (tool === "line" ? 0 : w / 2), 0, size.w - w), y: between(from.y - h / 2, 0, size.h - h) };
      const commands = add(made(tool, id, { ...start, w, h }, start, { x: start.x + w, y: start.y + h }, look));
      if (tool === "text") session.type(id, null, commands);
      else if (session.run(commands)) done();
    },
  };
}

/** An element that fills the page lies there like the paper: people draw areas on it. */
function isBackground(session: Session, page: number, id: string): boolean {
  const { frames, w, h } = session.page(page)!;
  const frame = frames.get(id)!;
  return frame.w * frame.h > w * h * 0.9;
}

/** The name of a handle that stands around a table. */
const gripAt = ({ target }: { target?: EventTarget | null }) => (target as globalThis.Element | undefined)?.closest?.<HTMLElement>("[data-grip]")?.dataset.grip;

/** A press on the pages. Returns true when it belongs to the page and not to the browser. */
export function press(session: Session, event: PointerEvent): boolean {
  // On a Mac, a click with Ctrl is a right-click.
  if (event.button || (event.ctrlKey && mod === "⌘") || !event.isPrimary || !session.now.ready) return false;
  session.settle();
  session.leaves = false;
  const { page, ...from } = session.desk.spot(event.clientX, event.clientY);
  const run = (live: Live) => { follow(session, page, event, live); return true; };
  const { tool, selection } = session.now;
  const grip = gripAt(event);
  if (grip) {
    const own = session.pageOf(selection[0]);
    const live = startPull(session, own, event, grip, () => startMove(session, own, session.desk.spot(event.clientX, event.clientY, own)));
    if (live) follow(session, own, event, live);
    return true;
  }
  const handle = (event.target as globalThis.Element).closest<HTMLElement>("[data-handle]")?.dataset.handle;
  if (handle) {
    const own = session.pageOf(selection[0]);
    const spot = session.desk.spot(event.clientX, event.clientY, own);
    const letters = handle.length === 2 && session.elements(selection)[0].type === "text";
    const [, axis, index] = handle.split("-");
    const live = handle === "turn" ? startTurn(session, own, spot) : axis ? startSpace(session, own, spot, axis as Axis, Number(index)) : handle === "1" || handle === "2" ? startEnd(session, own, Number(handle) as 1 | 2)
      : (selection.length > 1 ? startSizeAll : letters ? startGrow : startSize)(session, own, spot, handle as Handle);
    follow(session, own, event, live);
    return true;
  }
  const size = session.sizeOf(session.now.doc.pages[page]);
  const onPaper = from.x >= 0 && from.y >= 0 && from.x <= size.w && from.y <= size.h;
  if (tool !== "select") return onPaper && run(startDraw(session, page, from));

  const touch = event.pointerType === "touch";
  const slack = (touch ? 12 : 4) / session.desk.view.now.scale;
  const id = session.at(page, from.x, from.y, slack, event.metaKey || event.ctrlKey);
  const mine = id !== null && selection.includes(id);
  if (mine && !touch && session.now.part) return run(startCells(session, page, event));
  const back = id !== null && isBackground(session, page, id);
  // The free space between several selected elements moves them too.
  const free = !mine && (id === null || back) && !event.shiftKey && selection.length > 1 && session.pageOf(selection[0]) === page && inside(boxAround(session.framesOf(selection)), from);
  // A finger that starts on something new may want to scroll. It selects with a tap.
  if (touch && !mine && !free) return false;
  if (event.shiftKey && id !== null && !back) {
    session.select([id], true);
    return true;
  }
  const pick = () => session.select(id ? [id] : []);
  if (!free && (id === null || (back && !mine))) return run(startMarquee(session, page, from, event.shiftKey ? selection : [], pick));
  if (!free && !mine) pick();
  /** A click on something that is selected means the part of it that lies there. */
  const click = !mine && !free ? undefined : () => {
    const cell = mine && selection.length === 1 && cellUnder(session, page, event);
    if (cell) choose(session, cell);
    else if (!mine || selection.length > 1 || !setUnder(session, page, from, slack)) pick();
  };
  if (session.isLocked()) return run({ acting: null, click, move: () => { session.refuses(); return null; } });
  return run(startMove(session, page, from, click));
}

/** A double click: type in a text, go into a group, or look at this place at 100%. */
export function twice(session: Session, event: { clientX: number; clientY: number; target?: EventTarget | null }) {
  if (session.now.tool !== "select" || !session.now.ready) return;
  const grip = gripAt(event);
  if (grip) return grip.startsWith("line") ? fitLine(session, Number(grip.split(" ")[2])) : undefined;
  const { page, x, y } = session.desk.spot(event.clientX, event.clientY);
  const slack = 4 / session.desk.view.now.scale;
  const id = session.at(page, x, y, slack, true);
  if (!id || isBackground(session, page, id)) return session.desk.zoomAt(event.clientX, event.clientY);
  if (session.now.selection.join() !== id) session.select([id]);
  const at = { x: event.clientX, y: event.clientY };
  const cell = cellUnder(session, page, event);
  if (cell) {
    choose(session, cell);
    typeIn(session, { point: at });
  } else if (session.elements([id])[0].type === "text" || keptOf(session.elements([id])[0])) session.inside(session.leafAt(page, x, y, slack), at);
}

/** A finger that rests on something opens its menu. */
export function rest(event: PointerEvent, open: () => void) {
  const stop = new AbortController();
  const timer = setTimeout(() => { stop.abort(); open(); }, 500);
  stop.signal.addEventListener("abort", () => clearTimeout(timer));
  const on = { capture: true, signal: stop.signal };
  addEventListener("pointermove", ({ pointerId, clientX, clientY }) => { if (pointerId === event.pointerId && Math.hypot(clientX - event.clientX, clientY - event.clientY) > 8) stop.abort(); }, on);
  for (const name of ["pointerup", "pointercancel", "pointerdown"]) addEventListener(name, () => stop.abort(), on);
}

/** A tap of a finger. */
export function tap(session: Session, clientX: number, clientY: number) {
  if (session.now.tool !== "select") return;
  const { page, x, y } = session.desk.spot(clientX, clientY);
  const id = session.at(page, x, y, 12 / session.desk.view.now.scale);
  const cell = id !== null && session.now.selection.join() === id && cellUnder(session, page, { clientX, clientY });
  if (!cell) return id !== null && session.now.selection.join() === id && setUnder(session, page, { x, y }, 12 / session.desk.view.now.scale) ? undefined : session.select(id ? [id] : []);
  const { part } = session.now;
  choose(session, cell);
  // The second tap on a cell opens it.
  if (part?.at.row === cell.row && part.at.col === cell.col) typeIn(session, { point: { x: clientX, y: clientY } });
}

export function point(session: Session, event: Spot & { target?: EventTarget | null }) {
  const { acting, tool, ready, selection } = session.now;
  if (acting || tool !== "select" || !ready) return;
  if (gripAt(event)) return session.hover();
  const { page, x, y } = session.desk.spot(event.clientX, event.clientY);
  const id = session.at(page, x, y, 4 / session.desk.view.now.scale, event.metaKey || event.ctrlKey);
  session.hover(...(id ? [id] : []));
  // With Alt: how far it is from the selection to what the pointer is on, or to the edges of the page.
  const own = event.altKey && selection.length > 0 && session.pageOf(selection[0]) === page ? session.framesOf(selection) : [];
  const other = id && !selection.includes(id) ? session.frameOf(id) : undefined;
  measure(session, own.length ? distances(boxAround(own), other ? boxOnPage(other) : { x: 0, y: 0, ...session.sizeOf(session.now.doc.pages[page]) }).map((line) => ({ ...line, page })) : []);
}
/** Shows distances, or takes them away. */
export function measure(session: Session, guides: Guide[] = []) {
  if (guides.length || (session.now.guides.length && !session.now.acting)) session.store.set({ guides });
}
