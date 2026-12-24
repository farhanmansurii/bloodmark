/** The handles around the selected table: a bar for each column and row, a + between them, and the lines between the columns. What they do stands in `pull.ts`. */

import { memo, useLayoutEffect, useRef, useState, type PointerEvent, type ReactNode } from "react";
import { paintPage } from "@bloodmark/core";
import { letterOf } from "@bloodmark/editor/formulas";
import type { Area } from "@bloodmark/editor/table";
import { inverse, map, STILL, type Rect } from "../geometry.ts";
import { useSession, useView } from "../session.ts";
import { Icon } from "../ui";
import type { Axis, Cells } from "./cells.ts";

type Lines = {
  /** The lines between the columns and between the rows, in shares of the table. */
  x: number[];
  y: number[];
  /** The row that begins at the first line: -1 with a header. */
  first: number;
  /** Rows without the header and the totals. */
  rows: number;
  /** A small table on a small page has no room for them. */
  cols: boolean;
  bars: boolean;
  /** The columns get letters and the rows numbers, as a formula calls them. */
  names: boolean;
};
const share = (at: number) => `${at * 100}%`;

/** Typing in a cell changes none of this, so a long table does not draw them again with each letter. */
export const Handles = memo(function Handles({ x, y, first, rows, cols, bars, names, area, shift, quiet }: Lines & { area: Area | null; shift: { axis: Axis; by: number; ends?: boolean } | null; quiet: boolean }) {
  /** Are whole columns or rows chosen, or only cells in them? */
  const isWhole = (axis: Axis) => Boolean(area) && (axis === "x" ? area!.top === first && area!.bottom >= rows - 1 : area!.left === 0 && area!.right >= x.length - 2);
  /** With a whole column, the rows have nothing to say. */
  const isOn = (axis: Axis, i: number) => Boolean(area) && (isWhole(axis) || !isWhole(axis === "x" ? "y" : "x")) && (axis === "x" ? i >= area!.left && i <= area!.right : i >= area!.top && i <= area!.bottom);
  const bar = (axis: Axis, lines: number[], from: number) => lines.slice(1).map((end, k) => {
    const i = k + from;
    const on = isOn(axis, i);
    const move = on && shift?.axis === axis ? shift : null;
    const [at, size] = axis === "x" ? (["left", "width"] as const) : (["top", "height"] as const);
    return <b key={i} data-name={names && i >= 0 ? (axis === "x" ? letterOf(i) : i + 1) : undefined} data-grip={`bar ${axis} ${i}`} data-on={on ? (isWhole(axis) ? "all" : "some") : undefined} data-ends={move?.ends || undefined} style={{ [at]: share(lines[k]), [size]: share(end - lines[k]), transform: move ? `translate${axis.toUpperCase()}(${move.by}px)` : undefined }} />;
  });
  return (
    <>
      {cols && <Side axis="x" lines={x} quiet={quiet}>{bar("x", x, 0)}</Side>}
      {bars && <Side axis="y" lines={y.slice(-first, rows - first + 1)} quiet={quiet}>{bar("y", y, first)}</Side>}
      {cols && bars && <b className="ed-whole" data-grip="all" />}
      {x.slice(1, -1).map((at, i) => <b key={i} className="ed-between-cols" data-grip={`line x ${i}`} style={{ left: share(at) }} />)}
      <b className="ed-longer" data-grip="end" />
    </>
  );
}, (a, b) => JSON.stringify(a) === JSON.stringify(b));

/** One side of the table with its bars. The + stands at the line that is nearest to the pointer, and one stays at the end. */
function Side({ axis, lines, quiet, children }: { axis: Axis; lines: number[]; quiet: boolean; children: ReactNode }) {
  const session = useSession();
  const [near, setNear] = useState<number | null>(null);
  const last = lines.length - 1;
  function find({ clientX, clientY, pointerType, buttons }: PointerEvent) {
    const frame = session.frameOf(session.now.selection[0]);
    if (!frame || pointerType !== "mouse" || buttons) return;
    const { page, scale } = { page: session.pageOf(frame.el.id!), scale: session.desk.view.now.scale };
    const at = map(inverse(frame.m), session.desk.spot(clientX, clientY, page));
    const [place, size] = axis === "x" ? [(at.x - frame.x) / frame.w, frame.w * scale] : [(at.y - frame.y) / frame.h, frame.h * scale];
    const next = lines.reduce((best, line, i) => (Math.abs(line - place) < Math.abs(lines[best] - place) ? i : best), 0);
    // Above the columns the + stands among the bars, so it only comes close to a line.
    setNear(axis === "x" && Math.abs(lines[next] - place) * size > 8 ? null : next);
  }
  const plus = (i: number) => <i key={i === last ? "end" : "near"} className="ed-plus" data-near={near === i || undefined} style={{ [axis === "x" ? "left" : "top"]: share(lines[i]) }}><b data-grip={`add ${axis} ${i}`} data-tip={session.t(axis === "x" ? "Add a column here" : "Add a row here")}><Icon name="plus" size={12} /></b></i>;
  return (
    <div className={axis === "x" ? "ed-cols" : "ed-rows"} data-quiet={quiet || undefined} onPointerMove={find} onPointerLeave={() => setNear(null)}>
      <div>{children}</div>
      {near !== null && near !== last && plus(near)}
      {plus(last)}
    </div>
  );
}

/** What people carry looks like it did in its place, so they see what they hold. */
export function Lifted({ page, lift, box, m }: { page: number; lift: NonNullable<Cells["lift"]>; box: Rect; m: number[] }) {
  const session = useSession();
  const canvas = useRef<HTMLCanvasElement>(null);
  const scale = useView((v) => v.scale);
  const { box: own, axis, by, ends } = lift;
  useLayoutEffect(() => {
    const drawn = session.page(page, session.editor.doc);
    const corner = map(m as typeof STILL, own);
    if (drawn && Math.abs(m[1]) < 1e-6) paintPage(canvas.current!, drawn.picture, 0, session.desk.view.now.scale, devicePixelRatio, { ...corner, w: own.w, h: own.h });
  }, []);
  return (
    <canvas
      ref={canvas} className="ed-lifted" data-ends={ends || undefined}
      style={{ left: share((own.x - box.x) / box.w), top: share((own.y - box.y) / box.h), width: share(own.w / box.w), height: share(own.h / box.h), transform: `translate${axis.toUpperCase()}(${by * scale}px)` }}
    />
  );
}
