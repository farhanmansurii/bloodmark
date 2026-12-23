/** A plain list of numbers, such as one for each day. As a grid, thirty of them need five lines. */

import { memo, useLayoutEffect, useMemo, useRef, useState, type ClipboardEvent, type KeyboardEvent } from "react";
import { flushSync } from "react-dom";
import { Icon } from "@bloodmark/react/ui";
import { dropDrafts, editRows, offerUndo, removeRow, setDrafts, useMistakes, valueAt, type Draft } from "./data";
import { Field, useOver } from "./Field";
import { AddRow, useSteady } from "./LineItems";
import { capital, pathOf, readList, readNumber, room, singular, type Step } from "./values";

/** More than this in one line is hard to count. */
const MOST = 10;

type CellProps = { list: Step[]; index: number; value: unknown; name: string; fine: boolean; wrongId?: string; remove: (index: number) => void };

const Cell = memo(function Cell({ list, index, value, name, fine, wrongId, remove }: CellProps) {
  const at = [...list, index];
  const path = pathOf(at);
  const over = useOver(path);
  return (
    <div className="pg-cell" data-kind="number" data-index={index} data-path={path} data-over={over || undefined} data-wrong={!!wrongId || undefined}>
      <button type="button" className="pg-remove" tabIndex={-1} aria-label={`Remove ${name}`} data-tip="Remove" onClick={() => remove(index)}><Icon name="close" size={12} /></button>
      <Field steps={at} value={value} like="number" fine={fine} name={name} wrongId={wrongId} />
    </div>
  );
});

export function NumberGrid({ steps, rows }: { steps: Step[]; rows: unknown[] }) {
  const path = pathOf(steps);
  const list = useMemo(() => steps, [path]);
  const box = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(0);
  const [size, setSize] = useState(13);
  const [at, setAt] = useState(-1);
  const wrong = useMistakes(path, rows);

  // The number in use may get longer than the others. The grid follows when the caret has left it, so nothing moves while someone types.
  const longest = rows.reduce<number>((most, value, i) => (i === at ? most : Math.max(most, typeof value === "number" ? room(value) : 1)), 1);
  const lead = String(rows.length).length * 7.5 + 8;
  const per = width ? Math.max(1, Math.min(MOST, Math.floor((width - lead) / (longest * size * 0.63 + 16)))) : 7;
  const fine = rows.some((value) => typeof value === "number" && !Number.isInteger(value));
  const lines = Array.from({ length: Math.ceil(rows.length / per) }, (_, i) => i * per);
  const one = `${capital(singular(String(steps.at(-1))))}`;

  useLayoutEffect(() => {
    const el = box.current!;
    const measure = () => {
      const cells = el.querySelector(".pg-cells");
      if (!cells) return;
      setWidth(cells.clientWidth);
      setSize(parseFloat(getComputedStyle(cells.querySelector("input")!).fontSize));
    };
    measure();
    const watch = new ResizeObserver(measure);
    watch.observe(el);
    return () => watch.disconnect();
  }, [rows.length > 0]);

  // A new number of columns puts the cells into other lines, and the browser drops the focus of the one in use.
  useLayoutEffect(() => {
    if (at >= 0 && !box.current!.contains(document.activeElement)) go(at);
  }, [per]);

  const now = () => valueAt(list) as unknown[];
  function go(index: number): boolean {
    const field = box.current!.querySelector<HTMLInputElement>(`[data-index="${index}"] input`);
    field?.focus();
    field?.select();
    return !!field;
  }
  function add() {
    const { length } = now();
    flushSync(() => editRows(list, [...now(), 0]));
    go(length);
  }
  const remove = useSteady((index: number) => {
    removeRow(list, index, `${one} ${index + 1}`);
    if (!go(Math.max(0, index - 1))) box.current!.querySelector<HTMLElement>(".pg-add")!.focus();
  });

  function key(event: KeyboardEvent) {
    const cell = (event.target as Element).closest<HTMLElement>("[data-index]");
    if (!cell || event.nativeEvent.isComposing || event.defaultPrevented) return;
    const { selectionStart: from, selectionEnd: to, value } = event.target as HTMLInputElement;
    const index = Number(cell.dataset.index);
    // A cell that was reached with a key has all its text selected, so both ends count.
    const whole = from === 0 && to === value.length;
    const plain = !(event.shiftKey || event.altKey || event.metaKey || event.ctrlKey);
    let next = -1;
    if (event.key === "Enter") {
      event.preventDefault();
      if (!go(index + 1)) add();
      return;
    }
    if (event.key === "Backspace" && !value && !event.repeat) {
      event.preventDefault();
      return remove(index);
    }
    if (!plain) return;
    if (event.key === "ArrowUp") next = index - per;
    // The last line can be shorter than the one above it.
    else if (event.key === "ArrowDown") next = index + per < rows.length ? index + per : index < lines.at(-1)! ? rows.length - 1 : -1;
    else if (event.key === "ArrowRight" && (whole || (from === to && to === value.length))) next = index + 1;
    else if (event.key === "ArrowLeft" && (whole || (from === to && from === 0))) next = index - 1;
    else return;
    event.preventDefault();
    go(next);
  }

  function paste(event: ClipboardEvent) {
    const texts = readList(event.clipboardData.getData("text/plain"));
    if (texts.length < 2) return;
    event.preventDefault();
    const all = now();
    const start = Number((event.target as Element).closest<HTMLElement>("[data-index]")?.dataset.index ?? all.length);
    const next = [...all];
    const drafts: Record<string, Draft> = {};
    texts.forEach((text, i) => {
      const number = readNumber(text);
      next[start + i] = number ?? all[start + i] ?? 0;
      if (number === null) drafts[pathOf([...list, start + i])] = { text, over: next[start + i] };
    });
    flushSync(() => editRows(list, next));
    setDrafts(drafts);
    go(start + texts.length - 1);
    offerUndo(`Pasted ${texts.length} values`, () => {
      dropDrafts(Object.keys(drafts));
      editRows(list, all, (i) => (i < all.length ? i : null));
    });
  }

  return (
    <div
      className="pg-list pg-grid" ref={box} onKeyDown={key} onPaste={paste} style={{ "--lead": `${lead}px`, "--per": per } as React.CSSProperties}
      onFocus={(e) => setAt(Number(e.target.closest<HTMLElement>("[data-index]")?.dataset.index ?? -1))} onBlur={() => setAt(-1)}
    >
      {!rows.length && <p className="pg-none">No numbers yet. Add one, or paste a column from a spreadsheet.</p>}
      {lines.map((first) => {
        const mistakes = Object.entries(wrong).filter(([place]) => { const i = Number(/\[(\d+)\]$/.exec(place)?.[1]); return i >= first && i < first + per; });
        const note = `${path}-${first}-wrong`;
        return (
          <div key={first} className="pg-line" data-wrong={mistakes.length > 0 || undefined}>
            <div className="pg-cells">
              <i aria-hidden="true">{first + 1}</i>
              {rows.slice(first, first + per).map((value, i) => (
                <Cell key={i} list={list} index={first + i} value={value} name={`${one} ${first + i + 1}`} fine={fine} wrongId={wrong[pathOf([...list, first + i])] ? note : undefined} remove={remove} />
              ))}
            </div>
            {mistakes.length > 0 && <p id={note} className="pg-wrong">{mistakes.map(([, text]) => text).join(" ")}</p>}
          </div>
        );
      })}
      <AddRow path={path} onClick={add}>Add number</AddRow>
    </div>
  );
}
