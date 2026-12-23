/** A list as an editable table. It works like a spreadsheet: Enter and the arrows move between rows, and copied rows can be pasted. */

import { memo, useLayoutEffect, useMemo, useRef, useState, type ClipboardEvent, type KeyboardEvent, type MouseEventHandler, type ReactNode } from "react";
import { flushSync } from "react-dom";
import { Icon } from "@bloodmark/react/ui";
import { dropDrafts, editRows, offerUndo, removeRow, rowKeys, setDrafts, useMistakes, valueAt, type Draft } from "./data";
import { Field, useOver } from "./Field";
import { unitsOf, type Unit } from "./missing";
import { closeGap, dragRow } from "./rows";
import { useStore } from "./store";
import { insertText } from "./typing";
import { bare, capital, isInline, isPlain, kindOf, label, pathOf, readNumber, readRows, room, singular, type Kind, type Row, type Step } from "./values";

type Column = {
  /** Null for a list of plain values. */
  key: string | null;
  label: string;
  unit?: Unit;
  kind: Kind;
  /** The column that takes the free space, such as the item. */
  wide: boolean;
  /** Room for this many characters. It grows in steps, so columns do not move with every letter. */
  chars: number;
};

const ROOM = [4, 6, 8, 11, 16];
const BLANK: Partial<Record<Kind, unknown>> = { number: 0, switch: false };
const lettersIn = (value: unknown) => (isInline(value) ? 16 : String(value).length);
const cellOf = (row: unknown, key: string | null) => (key === null ? row : (row as Row)?.[key]);

function columnsOf(rows: unknown[], units: Record<string, Unit>, path: string): Column[] {
  const keys = rows.every(isPlain) ? [null] : [...new Set(rows.flatMap((row) => Object.keys((row as Row) ?? {})))];
  const columns = keys.map((key) => {
    const values = rows.map((row) => cellOf(row, key)).filter((value) => value !== null && value !== undefined && value !== "");
    const count: Partial<Record<Kind, number>> = {};
    for (const value of values) count[kindOf(value)] = (count[kindOf(value)] ?? 0) + 1;
    const kind = (Object.entries(count).sort(([, a], [, b]) => b - a)[0]?.[0] ?? "text") as Kind;
    const unit = kind === "number" && key !== null ? units[`${path}[].${key}`] : undefined;
    const sign = unit?.before ?? unit?.after;
    const name = key === null ? "" : `${label(key)}${sign ? ` (${sign})` : ""}`;
    // The names of the columns are set smaller than the values.
    const longest = values.reduce<number>((most, value) => Math.max(most, typeof value === "number" ? room(value, unit?.grouping) : lettersIn(value)), name.length * 0.85);
    const chars = kind === "date" ? 12 : kind === "switch" ? 4 : ROOM.find((size) => size >= longest) ?? 16;
    return { key, label: name, unit, kind, wide: false, chars, letters: kind === "text" ? values.reduce<number>((sum, value) => sum + lettersIn(value), 1) : 0 };
  });
  const wide = columns.reduce((best, column) => (column.letters > best.letters ? column : best), columns[0]);
  return columns.map(({ letters: _, ...column }) => ({ ...column, wide: column.key === wide.key }));
}

/** Keeps the same object while nothing in it changes, so the rows do not draw again. */
function useSame<T>(value: T): T {
  const text = JSON.stringify(value);
  return useMemo(() => value, [text]);
}

type LineProps = {
  row: unknown;
  index: number;
  steps: Step[];
  columns: Column[];
  one: string;
  remove: (index: number, how: "key" | "pointer") => void;
  move: (from: number, to: number, how?: "key") => void;
};

const Line = memo(function Line({ row, index, steps, columns, one, remove, move }: LineProps) {
  const at = [...steps, index];
  const path = pathOf(at);
  const wrong = useMistakes(path, row);
  const over = useOver(path);
  const note = `${path}-wrong`;
  const isWrong = Object.keys(wrong).length > 0;
  return (
    <div className="pg-line" role="row" data-row={index} data-over={over || undefined} data-wrong={isWrong || undefined}>
      <button
        type="button" className="pg-grip pg-late" tabIndex={-1} aria-label={`Move ${one} ${index + 1}`} aria-keyshortcuts="ArrowUp ArrowDown Delete" data-tip="Drag to move" data-key="↑ ↓ Del"
        onPointerDown={(e) => dragRow(e, move)}
        onKeyDown={(e) => {
          if (e.key === "ArrowUp" || e.key === "ArrowDown") {
            e.preventDefault();
            move(index, index + (e.key === "ArrowUp" ? -1 : 1), "key");
          } else if (e.key === "Delete" || e.key === "Backspace") {
            e.preventDefault();
            remove(index, "key");
          }
        }}
      ><Icon name="grip" /></button>
      <div className="pg-cells">
        {columns.map((column, i) => {
          const place = column.key === null ? at : [...at, column.key];
          const cell = pathOf(place);
          return (
            <div key={column.key ?? ""} role="cell" className="pg-cell" data-column={i} data-kind={column.kind} data-wide={column.wide || undefined} data-path={cell} data-wrong={!!wrong[cell] || undefined}>
              {column.key === null && <i aria-hidden="true">{index + 1}</i>}
              <Field
                steps={place} value={cellOf(row, column.key) ?? null} like={column.kind} grouping={column.unit?.grouping} hint={column.wide ? "Empty" : undefined} wrongId={wrong[cell] ? note : undefined}
                name={column.key === null ? `${capital(one)} ${index + 1}` : `${column.label}, ${one} ${index + 1}`}
              />
            </div>
          );
        })}
      </div>
      <button type="button" className="pg-remove pg-late" tabIndex={-1} aria-label={`Remove ${one} ${index + 1}`} data-tip={`Remove ${one}`} onClick={(e) => remove(index, e.detail ? "pointer" : "key")}><Icon name="close" /></button>
      {isWrong && <p id={note} className="pg-wrong">{Object.values(wrong).join(" ")}</p>}
    </div>
  );
});

/** The last row of each list. It adds one more. */
export const AddRow = ({ path, onClick, children }: { path: string; onClick: MouseEventHandler<HTMLElement>; children: ReactNode }) => (
  <button type="button" className="pg-add" data-path={path} onClick={onClick}><Icon name="plus" />{children}</button>
);

type Props = {
  steps: Step[];
  rows: unknown[];
  /** An empty entry, made from what the template prints. It gives an empty list its columns. */
  blank?: unknown;
};

export const LineItems = memo(function LineItems({ steps: given, rows, blank }: Props) {
  const path = pathOf(given);
  const steps = useMemo(() => given, [path]);
  const units = useStore((s) => unitsOf(s.template));
  const columns = useSame(columnsOf(rows.length ? rows : blank === undefined ? [""] : [blank], units, bare(path)));
  const box = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(0);
  const [gap, setGap] = useState(10);
  const [size, setSize] = useState(13);

  useLayoutEffect(() => {
    const el = box.current!;
    const measure = () => {
      const cells = el.querySelector(".pg-cells");
      if (!cells) return;
      setWidth(cells.clientWidth);
      setGap(parseFloat(getComputedStyle(cells).columnGap) || 0);
      setSize(parseFloat(getComputedStyle(el.querySelector(".pg-field") ?? el).fontSize));
    };
    measure();
    const watch = new ResizeObserver(measure);
    watch.observe(el);
    return () => watch.disconnect();
  }, [rows.length > 0]);

  const plain = columns[0].key === null;
  const one = singular(String(steps.at(-1)), "row");
  // A digit is wider than most letters.
  const sizes = columns.map(({ kind, chars }) => (kind === "switch" ? 40 : Math.round(chars * size * (kind === "text" ? 0.5 : 0.64)) + (kind === "date" ? 10 : 0)));
  const others = sizes.filter((_, i) => !columns[i].wide);
  const needed = others.reduce((sum, size) => sum + size + gap, 0);
  // When the columns do not fit next to the item, they go on a second line below it. "January" needs less room than a sentence.
  const item = Math.min(9, columns.find(({ wide }) => wide)!.chars * 0.6) * size;
  const folded = !plain && width > 0 && width < needed + item;
  const shown = useMemo(() => (folded ? [...columns].sort((a, b) => Number(b.wide) - Number(a.wide)) : columns), [folded, columns]);
  const grid = plain ? undefined
    : !folded ? columns.map((column, i) => (column.wide ? "minmax(0, 1fr)" : `${sizes[i]}px`)).join(" ")
    : width < needed - gap ? `repeat(auto-fill, minmax(${Math.max(...others)}px, 1fr))` : others.map((size) => `${size}fr`).join(" ");

  const keys = rowKeys(rows);
  const now = () => valueAt(steps) as unknown[];
  const lines = () => box.current!.querySelector<HTMLElement>(".pg-line-rows")!;

  function go(index: number, column: number): boolean {
    const el = lines().children[index]?.querySelector<HTMLInputElement>(`[data-column="${column}"] :is(input, textarea)`);
    el?.focus();
    if (el && el.type !== "checkbox" && el.type !== "date") el.select();
    return !!el;
  }

  function blankRow(): unknown {
    const all = now();
    if (plain) return BLANK[columns[0].kind] ?? "";
    if (!all.length) return structuredClone(blank);
    return Object.fromEntries(columns.map(({ key, kind, wide }) => {
      const first = cellOf(all[0], key);
      // A value that is the same in every line, such as a unit or a tax rate, is most likely right for the next line too.
      const same = !wide && all.length > 1 && isPlain(first) && all.every((row) => cellOf(row, key) === first);
      return [key, same ? first : BLANK[kind] ?? ""];
    }));
  }

  function add(column = 0) {
    const all = now();
    flushSync(() => editRows(steps, [...all, blankRow()]));
    go(all.length, column);
  }

  const remove = useSteady((index: number, how: "key" | "pointer") => {
    removeRow(steps, index, `${capital(one)} ${index + 1}`, how === "pointer" ? (change) => closeGap(lines(), change) : undefined);
    if (how === "pointer") return;
    const next = lines().children[Math.min(index, now().length - 1)];
    (next?.querySelector<HTMLElement>(".pg-grip") ?? box.current!.querySelector<HTMLElement>(".pg-add"))?.focus();
  });

  const move = useSteady((from: number, to: number, how?: "key") => {
    const all = now();
    if (to < 0 || to >= all.length) return;
    const next = all.toSpliced(from, 1);
    next.splice(to, 0, all[from]);
    flushSync(() => editRows(steps, next, (i) => (i === from ? to : i > from && i <= to ? i - 1 : i < from && i >= to ? i + 1 : i)));
    if (how) lines().children[to].querySelector<HTMLElement>(".pg-grip")!.focus();
  });

  function paste(event: ClipboardEvent) {
    const cell = (event.target as Element).closest<HTMLElement>("[data-column]");
    let block = readRows(event.clipboardData.getData("text/plain"));
    if (block.length === 1 && block[0].length === 1) return;
    event.preventDefault();
    const start = Number(cell?.closest<HTMLElement>("[data-row]")?.dataset.row ?? now().length);
    const all = now();
    if (plain) block = block.flat().filter(Boolean).map((text) => [text]);
    // A first row with the names of the columns says where each cell goes.
    const nameOf = (text: string) => label(text.replace(/\s*\(.*$/, "")).toLowerCase();
    const named = block[0].map((text) => shown.findIndex(({ key }) => key !== null && nameOf(text) === nameOf(key)));
    const head = !plain && named.filter((i) => i >= 0).length >= Math.min(2, block[0].length);
    const first = Number(cell?.dataset.column ?? 0);
    const place = (i: number) => shown[head ? named[i] : first + i];
    const drafts: Record<string, Draft> = {};
    const next = [...all];
    const body = head ? block.slice(1) : block;
    body.forEach((texts, r) => {
      const index = start + r;
      const old = index < all.length ? all[index] : blankRow();
      let row: unknown = plain ? old : { ...(old as Row) };
      texts.forEach((text, i) => {
        const column = place(i);
        if (!column || !isPlain(cellOf(row, column.key) ?? null)) return;
        let value: unknown = text;
        if (column.kind === "number") {
          const number = readNumber(text);
          value = number ?? (text ? cellOf(row, column.key) ?? 0 : 0);
          if (number === null && text) drafts[pathOf([...steps, index, ...(plain ? [] : [column.key!])])] = { text, over: value };
        } else if (column.kind === "switch") value = /^(?:true|yes|y|x|1)$/i.test(text);
        if (plain) row = value;
        else (row as Row)[column.key!] = value;
      });
      next[index] = row;
    });
    flushSync(() => editRows(steps, next));
    setDrafts(drafts);
    const lost = Math.max(...block.map((texts) => texts.length)) - block[0].map((_, i) => place(i)).filter(Boolean).length;
    offerUndo(`Pasted ${body.length} ${body.length === 1 ? one : `${one}s`}`, () => {
      dropDrafts(Object.keys(drafts));
      editRows(steps, all, (i) => (i < all.length ? i : null));
    }, { note: !plain && lost > 0 ? `${lost} ${lost === 1 ? "column" : "columns"} had no place in this list.` : undefined });
  }

  function key(event: KeyboardEvent) {
    const field = event.target as HTMLInputElement | HTMLTextAreaElement;
    const cell = field.closest<HTMLElement>("[data-column]");
    if (!cell || event.nativeEvent.isComposing) return;
    const row = Number(cell.closest<HTMLElement>("[data-row]")!.dataset.row);
    const column = Number(cell.dataset.column);
    const text = field instanceof HTMLTextAreaElement ? field : null;
    if (event.key === "Enter") {
      event.preventDefault();
      if (text && (event.shiftKey || event.altKey)) insertText(text, "\n");
      else if (!go(row + 1, column)) add(column);
    } else if (event.key === "Tab" && event.shiftKey && column === 0) {
      event.preventDefault();
      cell.closest("[data-row]")!.querySelector<HTMLElement>(".pg-grip")!.focus();
    } else if ((event.key === "ArrowDown" || event.key === "ArrowUp") && field.type !== "date" && !(event.shiftKey || event.altKey || event.metaKey || event.ctrlKey)) {
      const next = row + (event.key === "ArrowDown" ? 1 : -1);
      if (!text || text.offsetHeight < 48) {
        event.preventDefault();
        go(next, column);
        return;
      }
      // In a text with several lines the caret moves first. When it cannot move any more, the row changes.
      const before = text.selectionStart;
      setTimeout(() => { if (text.selectionStart === before && document.activeElement === text) go(next, column); });
    }
  }

  return (
    <div className="pg-list" ref={box} onKeyDown={key} onPaste={paste} style={{ "--grid": grid } as React.CSSProperties}>
      {rows.length === 0 && <p className="pg-none">No {one}s yet. Add one, or paste rows from a spreadsheet.</p>}
      <div role="table" aria-label={label(String(steps.at(-1)))} data-folded={folded || undefined} className="pg-lines">
        {!plain && rows.length > 0 && (
          <div className="pg-line pg-line-head" role="row">
            <div className="pg-cells">
              {shown.map((column) => <span key={column.key} role="columnheader" className="pg-cell" data-kind={column.kind} data-wide={column.wide || undefined}>{column.label}</span>)}
            </div>
          </div>
        )}
        <div className="pg-line-rows" role="rowgroup">
          {rows.map((row, i) => <Line key={keys[i]} row={row} index={i} steps={steps} columns={shown} one={one} remove={remove} move={move} />)}
        </div>
      </div>
      <AddRow path={path} onClick={() => add()}>Add {one}</AddRow>
    </div>
  );
});

/** A function that stays the same object but always runs the newest code. */
export function useSteady<T extends (...args: never[]) => void>(run: T): T {
  const newest = useRef(run);
  newest.current = run;
  return useMemo(() => ((...args) => newest.current(...args)) as T, []);
}
