/** Blue pencil on a page: what is selected, its handles, and the lines that things snap to. It never prints. */

import type { CSSProperties } from "react";
import type { Element } from "@bloodmark/editor";
import { Icon } from "./ui";
import type { Frame } from "./draw.ts";
import { Guides, Tag } from "./canvas/Guides";
import { Spaces } from "./canvas/Spaces";
import { angleOf, center, map, number, type Handle, type Matrix, type Rect } from "./geometry.ts";
import { blockOf } from "./insert/make.ts";
import { canTurn, endsOf, gripOf, isPlainLine } from "./moves.ts";
import { lengthIn, useUnit } from "./units.ts";
import { boxAround, boxOnPage, useNow, useSession, useView, type Session } from "./session.ts";

const HANDLES: Handle[] = ["n", "e", "s", "w", "nw", "ne", "se", "sw"];
/** The rows of a table and the lines of a text make their own height. A corner of a text changes the size of its letters. */
const CORNERS: Handle[] = ["nw", "ne", "se", "sw"];
const SIDES: Record<string, Handle[]> = { table: ["e", "w"], text: ["e", "w", ...CORNERS], qr: CORNERS };
/** A block that makes its own height has no upper and lower side to pull at. One that keeps its shape has only corners. */
function sidesOf(session: Session, el: Element): Handle[] {
  const block = blockOf(session, el);
  return (block && (block.keepRatio ? CORNERS : !block.size.h ? SIDES.table : null)) || SIDES[el.type] || HANDLES;
}
const CURSORS = ["ns", "nesw", "ew", "nwse"];
const TURNS: Record<Handle, number> = { n: 0, ne: 45, e: 90, se: 135, s: 180, sw: 225, w: 270, nw: 315 };

/** The arrows of the pointer follow the turn of the element. */
const cursorOf = (handle: Handle, angle: number) => `${CURSORS[(((Math.round((TURNS[handle] + angle) / 45) % 4) + 4) % 4)]}-resize`;

/** A box in shares of the page, so it stays in place while the page grows. */
export function onPage({ x, y, w, h }: Rect, page: { w: number; h: number }, m?: Matrix): CSSProperties {
  const at = m ? map(m, { x: x + w / 2, y: y + h / 2 }) : center({ x, y, w, h });
  return {
    left: `${((at.x - w / 2) / page.w) * 100}%`, top: `${((at.y - h / 2) / page.h) * 100}%`, width: `${(w / page.w) * 100}%`, height: `${(h / page.h) * 100}%`,
    rotate: m && Math.abs(angleOf(m)) > 0.01 ? `${angleOf(m)}deg` : undefined,
  };
}

/** A box without a height along a line. */
function along({ el, m }: Frame, page: { w: number; h: number }): CSSProperties {
  const [a, b] = endsOf(el).map((end) => map(m, end));
  const length = Math.hypot(b.x - a.x, b.y - a.y);
  return {
    left: `${(((a.x + b.x - length) / 2) / page.w) * 100}%`, top: `${(((a.y + b.y) / 2) / page.h) * 100}%`, width: `${(length / page.w) * 100}%`,
    rotate: `${(Math.atan2(b.y - a.y, b.x - a.x) * 180) / Math.PI}deg`,
  };
}

const isText = ({ el }: Frame) => (el.type === "text" ? "" : undefined);

export function Marks({ index }: { index: number }) {
  const session = useSession();
  useNow((s) => s.doc.pages[index]);
  useNow((s) => s.photos);
  useNow((s) => s.ready);
  const selection = useNow((s) => s.selection);
  const hover = useNow((s) => s.hover);
  const acting = useNow((s) => s.acting);
  const marquee = useNow((s) => s.marquee);
  useNow((s) => s.sheet);
  const drawn = session.page(index);
  if (!drawn) return null;
  const picked = session.framesOn(index, selection);
  // What stands on every page has its handles on one of them. The others show that it is there too.
  const echoes = selection.flatMap((id) => { const frame = drawn.frames.get(id); return frame && !picked.includes(frame) ? [frame] : []; });
  const pointed = acting ? [] : hover.flatMap((id) => (selection.includes(id) ? [] : drawn.frames.get(id) ?? []));
  const outline = (frame: Frame) => { const { box, m } = gripOf(frame); return isPlainLine(frame.el) ? along(frame, drawn) : onPage(box, drawn, m); };
  /** The group that people went into. */
  const around = picked.length ? drawn.frames.get(picked[0].group ?? "") : undefined;
  return (
    <div className="ed-marks" aria-hidden="true">
      {around && !acting && <i className="ed-around" style={outline(around)} />}
      {pointed.map((frame) => <i key={frame.el.id} className="ed-hover" data-words-in={isText(frame)} data-every={frame.every || undefined} style={outline(frame)} />)}
      {echoes.map((frame) => <i key={frame.el.id} className="ed-one" data-every="" style={outline(frame)} />)}
      {picked.length > 1 && picked.map((frame) => <i key={frame.el.id} className="ed-one" data-words-in={isText(frame)} data-every={frame.every || undefined} style={outline(frame)} />)}
      {picked.length > 1 && <Several frames={picked} page={drawn} />}
      {picked.length === 1 && <Selected frame={picked[0]} page={drawn} />}
      <Guides index={index} page={drawn} />
      <Tag index={index} page={drawn} />
      {marquee?.page === index && <i className="ed-marquee" style={onPage(marquee, drawn)} />}
    </div>
  );
}

/** The places to pull at. A side shows its handle when there is room for it, and can be pulled without one too. None goes away during a drag: a finger holds on to it. */
function Handles({ sides, wide, high, angle = 0 }: { sides: Handle[]; wide: number; high: number; angle?: number }) {
  const low = high < 20 && sides.length < 8;
  const small = Math.min(wide, high) < 32 && !low ? "" : undefined;
  return sides.map((side) => {
    const room = side === "n" || side === "s" ? wide > 44 : (high > 44 && (wide > 24 || sides.length < 8)) || low || sides.length === 2;
    return <b key={side} data-handle={side} data-small={small} data-quiet={side.length === 1 && !room ? "" : undefined} data-off={(low && side.length === 2) || undefined} style={{ cursor: cursorOf(side, angle) }} />;
  });
}

/** Turns what is selected. It hangs under the frame. */
function Turn() {
  const busy = useNow((s) => s.acting !== null || s.guides.length > 0);
  return <b data-handle="turn" className="ed-turn" data-off={busy ? "" : undefined}><Icon name="rotate" size={12} /></b>;
}

function Selected({ frame, page }: { frame: Frame; page: { w: number; h: number } }) {
  const session = useSession();
  const typing = useNow((s) => s.typing);
  const inPart = useNow((s) => s.part !== null);
  const scale = useView((v) => v.scale);
  const { el } = frame;
  const { box, m } = gripOf(frame);
  const still = session.isLocked([el.id!]) || frame.hidden;
  if (typing || inPart) return <i className="ed-frame" data-words-in={isText(frame)} data-quiet={inPart || undefined} style={onPage(box, page, m)} />;
  if (isPlainLine(el)) return <LineEnds frame={frame} page={page} still={still} />;
  return (
    <>
      <i className="ed-frame" data-words-in={isText(frame)} data-still={still || undefined} data-every={frame.every || undefined} style={onPage(box, page, m)}>
        {still ? <span className="ed-badge"><Icon name={frame.hidden ? "eye-off" : "lock"} size={12} /></span> : <Handles sides={sidesOf(session, el)} wide={box.w * scale} high={box.h * scale} angle={angleOf(m)} />}
        {!still && canTurn(el) && <Turn />}
      </i>
      <Label box={boxOnPage(frame)} own={box} el={el} page={page} />
    </>
  );
}

function Several({ frames, page }: { frames: Frame[]; page: { w: number; h: number } }) {
  const session = useSession();
  const scale = useView((v) => v.scale);
  // Each element shows how it turns. The upright box around them would only grow and shrink.
  const turns = useNow((s) => s.acting === "turn");
  const box = boxAround(frames);
  const still = session.isLocked(frames.map((frame) => frame.el.id!)) || frames.some((frame) => frame.hidden);
  return (
    <>
      {!still && <Spaces frames={frames} page={page} />}
      <i className="ed-frame" data-still={still || undefined} data-every={frames.every((frame) => frame.every) || undefined} data-off={turns || undefined} style={onPage(box, page)}>
        {!still && <Handles sides={HANDLES} wide={box.w * scale} high={box.h * scale} />}
        {!still && frames.every(({ el }) => canTurn(el)) && <Turn />}
      </i>
      <Label box={box} own={box} page={page} />
    </>
  );
}

function LineEnds({ frame, page, still }: { frame: Frame; page: { w: number; h: number }; still: boolean }) {
  return <i className="ed-line" data-still={still || undefined} data-every={frame.every || undefined} style={along(frame, page)}>{!still && <><b data-handle="1" /><b data-handle="2" /></>}</i>;
}

/** The size or the place, while people change it. */
function Label({ box, own, el, page }: { box: Rect; own: Rect; el?: Element; page: { w: number; h: number } }) {
  const session = useSession();
  const acting = useNow((s) => s.acting);
  const unit = useUnit();
  if (acting === "move") return <span className="ed-size" style={{ left: `${((box.x + box.w / 2) / page.w) * 100}%`, top: `${((box.y + box.h) / page.h) * 100}%` }}>{`X ${lengthIn(box.x, unit)}   Y ${lengthIn(box.y, unit)}`}</span>;
  if (acting !== "size" && acting !== "draw") return null;
  const letters = (one?: Element) => number(one?.font_size, 12);
  const before = el?.type === "text" ? session.savedFrames([el.id!])[0]?.el : undefined;
  const text = before && letters(before) !== letters(el) ? `${letters(el)} pt` : `${lengthIn(own.w, unit)} × ${lengthIn(own.h, unit)} ${unit}`;
  return <span className="ed-size" style={{ left: `${((box.x + box.w / 2) / page.w) * 100}%`, top: `${((box.y + box.h) / page.h) * 100}%` }}>{text}</span>;
}
