/** Blue pencil on a table: the chosen cells, and the field in one of them. */

import { useLayoutEffect, useRef, useState, type ClipboardEvent, type CSSProperties, type KeyboardEvent } from "react";
import { isMention, plainText, runLabel, type Block, type Element } from "@bloodmark/editor";
import { cellsOf, formulaAt, formulaOf, isFormula, nameOf, tryFormula } from "@bloodmark/editor/formulas";
import { firstRow, lookAt, slotAt, type At, type Cell, type Table } from "@bloodmark/editor/table";
import { printedIn, type Drawn, type Frame } from "../draw.ts";
import { faceOf } from "../faces.ts";
import { boxesOf, drawWords, letterAt, placeRows } from "../field.ts";
import { map, number, type Rect } from "../geometry.ts";
import { onPage } from "../Marks";
import { gripOf } from "../moves.ts";
import { useNow, useSession, useView } from "../session.ts";
import { familyOf, heightOf, layOut, paragraphsOf, wordAt, type Row } from "../words.ts";
import { Writer } from "../writer.ts";
import { areaOf, below, boxOf, cellsIn, draft, next, openTable, walk, write, type Typing } from "./cells.ts";
import { pastedIn, pasteTable, tableFrom } from "./clip.ts";
import { picks } from "./formula.ts";
import { Handles, Lifted } from "./Handles";

/** A box in shares of the table, so it stays in place while the page grows. */
const inside = (box: Rect, all: Rect): CSSProperties => ({
  left: `${((box.x - all.x) / all.w) * 100}%`, top: `${((box.y - all.y) / all.h) * 100}%`, width: `${(box.w / all.w) * 100}%`, height: `${(box.h / all.h) * 100}%`,
});

export function TableMarks({ index }: { index: number }) {
  const session = useSession();
  useNow((s) => s.doc.pages[index]);
  useNow((s) => s.ready);
  const selection = useNow((s) => s.selection);
  const part = useNow((s) => s.part);
  useNow((s) => s.sheet);
  const busy = useNow((s) => s.held);
  const scale = useView((v) => v.scale);
  const drawn = selection.length === 1 ? session.page(index) : null;
  const [frame] = drawn ? session.framesOn(index, selection) : [];
  const table = frame && openTable(frame.el);
  const parts = table && session.partsOf(frame.el);
  if (!parts) return null;
  const { box, m } = gripOf(frame);
  const now = cellsIn(session);
  const own = now && boxOf(table, parts, areaOf(table, now.at, now.at));
  const several = now && (now.at.row !== now.to.row || now.at.col !== now.to.col) && boxOf(table, parts, now.area);
  const lift = now?.part.lift;
  const still = session.isLocked(selection) || frame.hidden;
  const least = (lines: number[]) => Math.min(...lines.slice(1).map((line, i) => line - lines[i])) * scale;
  /** The formula of the chosen cell, and what it looks at. */
  const formula = now && !several && !lift ? now.part.typing ? now.part.typing.formula : formulaAt(table, now.at) : undefined;
  const place = lift && boxOf(table, parts, now.area)[lift.axis];
  return (
    <>
      <div className="ed-marks ed-table" aria-hidden="true" style={onPage(box, drawn!, m)}>
        {formula !== undefined && cellsOf(table, now!.at, formula).map((at) => <i key={nameOf(at)} className="ed-looked" style={inside(boxOf(table, parts, areaOf(table, at, at)), box)} />)}
        {several && <i className="ed-cells" data-free={lift ? "" : undefined} style={inside(several, box)} />}
        {own && !lift && <i className="ed-cell" style={inside(own, box)} />}
        {!still && (
          <Handles
            x={parts.x.map((x) => (x - box.x) / box.w)} y={parts.y.map((y) => (y - box.y) / box.h)} first={firstRow(table)} rows={table.rows.length} cols={least(parts.x) > 9} bars={least(parts.y) > 5} names={formula !== undefined}
            area={now ? now.area : null} shift={lift ? { axis: lift.axis, by: (lift.box[lift.axis] + lift.by - place!) * scale, ends: lift.ends } : null} quiet={busy}
          />
        )}
        {lift && <Lifted key={`${lift.axis} ${lift.box.x} ${lift.box.y}`} page={index} {...{ lift, box, m }} />}
      </div>
      {own && part!.typing && <Field key={`${now.at.row} ${now.at.col}`} page={drawn!} frame={frame} table={table} at={now.at} box={own} typing={part!.typing} />}
    </>
  );
}

/** The words of a cell as lines, and back. */
const linesOf = (cell: Cell | undefined): Block[] => paragraphsOf((formulaOf(cell) !== undefined ? { type: "text", text: `=${formulaOf(cell)}` } : typeof cell === "object" && cell.runs ? { type: "text", paragraphs: [{ runs: cell.runs }] } : { type: "text", text: typeof cell === "object" ? cell.text ?? "" : cell ?? "" }) as Element);
function cellOf(blocks: Block[], before: Cell | undefined): Cell {
  const runs = blocks.flatMap((block, i) => (i ? [{ text: "\n" }, ...block.runs] : block.runs));
  if (!runs.some((run) => isMention(run) || Object.entries(run).some(([key, value]) => key !== "text" && value))) return runs.map(runLabel).join("");
  return { ...(typeof before === "object" ? before : {}), text: undefined, formula: undefined, runs: runs.filter(runLabel) };
}

/** Covers the cell. As in every text, the engine prints the words, and the field in front of them has the same letters in the same places. */
function Field({ page, frame, table, at, box, typing }: { page: Drawn; frame: Frame; table: Table; at: At; box: Rect; typing: Typing }) {
  const session = useSession();
  const { t, editor } = session;
  const scale = useView((v) => v.scale);
  const field = useRef<HTMLDivElement>(null);
  const chosen = useRef<SVGPathElement>(null);
  const lines = useRef<Row[]>([]);
  const writer = useRef<Writer>(null);
  const fresh = useRef(typing.fresh);
  const size = number(table.font_size, 9);
  /** How high a line is, as the engine sets it. */
  const step = size * 1.2;
  const pad = number(table.cell_padding, 4);
  const [high, setHigh] = useState(step);
  const face = (bold: boolean | undefined, font: unknown = table.font) => {
    const { doc, files } = session.now;
    return bold && table.bold_font && font === table.font ? faceOf(table.bold_font, false, doc, files) : faceOf(familyOf(font), bold, doc, files);
  };

  const settle = () => placeRows(field.current!, lines.current, session.desk.view.now.scale);
  useLayoutEffect(settle, [scale]);

  const back = () => field.current!.closest<HTMLElement>(".ed-scroll")!.focus({ preventScroll: true });
  function leave(then?: () => void) {
    back();
    session.endTyping();
    then?.();
  }
  /** As in a spreadsheet, Esc brings the old words back. The new ones are not lost: redo writes them again. */
  function drop() {
    const { length } = editor.past;
    leave();
    if (editor.past.length > length) session.undo();
  }

  useLayoutEffect(() => {
    const id = table.id!;
    const before = cellsIn(session, editor.doc)!.table;
    const old = slotAt(before, at)?.cell;
    const { bold, align } = lookAt(before, at);
    const show = (blocks: Block[]) => {
      const words = plainText(blocks);
      const formula = at.row >= 0 && isFormula(words) ? words : undefined;
      const { part } = session.now;
      session.formula = formula === undefined ? null : picks(session, id, at, field.current!, writer);
      if (part?.typing && part.typing.formula !== formula) session.store.set({ part: { ...part, typing: { ...part.typing, formula } } });
      draft(session, before, at, cellOf(blocks, old));
    };
    const own = new Writer(field.current!, linesOf(old), {
      marks: [], lists: false,
      draw(blocks) {
        // The engine says where the letters stand, so it gets the words first.
        show(blocks);
        const now = session.frameOf(id)!;
        const drawn = session.page(session.pageOf(id))!;
        const place = boxOf(openTable(now.el)!, session.partsOf(now.el)!, areaOf(openTable(now.el)!, at, at));
        const words = { x: place.x + pad, y: place.y, w: place.w - 2 * pad, h: place.h };
        const laid = layOut({ type: "text", font_size: size, max_width: words.w, align }, blocks, printedIn(drawn, now, words));
        drawWords(field.current!, blocks, laid, size, (font, thick) => face(thick || bold, font));
        const all = heightOf(laid);
        lines.current = laid.flat().map((row) => ({ ...row, x: row.x + pad, low: row.low === null ? row.top + step / 2 + 0.36 * size : row.low - (words.h - all) / 2 }));
        setHigh(all);
        settle();
      },
      onCompose: show,
      onChange: () => session.store.set({ canUndo: own.canUndo || editor.past.length > 0, canRedo: own.canRedo }),
      onLook() {},
      onSelect(from, to) {
        const boxes = from < to ? boxesOf(field.current!, lines.current, from, to, session.desk.view.now.scale) : [];
        chosen.current!.setAttribute("d", boxes.map(({ x, y, w, h }) => `M${x} ${y}h${w}v${h}h${-w}z`).join(""));
      },
      onUndone: () => leave(() => session.undo()),
    });
    writer.current = own;
    session.keep = () => {
      const { part } = session.now;
      session.store.set({ part: part && { ...part, typing: null } });
      session.formula = null;
      write(session, id, at, cellOf(own.blocks, old));
    };
    if (typing.start !== undefined) own.put(paragraphsOf({ type: "text", text: typing.start } as Element), 0, plainText(own.blocks).length);
    const words = plainText(own.blocks);
    const letter = typing.point && letterAt(field.current!, typing.point);
    if (typing.start !== undefined) own.select(words.length, words.length);
    else own.select(...(typeof letter === "number" ? wordAt(words, letter) : [0, words.length] as [number, number]));
    return () => {
      own.stop();
      if (field.current?.contains(document.activeElement) || document.activeElement === document.body) back();
      session.endTyping();
    };
  }, []);

  function onKeyDown(event: KeyboardEvent) {
    if (event.nativeEvent.isComposing || event.defaultPrevented) return;
    const { key, shiftKey, altKey } = event;
    const mod = event.metaKey || event.ctrlKey;
    const done = (run: () => void) => { event.preventDefault(); run(); };
    const ways: Record<string, [number, number]> = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] };
    // A formula that is not finished keeps people in the cell. The bar says what it needs.
    const words = plainText(writer.current!.blocks);
    if ((key === "Enter" || key === "Tab") && session.formula && words.replace("=", "").trim() && tryFormula(cellsIn(session, editor.doc)!.table, at, words).text === "#ERROR!") done(() => {});
    else if (key === "Escape") done(drop);
    else if (key === "Tab") done(() => leave(() => next(session, shiftKey ? -1 : 1)));
    else if (key === "Enter" && altKey) done(() => writer.current!.put([{ runs: [{ text: "" }] }, { runs: [{ text: "" }] }]));
    else if (key === "Enter" && !shiftKey) done(() => leave(mod ? undefined : () => below(session)));
    // The arrow keys walk through a formula, and do not leave it half-written.
    else if (fresh.current && !session.formula && ways[key] && !shiftKey && !altKey && !mod) done(() => leave(() => walk(session, ways[key])));
  }

  /** A table fills the cells from here on. Other words go in between the letters. */
  function onPaste(event: ClipboardEvent) {
    const pasted = pastedIn(event.clipboardData);
    if (!tableFrom(pasted)) return;
    event.preventDefault();
    event.stopPropagation();
    leave(() => pasteTable(session, pasted));
  }

  const { m } = frame;
  const corner = map(m, box);
  const isUpright = Math.abs(m[1]) < 1e-6 && Math.abs(m[0] - 1) < 1e-6;
  const above = ((box.h - high) / 2) * scale;
  return (
    <div
      className="ed-type ed-cell-type" data-words=""
      style={{
        ...face(lookAt(table, at).bold), "--pt": `${scale}px`, fontSize: size * scale, left: `${(corner.x / page.w) * 100}%`, top: `${(corner.y / page.h) * 100}%`, width: box.w * scale, height: box.h * scale,
        transform: isUpright ? undefined : `matrix(${m.slice(0, 4).join()}, 0, 0)`,
      } as CSSProperties}
    >
      <svg className="ed-chosen" aria-hidden="true" style={{ top: above }}><path ref={chosen} transform={`scale(${scale})`} /></svg>
      <div
        ref={field} className="ed-field" contentEditable suppressContentEditableWarning spellCheck={false} style={{ padding: `${above}px ${pad * scale}px` }}
        role="textbox" aria-multiline="true" aria-label={t("Text in the cell")} onKeyDown={onKeyDown} onPasteCapture={onPaste}
        // Somebody who puts the caret between the letters wants to stay there with the arrow keys.
        onPointerDown={() => { fresh.current = false; }}
      />
    </div>
  );
}
