/** Adds a text, a table or a graph that is filled with the data, so nobody has to know the format to start. */

import { useEffect, useId, useMemo, useRef, useState, type KeyboardEvent, type MouseEvent, type ReactNode } from "react";
import { flushSync } from "react-dom";
import { formatJson } from "@bloodmark/core";
import { Icon, Pop, toast } from "@bloodmark/react/ui";
import { blockFor, firstOf, heightOf, listFor, listsIn, placeOn, putElement, ROWS, sheetsIn, tooLong, type Kind, type List, type Sheet } from "./blocks";
import { typeTemplate } from "./Code";
import { offerUndo } from "./data";
import { reveal } from "./desk";
import { addAndTell, chooseFiles, FONTS, IMAGES } from "./files";
import "./insert.css";
import { showProblem } from "./ProblemList";
import { set, setData, settled, useStore } from "./store";
import { isObject, label, type Row } from "./values";
import { look, show } from "./view";

const mouse = matchMedia("(hover: hover) and (pointer: fine)");

/** The pages and the data as values, or the reason why nothing can be added to them. */
function readWork(template: string, text: string): { sheets: Sheet[]; data: Row } | { why: string; where?: "template" | "data" } {
  let root: Row;
  try {
    root = JSON.parse(template);
  } catch {
    return { why: "The template has a mistake.", where: "template" };
  }
  if (root?.kind === "document") return { why: "This file is a document. Only a template takes values from the data." };
  const sheets = sheetsIn(root?.pages);
  if (!sheets.length) return { why: "The template needs a page with elements.", where: "template" };
  try {
    const data = JSON.parse(text || "{}");
    if (isObject(data)) return { sheets, data };
  } catch {
    // The same answer as for data that is only a list or a number.
  }
  return { why: "The data has a mistake.", where: "data" };
}

const NAMES: Record<Kind, string> = { text: "a text", table: "a table", bar: "a bar graph", hbar: "a graph with lying bars", line: "a line graph" };

/** Puts a block under everything on the page in view, and goes there. `chosen` is the path of the list for its rows. */
export async function insert(kind: Kind, chosen?: string | null) {
  // A second click can come before the first block has its place.
  const { template, data: text, boxes, picture } = await settled();
  const work = readWork(template, text);
  if ("why" in work) return void toast(work.why, { note: work.where && "Fix it first, then things can go in.", tone: "problem" });

  let { data } = work;
  let list: List | undefined;
  let isNew = false;
  if (kind !== "text") {
    list = listFor(kind, listsIn(data), chosen);
    if (!list) {
      let path = "rows";
      for (let i = 2; path in data; i += 1) path = `rows${i}`;
      list = { path, rows: ROWS };
      data = { ...data, [path]: ROWS };
      isNew = true;
    }
  }
  const place = placeOn(work.sheets, picture?.pages ?? [], boxes, look().page);
  const reason = list && tooLong(kind, list, place);
  if (reason) return void toast(reason, { note: "Try a line graph or a table.", tone: "problem" });

  const height = heightOf(kind, list, data, place);
  const next = !place.hasRoom(height);
  const block = blockFor(kind, list, data, { ...place, y: next ? place.top : place.y }, height);
  const put = putElement(template, place.sheet, next, block);
  if (isNew) setData(formatJson(data));
  flushSync(() => set({ pane: "template", selected: put.path, field: null }));
  show({ stop: "half" });
  typeTemplate(put.text, `${put.path}.${firstOf(block)}`);
  // Cmd+Z in the code does not reach the data, and a phone has no such key.
  if (isNew || !mouse.matches) {
    offerUndo(`Added ${NAMES[kind]}${isNew ? ", and three rows to the data" : ""}`, () => { typeTemplate(template); if (isNew) setData(text); }, { before: { template, data: text } });
  }

  const now = (await settled()).boxes;
  const page = now.findIndex((list) => list.some(({ id }) => id === put.path));
  if (page >= 0) reveal(page, now[page].find(({ id }) => id === put.path)!);
}

export const insertFile = async () => addAndTell(await chooseFiles([IMAGES, FONTS].join(), true));

const TILES: { kind: Kind | "file"; name: string; art: ReactNode }[] = [
  { kind: "text", name: "Text", art: <path d="M5.5 9.5v-3h17v3M14 6.5v19M10.5 25.5h7M28.5 19.5h14M28.5 25.5h9" /> },
  { kind: "table", name: "Table", art: <path d="M5.5 6.5h37M5.5 12.75h37M5.5 19.25h37M5.5 25.5h37M22.5 6.5v19M32.5 6.5v19" /> },
  { kind: "bar", name: "Bars", art: <path d="M5.5 26.5h37M8.5 26.5v-8h5v8M17.5 26.5v-15h5v15M26.5 26.5v-11h5v11M35.5 26.5v-20h5v20" /> },
  { kind: "hbar", name: "Lying bars", art: <path d="M6.5 3.5v25M6.5 5h34v4h-34M6.5 11h25v4h-25M6.5 17h18v4h-18M6.5 23h10v4h-10" /> },
  { kind: "line", name: "Line", art: <><path d="M5.5 26.5h37M7.5 20.5l9-6 8.5 4L38 8" /><circle cx="39.5" cy="6.75" r="2.25" /></> },
  { kind: "file", name: "Image or font", art: <path d="M9.5 5.5h29a2 2 0 0 1 2 2v17a2 2 0 0 1-2 2h-29a2 2 0 0 1-2-2v-17a2 2 0 0 1 2-2zM15.5 10.75a2 2 0 1 1 0 4 2 2 0 0 1 0-4zM8 23.5l8-5.5 6 4 7-6.5 11 8" /> },
];
const ACROSS = 3;

function Tiles({ close }: { close: () => void }) {
  const template = useStore((s) => s.template);
  const text = useStore((s) => s.data);
  const problems = useStore((s) => s.problems);
  const work = useMemo(() => readWork(template, text), [template, text]);
  const lists = useMemo(() => ("data" in work ? listsIn(work.data) : []), [work]);
  const [chosen, setChosen] = useState<string | null>(null);
  const [near, setNear] = useState<Kind | "file" | null>(null);
  const [added, setAdded] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const reason = useId();

  // With a mouse the tiles stay, so that several things can go in. They have done their work when the pointer leaves, or when someone types in the code.
  useEffect(() => {
    if (!added) return;
    const layer = root.current!.closest("[popover]")!;
    const typed = (event: Event) => { if (!layer.contains(event.target as Node)) close(); };
    layer.addEventListener("pointerleave", close);
    addEventListener("keydown", typed, true);
    return () => {
      layer.removeEventListener("pointerleave", close);
      removeEventListener("keydown", typed, true);
    };
  }, [added]);

  function take(event: MouseEvent, kind: Kind | "file") {
    // The second half of a double-click.
    if (event.detail > 1) return;
    if (kind === "file") {
      close();
      return void insertFile();
    }
    if ("why" in work) return;
    if (event.detail && mouse.matches) setAdded(true);
    else close();
    void insert(kind, chosen);
  }
  function move(event: KeyboardEvent<HTMLElement>) {
    const tiles = [...event.currentTarget.children] as HTMLElement[];
    const at = tiles.indexOf(document.activeElement as HTMLElement);
    const steps: Record<string, number> = { ArrowLeft: at - 1, ArrowRight: at + 1, ArrowUp: at - ACROSS, ArrowDown: at + ACROSS, Home: 0, End: tiles.length - 1 };
    if (!(event.key in steps)) return;
    event.preventDefault();
    tiles[(steps[event.key] + tiles.length) % tiles.length].focus();
  }

  // The tile under the pointer shows which list it takes.
  const from = near && near !== "text" && near !== "file" ? listFor(near, lists, chosen) : lists.find(({ path }) => path === chosen) ?? listFor("table", lists) ?? listFor("bar", lists);
  const problem = "where" in work && problems.find((one) => one.in === work.where && one.level === "error");
  return (
    <div className="pg-insert" ref={root}>
      {"why" in work && (
        <p className="pg-insert-why" id={reason}>
          {work.why} {problem && <button type="button" className="pg-link" onClick={() => { close(); showProblem(problem); }}>{problem.line ? `Go to line ${problem.line}` : "Show it"}</button>}
        </p>
      )}
      {lists.length > 1 && (
        <div className="pg-insert-from" role="radiogroup" aria-label="Rows from">
          <span aria-hidden="true">Rows from</span>
          {lists.map(({ path }) => (
            <label key={path}>
              <input type="radio" name="pg-insert-from" className="bm-hidden" checked={path === from?.path} onChange={() => setChosen(path)} />
              <span>{nameOf(path, lists)}</span>
            </label>
          ))}
        </div>
      )}
      <div
        className="pg-tiles" role="group" aria-label="What to insert" aria-describedby={"why" in work ? reason : undefined}
        onKeyDown={move} onPointerLeave={() => setNear(null)}
        // The second half of a double-click must not take the focus back from the code.
        onMouseDown={(event) => { if (event.detail > 1) event.preventDefault(); }}
      >
        {TILES.map(({ kind, name, art }, i) => (
          <button
            key={kind} type="button" className="pg-tile" data-focus={i ? undefined : ""} aria-disabled={("why" in work && kind !== "file") || undefined}
            onPointerEnter={() => setNear(kind)} onFocus={() => setNear(kind)} onClick={(event) => take(event, kind)}
          >
            <svg viewBox="0 0 48 32" aria-hidden="true">{art}</svg>
            {name}
          </button>
        ))}
      </div>
    </div>
  );
}

/** Two lists with the same name show the group that they are in. */
function nameOf(path: string, lists: List[]): string {
  const last = (one: string) => one.slice(one.lastIndexOf(".") + 1);
  return lists.some((other) => other.path !== path && last(other.path) === last(path)) ? path.split(".").map(label).join(", ") : label(last(path));
}

export function Insert() {
  return (
    <Pop label="Insert a text, a table or a graph" size="s" face={<span className="bm-btn-label"><Icon name="plus" />Insert</span>}>
      {(close) => <Tiles close={close} />}
    </Pop>
  );
}
