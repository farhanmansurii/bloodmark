/** Pointing at cells while someone types a formula: the name of the cell goes into it, as in a spreadsheet. */

import type { RefObject } from "react";
import { plainText } from "@bloodmark/editor";
import { letterOf, nameOf } from "@bloodmark/editor/formulas";
import type { At } from "@bloodmark/editor/table";
import { selectedIn } from "../field.ts";
import type { Session } from "../session.ts";
import type { Writer } from "../writer.ts";
import { cellAt } from "./cells.ts";

/** After these a cell can follow. After anything else, a press on another cell ends the typing. */
const WAITS = /[=(+\-*/×÷−,;:<>]\s*$/;
/** The name that was just put in. Another press replaces it, until people type on. */
const last = new WeakMap<Writer, { words: string; from: number; to: number }>();

export function picks(session: Session, id: string, own: At, field: HTMLElement, writer: RefObject<Writer | null>): Session["formula"] {
  function put(name: string, [from, to]: [number, number]) {
    const words = plainText(writer.current!.blocks);
    writer.current!.put([{ runs: [{ text: name }] }], from, to);
    last.set(writer.current!, { words: words.slice(0, from) + name + words.slice(to), from, to: from + name.length });
  }
  function press(event: PointerEvent): boolean {
    const now = writer.current;
    if (!now || event.button || !event.isPrimary) return false;
    const words = plainText(now.blocks);
    const [from, to] = selectedIn(field);
    const before = last.get(now);
    const place: [number, number] | null = before?.words === words && to === before.to ? [before.from, before.to] : WAITS.test(words.slice(0, from)) ? [from, to] : null;
    const frame = session.frameOf(id);
    if (!place || !frame) return false;
    const grip = (event.target as Element).closest<HTMLElement>("[data-grip]")?.dataset.grip;
    const spot = ({ clientX, clientY }: PointerEvent) => cellAt(session, session.frameOf(id)!, session.desk.spot(clientX, clientY, session.pageOf(id)));
    const [, axis, index] = grip?.split(" ") ?? [];
    let name: string;
    let start: At | null = null;
    if (grip?.startsWith("bar") && axis === "x") name = letterOf(Number(index));
    else {
      const at = session.desk.spot(event.clientX, event.clientY);
      if (at.page !== session.pageOf(id) || session.at(at.page, at.x, at.y, 0) !== id) return false;
      start = spot(event);
      if (!start || (start.row === own.row && start.col === own.col)) return false;
      name = start.row < 0 ? letterOf(start.col) : nameOf(start);
    }
    const stop = new AbortController();
    const on = { capture: true, signal: stop.signal };
    // The caret stays in the formula, and the press means nothing else.
    for (const kind of ["mousedown", "click"]) addEventListener(kind, (one) => { one.preventDefault(); one.stopPropagation(); }, on);
    put(name, place);
    if (start && start.row >= 0) {
      const first = start;
      addEventListener("pointermove", (move) => {
        const end = spot(move);
        if (!move.buttons || !end || end.row < 0) return;
        const [top, bottom, left, right] = [Math.min(first.row, end.row), Math.max(first.row, end.row), Math.min(first.col, end.col), Math.max(first.col, end.col)];
        const next = top === bottom && left === right ? nameOf(first) : `${nameOf({ row: top, col: left })}:${nameOf({ row: bottom, col: right })}`;
        if (next === name) return;
        name = next;
        const { from: a, to: b } = last.get(now)!;
        put(name, [a, b]);
      }, on);
    }
    const end = () => setTimeout(() => stop.abort(), 50);
    addEventListener("pointerup", end, on);
    addEventListener("pointercancel", end, on);
    return true;
  }
  return {
    press,
    put(words) {
      // A half-typed name such as "su" gives way to the whole one.
      const [from, to] = selectedIn(field);
      const half = /[\p{L}]*$/u.exec(plainText(writer.current!.blocks).slice(0, from))![0];
      const isHalf = words.toLowerCase().startsWith(half.toLowerCase());
      writer.current!.put([{ runs: [{ text: words }] }], isHalf ? from - half.length : from, to);
      writer.current!.focus();
    },
  };
}
