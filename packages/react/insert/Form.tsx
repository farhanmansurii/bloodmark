/** The form of a block in the right panel. It is built from the fields that the block names, and every change shows on the page at once. */

import { useEffect, useId, useLayoutEffect, useRef, useState, type ClipboardEvent, type KeyboardEvent, type PointerEvent, type ReactNode } from "react";
import type { Element, Json } from "@bloodmark/editor";
import type { Data, Field, Look } from "../blocks.ts";
import { ColorField } from "../ColorField";
import { FontPicker } from "../fonts/FontPicker";
import { Choice, Group, NumberField, Options } from "../fields";
import { number } from "../geometry.ts";
import { pullRow, type Gap } from "../reorder.ts";
import { useNow, useSession } from "../session.ts";
import { Button, Icon, IconButton, Switch } from "../ui";
import { retype } from "../words.ts";
import { changeBlock, looksOf, withAccent } from "./change.ts";
import { boldOf } from "./look.ts";
import { blockOf, keptOf, write, type Change, type Kept } from "./make.ts";

/** `caret` is where people type in words. */
type Set = (value: Json, done?: boolean, caret?: number) => void;
type ListField = Extract<Field, { type: "list" }>;
const isWords = ({ type }: Field) => ["text", "long", "address", "date"].includes(type);

/** Words in a well. They stay in the field as people type them, also while the block cannot draw them. */
function Line({ field, value, bare, set, onKeyDown, onPaste }: { field: Field; value: string; bare?: boolean; set: Set; onKeyDown?: (event: KeyboardEvent<HTMLElement>) => void; onPaste?: (event: ClipboardEvent) => void }) {
  const session = useSession();
  const { t } = session;
  const [draft, setDraft] = useState<string | null>(null);
  const long = field.type === "long";
  const label = t(field.label);
  const hint = "placeholder" in field && field.placeholder ? t(field.placeholder) : bare ? label : undefined;
  const own = {
    "aria-label": label, placeholder: hint, value: draft ?? value, dir: "auto" as const, autoComplete: "off", onKeyDown, onPaste,
    onFocus: () => setDraft(value),
    onChange: (event: { target: HTMLInputElement | HTMLTextAreaElement }) => { setDraft(event.target.value); set(event.target.value, true, event.target.selectionEnd ?? Infinity); },
    onBlur: () => { setDraft(null); session.editor.endStep(); },
  };
  return (
    <label className="ed-well" data-long={long || undefined}>
      {!bare && <span className="ed-name-in">{label}</span>}
      {long ? <textarea rows={1} {...own} /> : <input type={field.type === "date" ? "date" : "text"} inputMode={field.type === "address" ? "url" : undefined} spellCheck={field.type === "text"} enterKeyHint="done" {...own} />}
    </label>
  );
}

function Input({ field, value, set }: { field: Exclude<Field, ListField>; value: Json | undefined; set: Set }) {
  const { t } = useSession();
  const label = t(field.label);
  if (field.type === "switch") return <Switch checked={value === true} onChange={(on) => set(on)}>{label}</Switch>;
  if (field.type === "color") return <ColorField name={label} label={label} none={field.none && t(field.none)} value={value ?? "none"} onChange={(color, done) => set(color, done)} />;
  if (field.type === "number") {
    const { min, max, step, unit } = field;
    return <div data-half=""><NumberField name={label} label={label} value={number(value)} {...{ min, max, step, unit }} onChange={(next, done) => set(next, done)} /></div>;
  }
  if (field.type === "choice") {
    const options = field.options.map((option) => ({ ...option, label: t(option.label) }));
    const own = { label, value: String(value ?? ""), onChange: (next: string) => set(next) };
    return options.every(({ icon }) => icon) ? <Options {...own} options={options as Parameters<typeof Options>[0]["options"]} /> : <Choice name={label} {...own} options={options} />;
  }
  return <Line field={field} value={String(value ?? "")} set={set} />;
}

/** Points that people can add, move and take away: with the pointer, or with Enter, Backspace, and Alt with an arrow key while they type. */
function List({ field, items, set, order }: { field: ListField; items: Data[]; set: (key: string, value: Json, done?: boolean, caret?: number) => void; order: (items: Data[], from: number[]) => void }) {
  const { t } = useSession();
  const id = useId();
  const list = useRef<HTMLOListElement>(null);
  const [gap, setGap] = useState<(Gap & { from: number }) | null>(null);
  /** The line that gets the focus when it is there. */
  const goal = useRef<[row: number, field: number] | null>(null);
  const inputs = (row: number) => [...(list.current!.children[row]?.querySelectorAll<HTMLElement>("input, textarea") ?? [])];
  useLayoutEffect(() => {
    if (!goal.current) return;
    const [row, at] = goal.current;
    goal.current = null;
    const next = inputs(row);
    next[Math.min(at, next.length - 1)]?.focus();
  }, [items]);

  const all = items.map((_, i) => i);
  /** A new order. -1 is a new point. */
  const arrange = (from: number[], fresh: Data[] = []) => { let n = 0; order(from.map((i) => (i < 0 ? { ...blank, ...fresh[n++] } : items[i])), from); };
  const blank = Object.fromEntries(field.of.map((one) => [one.key, isWords(one) ? "" : one.type === "switch" ? false : one.type === "number" ? one.min ?? 0 : one.type === "choice" ? one.options[0].value : ""])) as Data;
  const add = (at: number) => { goal.current = [at, 0]; arrange([...all.slice(0, at), -1, ...all.slice(at)]); };
  const move = (from: number, to: number) => { const rest = all.filter((i) => i !== from); rest.splice(to, 0, from); arrange(rest); };

  const onKeyDown = (row: number, at: number) => (event: KeyboardEvent<HTMLElement>) => {
    if (event.nativeEvent.isComposing) return;
    const { key, altKey, shiftKey } = event;
    const way = key === "ArrowDown" ? 1 : key === "ArrowUp" ? -1 : 0;
    const long = (event.target as HTMLElement).matches("textarea");
    if (way && altKey) { if (items[row + way]) { goal.current = [row + way, at]; move(row, row + way); } }
    else if (way && !long && !shiftKey) { const next = inputs(row + way); if (next.length) next[at].focus(); }
    else if (key === "Enter" && !shiftKey) add(row + 1);
    else if (key === "Backspace" && items.length > 1 && field.of.filter(isWords).every((one) => !items[row][one.key])) { goal.current = [Math.max(0, row - 1), field.of.length]; arrange(all.filter((i) => i !== row)); }
    else return;
    event.preventDefault();
    event.stopPropagation();
  };
  /** Lines from a list or a table become points of their own, and a tab goes to the next field. */
  const onPaste = (row: number, at: number) => (event: ClipboardEvent) => {
    const lines = event.clipboardData.getData("text/plain").trim().split(/\r?\n/).filter((line) => line.trim());
    if (lines.length < 2) return;
    event.preventDefault();
    const words = field.of.filter(isWords).slice(at);
    const fresh = lines.map((line) => Object.fromEntries(line.replace(/^\s*(?:[-*•]|\d+[.)])\s+/, "").split("\t").slice(0, words.length).map((cell, i) => [words[i].key, cell.trim()])) as Data);
    const isEmpty = field.of.filter(isWords).every((one) => !items[row][one.key]);
    goal.current = [row + lines.length - (isEmpty ? 1 : 0), at];
    arrange([...all.slice(0, isEmpty ? row : row + 1), ...lines.map(() => -1), ...all.slice(row + 1)], fresh);
  };
  function pull(event: PointerEvent, from: number) {
    if (event.button) return;
    event.preventDefault();
    const rows = [...list.current!.children] as HTMLElement[];
    const last = rows[items.length - 1];
    const gaps = [...items.map((_, index) => ({ y: rows[index].offsetTop - 3, index })), { y: last.offsetTop + last.offsetHeight + 3, index: items.length }];
    pullRow(event.nativeEvent, list.current!, gaps, (next) => setGap(next && { ...next, from }), (index) => { const to = index > from ? index - 1 : index; if (to !== from) move(from, to); });
  }
  return (
    <section className="ed-points" aria-labelledby={id}>
      <h4 id={id}>{t(field.label)}</h4>
      <ol ref={list} data-pulling={gap ? "" : undefined}>
        {items.map((item, row) => (
          <li key={row} data-pulled={gap?.from === row || undefined}>
            <div>
              {field.of.map((one, at) => (
                isWords(one) ? <Line key={one.key} field={one} bare value={String(item[one.key] ?? "")} set={(value, done, caret) => set(`${row}.${one.key}`, value, done, caret)} onKeyDown={onKeyDown(row, at)} onPaste={onPaste(row, at)} />
                  : one.type !== "list" && <Input key={one.key} field={one} value={item[one.key]} set={(value, done) => set(`${row}.${one.key}`, value, done)} />
              ))}
            </div>
            <span className="ed-point-acts">
              <IconButton size="s" icon="close" label={t("Remove")} onClick={() => arrange(all.filter((i) => i !== row))} />
              <span className="ed-grip" aria-hidden="true" onPointerDown={(event) => pull(event, row)}><Icon name="grip" /></span>
            </span>
          </li>
        ))}
        {gap && <li className="ed-drop" role="presentation" style={{ top: gap.y, left: 4 }} />}
      </ol>
      <Button size="s" kind="ghost" icon="plus" onClick={() => add(items.length)}>{t(field.add)}</Button>
    </section>
  );
}

/** Bold words and links of a list go along with their point. */
function carried(marks: Kept["marks"], key: string, from: number[]): Kept["marks"] {
  if (!marks) return;
  const own = Object.entries(marks).filter(([name]) => name.startsWith(`${key}.`));
  const next: Record<string, Json> = Object.fromEntries(own.map(([name]) => [name, null]));
  for (const [name, mark] of own) {
    const [, row, ...rest] = name.split(".");
    const to = from.indexOf(Number(row));
    if (to >= 0) next[[key, to, ...rest].join(".")] = mark;
  }
  return next;
}

export function BlockForm({ el }: { el: Element }) {
  const session = useSession();
  const { t } = session;
  const id = el.id!;
  const { form = [] } = blockOf(session, el)!;
  const { data } = keptOf(el)!;
  const root = useRef<HTMLDivElement>(null);
  const [wrong, setWrong] = useState<string | null>(null);
  useEffect(() => {
    session.form = () => {
      root.current!.scrollIntoView({ block: "nearest" });
      root.current!.querySelector<HTMLElement>("input:not([type=checkbox]), textarea, button")?.focus();
    };
    return () => { session.form = null; };
  }, []);

  const say = (error: Error) => setWrong(t(error.message));
  function change(next: (kept: Kept) => Change, done = true) {
    try {
      const drawn = changeBlock(session, id, next, done);
      setWrong(null);
      Promise.resolve(drawn).catch(say);
    } catch (error) { say(error as Error); }
  }
  const set = (key: string) => (value: Json, done?: boolean, caret = Infinity) => change((kept) => {
    const mark = kept.marks?.[key];
    return { data: write(kept.data as unknown as Json, key, value) as unknown as Data, marks: mark ? { [key]: retype(mark as never, String(value), caret) as unknown as Json } : undefined };
  }, done);
  return (
    <div className="ed-form" ref={root}>
      {form.map((field) => (
        field.type === "list"
          ? <List key={field.key} field={field} items={(data[field.key] ?? []) as Data[]} set={(key, ...rest) => set(`${field.key}.${key}`)(...rest)} order={(items, from) => change(({ marks }) => ({ data: { [field.key]: items as unknown as Json }, marks: carried(marks, field.key, from) }))} />
          : <Input key={field.key} field={field} value={data[field.key]} set={set(field.key)} />
      ))}
      {wrong && <p className="ed-wrong" role="status"><Icon name="warning" />{wrong}</p>}
    </div>
  );
}

/** What a code holds and how it looks. Phones need dark lines on a light ground. */
export function CodeLook({ el, children }: { el: Element; children: ReactNode }) {
  const session = useSession();
  const { t } = session;
  const kinds = [{ value: "code128", label: t("Any letters") }, { value: "ean13", label: "EAN-13" }, { value: "ean8", label: "EAN-8" }];
  const safe = [{ value: "L", label: t("Low") }, { value: "M", label: t("Normal") }, { value: "Q", label: t("High") }, { value: "H", label: t("Highest") }];
  return (
    <>
      <Line key={el.id} field={{ key: "text", label: el.type === "qr" ? "Address or words" : "Number or words", type: "long" }} bare value={String(el.text ?? "")} set={(text) => session.patch({ text })} />
      {el.type === "qr" ? <Choice name={t("Safety")} label={t("How much of it may get dirty")} value={String(el.level ?? "M")} options={safe} onChange={(level) => session.patch({ level })} />
        : <Choice name={t("Kind")} label={t("Kind")} value={String(el.kind ?? "code128")} options={kinds} onChange={(kind) => session.patch({ kind })} />}
      <ColorField name={t("Lines")} label={t("Colour of the lines")} value={el.color ?? "#000000"} onChange={(color, done) => session.patch({ color }, done)} />
      <ColorField name={t("Ground")} label={t("Ground")} none={t("None")} value={el.fill ?? "none"} onChange={(fill, done) => session.patch({ fill }, done)} />
      {el.type === "barcode" && <Switch checked={el.label === true} onChange={(label) => session.patch({ label })}>{t("Words below")}</Switch>}
      {children}
    </>
  );
}

/** The colours and letters that a block draws with. `children` stand beside the size. */
export function BlockLook({ el, children }: { el: Element; children: ReactNode }) {
  const session = useSession();
  const { t } = session;
  const doc = useNow((s) => s.doc);
  const { look } = keptOf(el)!;
  const uses = looksOf(session, el);
  const change = (next: Partial<Look>, done = true) => void changeBlock(session, el.id!, () => ({ look: next }), done);
  const colour = (key: "accent" | "soft" | "ink", name: string) => uses.has(key) && (
    <ColorField name={t(name)} label={t(name)} value={look[key]} onChange={(value, done) => change(key === "accent" ? withAccent(look, value) : { [key]: value }, done)} />
  );
  return (
    <>
      {colour("accent", "Colour")}
      {colour("soft", "Ground")}
      {colour("ink", "Words")}
      {(uses.has("font") || uses.has("bold")) && <div className="ed-choice"><FontPicker value={look.font} onPick={(font) => change({ font, bold: session.hasFont(`${font} Bold`) ? `${font} Bold` : boldOf(doc, font) })} /></div>}
      <div className={uses.has("size") ? "ed-pair" : "ed-fields"}>
        {uses.has("size") && <NumberField name={t("Size")} label={t("Size of the letters")} value={look.size} unit=" pt" min={4} max={96} onChange={(size, done) => change({ size }, done)} />}
        {children}
      </div>
    </>
  );
}
