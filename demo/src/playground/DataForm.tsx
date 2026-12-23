/** The data as a form. The fields come from the data itself, so any data works. */

import { useEffect, useMemo, useRef, type FocusEvent, type KeyboardEvent, type MouseEvent, type PointerEvent, type ReactNode } from "react";
import { flushSync } from "react-dom";
import { selectIn, wordsIn } from "@bloodmark/react/rich";
import { Button, Icon } from "@bloodmark/react/ui";
import { editRows, emptyList, read, removeRow, rowKeys, shapeOf, valueAt, write } from "./data";
import { boxAt } from "./desk";
import { FieldRow, RichRow } from "./Field";
import { AddRow, LineItems } from "./LineItems";
import { blankEntry, missingFields, richPaths, unitsOf, withFields } from "./missing";
import { NumberGrid } from "./NumberGrid";
import { letterUnder } from "./rich";
import { focusField, get, selectElement, set, useStore } from "./store";
import { bare, capital, isInline, isObject, isPlain, kindOf, label, pathOf, singular, touches, within, type Row, type Step } from "./values";
import { look, show, useView } from "./view";
import { piecesOf } from "./words";

const FIELD = "input:not([type=color], .bm-format-address), textarea, [contenteditable]";
const SHORT = "textarea:not([data-long]), input[type=text], input:not([type])";
/** Shows on the page where a value prints, while the pointer is on its row. */
const aim = (path: string | null) => show({ aim: path });
const showInJson = (path: string) => set({ dataView: "json", field: path, selected: null, jump: get().jump + 1 });

/** A text that the page reads as Markdown. A number in its place keeps its own field. */
const isRich = (paths: Set<string>, steps: Step[], value: unknown) => (value === null || typeof value === "string") && paths.has(bare(pathOf(steps))) && !isInline(value);

/** The first field on screen for one of these data paths. An empty list has only its "Add" button. */
function fieldFor(form: HTMLElement, paths: string[]): HTMLElement | undefined {
  const all = [...form.querySelectorAll<HTMLElement>("[data-path]")];
  for (const part of [all.filter((el) => el.tagName !== "BUTTON"), all]) {
    for (const path of paths) {
      const found = part.find((el) => el.dataset.path === path) ?? part.find((el) => touches(bare(path), el.dataset.path!));
      if (found) return found.querySelector<HTMLElement>(FIELD) ?? found;
    }
  }
}

/** The whole row is the target. A click next to a value puts the caret behind it. */
function point(event: MouseEvent) {
  const at = event.target as Element;
  if (event.button || at.closest("input, textarea, button, .bm-switch, [contenteditable]")) return;
  const field = at.closest("[data-path]")?.querySelector<HTMLInputElement>(FIELD);
  if (!field) return;
  event.preventDefault();
  field.focus();
  if (field.value !== undefined && field.type !== "date") field.setSelectionRange(field.value.length, field.value.length);
}
function hover(event: PointerEvent) {
  const at = (event.target as Element).closest<HTMLElement>("[data-path]");
  // Between two cells of a line, the mark on the page stays where it is.
  if (event.pointerType === "mouse" && (at || !(event.target as Element).closest(".pg-line"))) aim(at?.dataset.path ?? null);
}

function goTo(field: HTMLElement | undefined) {
  if (!field) return;
  field.scrollIntoView({ block: "nearest" });
  field.focus({ preventScroll: true });
  // A long text keeps its words until someone selects them.
  if (field.matches(SHORT)) (field as HTMLInputElement).select();
}

const ruler = document.createElement("canvas").getContext("2d");
/** Puts the caret of a long text at the word on the page that someone clicked. */
function goToWord(field: HTMLElement | undefined, click: globalThis.MouseEvent | null) {
  const plain = field instanceof HTMLTextAreaElement ? field : null;
  if (!field || !click || performance.now() - click.timeStamp > 500 || !(plain ? plain.dataset.long : field.isContentEditable)) return;
  const { boxes, picture } = get();
  const found = boxAt(boxes, click.clientX, click.clientY, 3);
  if (!found || !picture) return;
  const { box: { x, y, w, h }, page } = found;
  const pieces = piecesOf(picture.pages[page]).filter(({ box }) => box.x > x - 2 && box.y > y - 4 && box.x < x + w && box.y + box.h < y + h + 4);
  const letter = letterUnder(plain?.value ?? wordsIn(field), pieces, found.x, found.y, ruler ? (text) => ruler.measureText(text).width : undefined);
  if (letter === null) return;
  if (plain) return plain.setSelectionRange(letter, letter);
  selectIn(field, letter, letter);
  getSelection()!.anchorNode?.parentElement?.scrollIntoView({ block: "nearest" });
}
function enter({ target, relatedTarget }: FocusEvent<HTMLElement>) {
  focusField(target.closest<HTMLElement>("[data-path]")?.dataset.path ?? null);
  // The Tab key selects the text, like Enter. A click and a window that comes back leave the caret where it is.
  if (!relatedTarget || target.matches(":active")) return;
  if (target.matches(SHORT)) (target as HTMLInputElement).select();
  else if (target.isContentEditable) {
    getSelection()!.selectAllChildren(target.lastElementChild ?? target);
    getSelection()!.collapseToEnd();
  }
}

const JsonLink = ({ steps, children }: { steps: Step[]; children: string }) => <button type="button" className="pg-link" onClick={() => showInJson(pathOf(steps))}>{children}</button>;

function Part({ steps, value, depth }: { steps: Step[]; value: unknown; depth: number }) {
  const key = String(steps.at(-1));
  const kind = kindOf(value);
  const rich = useStore((s) => isRich(richPaths(s.template), steps, value));
  const unit = useStore((s) => (kind === "list" ? unitsOf(s.template)[`${bare(pathOf(steps))}[]`] : undefined));
  if (kind === "group") {
    return (
      <Group title={label(key)} depth={depth}>
        <Parts steps={steps} value={value as Row} depth={depth + 1} />
        {!Object.keys(value as Row).length && <p className="pg-none">No fields in it. <JsonLink steps={steps}>Add some in the JSON</JsonLink></p>}
      </Group>
    );
  }
  if (kind === "list") {
    const sign = unit?.before ?? unit?.after;
    return <Group title={sign ? `${label(key)} (${sign})` : label(key)} count={(value as unknown[]).length} depth={depth}><List steps={steps} rows={value as unknown[]} depth={depth} /></Group>;
  }
  if (kind === "json") {
    return (
      <Group title={label(key)} depth={depth}>
        <p className="pg-none">A list with lists in it has no form. <JsonLink steps={steps}>Change it in the JSON</JsonLink></p>
      </Group>
    );
  }
  return rich ? <RichRow steps={steps} value={value} depth={depth} /> : <FieldRow steps={steps} value={value} />;
}

const Parts = ({ steps, value, depth }: { steps: Step[]; value: Row; depth: number }) =>
  Object.entries(value).map(([key, child]) => <Part key={key} steps={[...steps, key]} value={child} depth={depth} />);

function Group({ title, count, depth, action, children }: { title: string; count?: number; depth: number; action?: ReactNode; children: ReactNode }) {
  const Heading = `h${Math.min(6, depth + 3)}` as "h3";
  return (
    <div className="pg-group" role="group" aria-label={title} style={{ "--depth": depth } as React.CSSProperties}>
      <div className="pg-group-head"><Heading>{title}{count ? <span className="pg-count">{count}</span> : null}</Heading>{action}</div>
      {children}
    </div>
  );
}

/** A list of plain values or of simple rows is a table. Rows with more in them, such as a long text with a look, stand below each other. */
function List({ steps, rows, depth }: { steps: Step[]; rows: unknown[]; depth: number }) {
  const rich = useStore((s) => richPaths(s.template));
  const template = useStore((s) => (rows.length ? "" : s.template));
  const blank = useMemo(() => {
    if (rows.length) return;
    const last = shapeOf(rows);
    return last === undefined ? blankEntry(template, bare(pathOf(steps))) : emptied(last);
  }, [rows, template]);
  const deep = [...rows, blank].some((row, i) => (isObject(row) ? Object.entries(row).some(([key, value]) => !isPlain(value) || isRich(rich, [...steps, i, key], value)) : isRich(rich, [...steps, i], row)));
  const isNumber = (value: unknown) => typeof value === "number";
  if (rows.length ? rows.some(isNumber) && rows.every((value) => value === null || isNumber(value)) : isNumber(blank)) return <NumberGrid steps={steps} rows={rows} />;
  if (!deep) return <LineItems steps={steps} rows={rows} blank={blank} />;

  const one = singular(String(steps.at(-1)), "entry");
  const keys = rowKeys(rows);
  function remove(index: number, { currentTarget }: MouseEvent) {
    const list = currentTarget.closest(".pg-rich, .pg-group")!.parentElement!;
    removeRow(steps, index, `${capital(one)} ${index + 1}`);
    const left = list.querySelectorAll<HTMLElement>(":scope > :is(.pg-rich, .pg-group > .pg-group-head) > .pg-remove");
    (left[Math.min(index, left.length - 1)] ?? list.querySelector<HTMLElement>(".pg-add"))?.focus();
  }
  function add({ currentTarget }: MouseEvent) {
    const all = valueAt(steps) as unknown[];
    flushSync(() => editRows(steps, [...all, emptied(all.at(-1) ?? blank)]));
    goTo(currentTarget.previousElementSibling?.querySelector<HTMLElement>(FIELD) ?? undefined);
  }
  return (
    <>
      {rows.map((row, i) => {
        const name = `${capital(one)} ${i + 1}`;
        const bin = <button type="button" className="pg-remove pg-late" aria-label={`Remove ${one} ${i + 1}`} data-tip={`Remove ${one}`} onClick={(e) => remove(i, e)}><Icon name="close" /></button>;
        return isObject(row)
          ? <Group key={keys[i]} title={name} depth={depth + 1} action={bin}><Parts steps={[...steps, i]} value={row} depth={depth + 2} /></Group>
          : <RichRow key={keys[i]} steps={[...steps, i]} value={row} depth={depth + 1} name={name} action={bin} />;
      })}
      <AddRow path={pathOf(steps)} onClick={add}>Add {one}</AddRow>
    </>
  );
}

/** The same shape with nothing filled in. */
function emptied(value: unknown): unknown {
  if (Array.isArray(value)) return isObject(value[0]) ? [emptied(value[0])] : emptyList(value[0] ?? shapeOf(value));
  if (isObject(value)) return Object.fromEntries(Object.entries(value).map(([key, child]) => [key, emptied(child)]));
  return typeof value === "number" ? 0 : typeof value === "boolean" ? false : value === null ? null : "";
}

/** Plain values that stand next to each other become one group without a heading. */
function sections(root: Row, rich: Set<string>): ReactNode[] {
  const parts: ReactNode[] = [];
  let run: ReactNode[] = [];
  const close = () => {
    if (run.length) parts.push(<div key={`plain ${parts.length}`} className="pg-group">{run}</div>);
    run = [];
  };
  for (const [key, value] of Object.entries(root)) {
    const part = <Part key={key} steps={[key]} value={value} depth={0} />;
    if (isPlain(value) && !isRich(rich, [key], value)) run.push(part);
    else {
      close();
      parts.push(part);
    }
  }
  close();
  return parts;
}

export function DataForm() {
  const text = useStore((s) => s.data);
  const template = useStore((s) => s.template);
  const jump = useStore((s) => s.jump);
  // The check knows about conditions, so a field in a part that is not printed does not count as missing.
  const unknown = useStore((s) => s.problems.some((p) => p.code === "unknown_name"));
  const mistake = useStore((s) => s.problems.find((p) => p.in === "data" && p.code === "bad_json"));
  const form = useRef<HTMLFormElement>(null);
  const seen = useRef(0);

  // Something on the page that no data goes into, such as a line.
  const fixed = useStore((s) => s.selected);
  const isFixed = useView((v) => !!fixed && v.pick === fixed && !v.made.length);

  const root = useMemo(() => {
    try {
      return read(text);
    } catch {
      return undefined;
    }
  }, [text]);
  const missing = useMemo(() => (unknown && isObject(root) ? missingFields(template, root) : []), [unknown, template, root]);

  useEffect(() => () => aim(null), []);
  const click = useRef<globalThis.MouseEvent>(null);
  useEffect(() => {
    const keep = (event: globalThis.MouseEvent) => { click.current = event; };
    document.addEventListener("click", keep, true);
    return () => document.removeEventListener("click", keep, true);
  }, []);
  useEffect(() => {
    if (seen.current === jump || !form.current) return;
    seen.current = jump;
    const { field, selected } = get();
    const found = fieldFor(form.current, field ? [field] : selected ? look().made : []);
    goTo(found);
    goToWord(found, click.current);
  }, [jump]);

  if (!isObject(root)) {
    return (
      <div className="pg-form pg-stop">
        <h3>{root === undefined ? "The data has a mistake" : "This data has no fields"}</h3>
        <p>{root === undefined ? `${mistake?.message ?? "It is not complete JSON."} ${mistake?.hint ?? ""}` : "Data starts with { and gives each value a name."}</p>
        <Button onClick={() => showInJson("")}>{mistake?.line ? `Go to line ${mistake.line}` : "Open the JSON"}</Button>
      </div>
    );
  }

  function addMissing() {
    flushSync(() => write(withFields(root, missing)));
    goTo(fieldFor(form.current!, [missing[0].path]));
  }
  function key(event: KeyboardEvent) {
    const field = event.target as HTMLElement;
    if (event.key !== "Enter" || event.defaultPrevented || event.nativeEvent.isComposing || event.shiftKey || field.dataset.long || !field.matches("input, textarea")) return;
    event.preventDefault();
    const all = [...form.current!.querySelectorAll<HTMLElement>(FIELD)];
    goTo(all[all.indexOf(field) + 1]);
  }

  return (
    <>
    <form
      ref={form} className="pg-form" aria-label="Data" data-scroller="" autoComplete="off"
      onSubmit={(e) => e.preventDefault()} onKeyDown={key} onMouseDown={point} onPointerOver={hover} onPointerLeave={() => aim(null)}
      onFocus={enter} onBlur={() => focusField(null)}
    >
      {missing.length > 0 && (
        <div className="pg-missing">
          <h3>{missing.length === 1 ? "1 field is missing" : `${missing.length} fields are missing`}</h3>
          <p>The template prints {listed(missing.map(({ path }) => within(label(path.replace(/(\w+)\[\]/g, (_, list) => singular(list))))))}.</p>
          <Button icon="plus" onClick={addMissing}>{missing.length === 1 ? "Add the field" : `Add ${missing.length} fields`}</Button>
        </div>
      )}
      {sections(root, richPaths(template))}
      {missing.length === 0 && !Object.keys(root).length && <p className="pg-none">The template does not ask for any data.</p>}
    </form>
    <div className="pg-fixed" role="status">
      {isFixed && <><p>This part comes from the template, not from the data.</p><Button size="s" icon="code" onClick={() => { set({ pane: "template" }); selectElement(fixed); }}>Show in template</Button></>}
    </div>
    </>
  );
}

const listed = (names: string[]) => (names.length > 8 ? `${names.slice(0, 7).join(", ")} and ${names.length - 7} more` : names.length > 1 ? `${names.slice(0, -1).join(", ")} and ${names.at(-1)}` : names[0]);
