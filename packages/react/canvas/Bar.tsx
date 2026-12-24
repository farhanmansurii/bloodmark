/**
 * The bar beside the selection: what people use most for it, then copy, delete and more. While someone types, the bar of the words takes its place.
 *
 * How to add to it:
 *
 * 1. Write what it does as commands (`actions.ts`), then a part in your own folder that names them. A button is only there while its command can act.
 *    `controls.tsx` has the rest: `ActColor`, `ActSteps`, `ActSlide` and `ActRow` for commands with a value, `BarPop` for a panel with anything else in it.
 *
 *      export const TABLE_BAR: BarPart = {
 *        id: "table",
 *        when: (els) => els.length === 1 && els[0].type === "table",
 *        body: () => <><Act id="row-below" /><Act id="merge" words="Join" /><ActColor id="cell-fill" /></>,
 *        clear: [28, 0], // own handles take 28px above the table
 *      };
 *
 * 2. Put it into the list `BARS` in `bars.tsx`. An app gives it as `bar` of its plugin.
 *
 * All parts that fit the selection stand side by side, so a part can also be one button for shapes that have a part already.
 * Five controls are enough for one kind of element, the rest belongs into the right panel.
 * A command that is `live` shows on the page while people point at it. Your own panel does that with `session.preview`, and `BarPop` takes it back when it closes.
 */

import { Fragment } from "react";
import type { Frame } from "../draw.ts";
import { angleOf, map, STILL, type Rect } from "../geometry.ts";
import { canTurn, gripOf, isPlainLine } from "../moves.ts";
import { boxAround, useNow, useSession, useView } from "../session.ts";
import { barOf } from "./bars";
import { Beside } from "./Beside";
import { Act } from "./controls";
import { More } from "./Menu";
import { FormulaBar } from "../table/bar";
import { arrows } from "../ui";

export function Bar({ index }: { index: number }) {
  const shown = useNow((s) => s.ready && s.selection.length > 0 && s.tool === "select" && !s.typing && !s.held && (!s.acting || s.acting === "push"));
  return shown ? <Shown index={index} /> : null;
}

/** The room that the handle for turning takes above and below a box, in pixels. It hangs under the element, and goes around with it. */
function hanging(frames: Frame[], box: Rect, scale: number): [number, number] {
  const { box: own, m } = frames.length > 1 ? { box, m: STILL } : gripOf(frames[0]);
  const at = map(m, { x: own.x + own.w / 2, y: own.y + own.h }).y * scale + Math.cos((angleOf(m) * Math.PI) / 180) * 27;
  return [Math.max(0, box.y * scale - at + 11), Math.max(0, at + 11 - (box.y + box.h) * scale)];
}

function Shown({ index }: { index: number }) {
  const session = useSession();
  const { t } = session;
  const selection = useNow((s) => s.selection);
  useNow((s) => s.doc);
  useNow((s) => s.sheet);
  const formula = useNow((s) => s.part?.typing?.formula);
  const measures = useNow((s) => s.guides.length > 0);
  const scale = useView((v) => v.scale);
  const frames = session.framesOn(index, selection);
  const here = frames.length > 0 && frames[0].el.id === selection[0];
  if (!here) return null;

  const els = frames.map((frame) => frame.el);
  const box = boxAround(frames);
  const parts = barOf(els, session);
  const still = session.isLocked(selection) || session.isHidden(selection);
  const rooms = parts.flatMap(({ clear }) => (clear ? [clear] : []));
  if (!still && els.every(canTurn) && !(els.length === 1 && isPlainLine(els[0]))) rooms.push(hanging(frames, box, scale));
  // The bar holds on to the typing: a press in it does not end the formula.
  if (formula !== undefined) return <Beside className="ed-bar" role="toolbar" aria-label={t("Formula")} data-words="" page={index} box={box} clear={[18, 8]}><FormulaBar typed={formula} /></Beside>;
  return (
    <Beside
      key={selection.join()} className="ed-bar" role="toolbar" aria-label={t("For the selection")} page={index} box={box}
      clear={[Math.max(0, ...rooms.map(([above]) => above)), Math.max(0, ...rooms.map(([, below]) => below))]} data-still={!session.desk.byHand || undefined} data-aside={measures || undefined}
      onKeyDown={(e) => {
        if (e.metaKey || e.ctrlKey || e.altKey) return;
        const items = [...e.currentTarget.querySelectorAll<HTMLElement>("button:not(:disabled), input")].filter((item) => !item.closest("[popover]"));
        if ((e.target as Element).matches("input") || !arrows(e, items, "ArrowLeft", "ArrowRight")) {
          if (e.key === "Escape") e.currentTarget.closest<HTMLElement>(".ed-scroll")!.focus({ preventScroll: true });
          // A button in the bar takes these keys. All others still belong to the selection.
          if (["Escape", "Enter", " ", "Tab", "ArrowUp", "ArrowDown"].includes(e.key)) e.stopPropagation();
        }
      }}
    >
      {parts.map(({ id, body: Body }) => <Fragment key={id}><Body els={els} /><span className="ed-rule" /></Fragment>)}
      <Act id="duplicate" />
      {!still && <Act id="delete" />}
      <More />
    </Beside>
  );
}
