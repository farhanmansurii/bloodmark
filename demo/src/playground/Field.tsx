/** One field for one plain value. The value decides what kind of field it is. */

import { useId, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { RichText } from "@bloodmark/react/rich";
import { Button, Icon, Switch } from "@bloodmark/react/ui";
import { edit, setDrafts, useDraft, useMistakes } from "./data";
import { chooseFiles, FONTS, IMAGES, isFont } from "./files";
import { unitsOf } from "./missing";
import { addFiles, useStore } from "./store";
import { bare, digits, inWords, isColour, isDate, isFileName, isInline, kindOf, label, pathOf, plus, readAny, readNumber, touches, type Kind, type Step } from "./values";
import { useView } from "./view";

const LONG = /address|terms|note|description|message|comment|scope|summary|remark|detail/i;
const isFine = (value: unknown) => typeof value === "number" && !Number.isInteger(value);

/** True while the pointer on the page is on a place that prints this value. */
export const useOver = (path: string) => useView((v) => v.over.some((at) => touches(at, path)));

type Props = {
  steps: Step[];
  value: unknown;
  /** What the other cells of the column are, for a cell that is empty. */
  like?: Kind;
  /** Groups the digits of a number as on the page, such as 1,71,000. */
  grouping?: string;
  /** Other numbers of the list have decimals, so the keys change this one in small steps too. */
  fine?: boolean;
  /** The name of a cell, which has no label of its own. */
  name?: string;
  /** What stands in an empty field. */
  hint?: string;
  id?: string;
  wrongId?: string;
};

export function Field({ steps, value, like, grouping, fine = false, name, hint, id, wrongId }: Props) {
  const path = pathOf(steps);
  const draft = useDraft(path, value);
  const empty = value === null || value === "";
  const wasDate = useRef(false);
  wasDate.current ||= isDate(value);
  const small = useRef(false);
  const natural = empty ? (wasDate.current ? "date" : like ?? "text") : kindOf(value);
  // The kind stays while the person types, or the field would be swapped under the caret.
  const [held, setHeld] = useState<{ kind: Kind; open: boolean } | null>(null);
  const kind = held?.kind ?? natural;
  // A value of no kind yet: a plain number becomes a number, anything else a text.
  const open = held?.open ?? (value === null || (like === "number" && typeof value === "string"));

  const shared = {
    id, "aria-label": name, autoComplete: "off", className: "pg-field", placeholder: hint,
    "aria-invalid": wrongId ? true : undefined, "aria-describedby": wrongId,
    onFocus: () => { setHeld({ kind, open }); small.current = fine || isFine(value); },
  };

  if (kind === "switch") return <Switch checked={value === true} onChange={(next) => edit(steps, next)}><span className="bm-hidden">{name}</span></Switch>;
  if (kind === "date") {
    return (
      <span className="pg-date">
        <input {...shared} type="date" value={isDate(value) ? (value as string) : ""} onChange={(e) => edit(steps, e.target.value)} onBlur={() => setHeld(null)} />
        <span aria-hidden="true" data-empty={empty || undefined}>{isDate(value) ? inWords(value as string, !!name) : hint}</span>
      </span>
    );
  }
  if (kind === "number") {
    const text = draft?.text ?? (typeof value === "number" ? digits(value, grouping) : String(value ?? ""));
    return (
      <input
        {...shared} data-number="" inputMode="decimal" enterKeyHint="next" size={Math.max(2, text.length)} value={text}
        onChange={(e) => {
          const text = e.target.value;
          const number = readNumber(text);
          setDrafts({ [path]: empty && !text.trim() ? undefined : { text, over: number ?? value, typing: true } });
          if (number !== null && number !== value) edit(steps, number);
        }}
        onKeyDown={(e) => {
          if (e.key === "Escape") setDrafts({ [path]: undefined });
          const way = e.key === "ArrowUp" ? 1 : e.key === "ArrowDown" ? -1 : 0;
          if (!way || e.altKey === e.shiftKey || e.metaKey || e.ctrlKey) return;
          e.preventDefault();
          small.current ||= isFine(value);
          setDrafts({ [path]: undefined });
          edit(steps, plus(typeof value === "number" ? value : 0, way * (small.current ? 0.1 : 1) * (e.shiftKey ? 10 : 1)));
        }}
        onBlur={() => {
          setHeld(null);
          if (draft) setDrafts({ [path]: readNumber(draft.text) === null ? { ...draft, typing: false } : undefined });
        }}
      />
    );
  }
  if (isInline(value)) {
    // Millions of letters. Nobody reads them, and drawing them would stop the page.
    const size = (value.length * 0.75) / 1e6;
    return <input {...shared} readOnly value={`${isPicture(value) ? "Picture" : "File"}, ${Math.max(0.1, size).toFixed(1)} MB`} />;
  }
  const text = String(value ?? "");
  const long = LONG.test(String(steps.at(-1))) || text.length > 80 || text.includes("\n");
  return (
    <textarea
      {...shared} dir="auto" spellCheck={long} data-long={long || undefined} enterKeyHint={long ? undefined : "next"} rows={text.split("\n").length} value={text}
      onChange={(e) => edit(steps, open ? readAny(e.target.value) : e.target.value)}
      onBlur={() => setHeld(null)}
    />
  );
}

const isPicture = (uri: string) => uri.startsWith("data:image/");

/** Stays true for as long as the field is on screen, so a half-typed colour does not lose its swatch. */
function useOnce(now: boolean): boolean {
  const seen = useRef(false);
  seen.current ||= now;
  return seen.current;
}

const longColour = (value: string) => (/^#[\da-f]{6}$/i.test(value) ? value : /^#[\da-f]{3}$/i.test(value) ? value.replace(/[\da-f]/gi, "$&$&") : "#ffffff");
/** "%" stands at the number, a word has a space. */
const spaced = (sign: string) => /^[\p{L}.]+$/u.test(sign);

/** A text with bold words, links and lists. It has the whole width: its name and its buttons stand in one line, the words below. */
export function RichRow({ steps, value, depth, name = label(String(steps.at(-1))), action }: { steps: Step[]; value: unknown; depth: number; name?: string; action?: ReactNode }) {
  const id = useId();
  const path = pathOf(steps);
  const wrong = useMistakes(path, value)[path];
  const over = useOver(path);
  const Heading = `h${Math.min(6, depth + 3)}` as "h3";
  return (
    <div className="pg-row pg-rich" data-path={path} data-over={over || undefined} data-wrong={!!wrong || undefined} data-late={steps.some(Number.isInteger) || undefined} style={{ "--depth": depth } as CSSProperties}>
      <RichText label={name} title={<Heading className="pg-rich-name">{name}</Heading>} value={String(value ?? "")} onChange={(next) => edit(steps, next)} wrongId={wrong ? id : undefined} />
      {wrong && <p id={id} className="pg-wrong">{wrong}</p>}
      {action}
    </div>
  );
}

/** One row of the ticket: a label, its value, and what is wrong with it. */
export function FieldRow({ steps, value }: { steps: Step[]; value: unknown }) {
  const id = useId();
  const name = label(String(steps.at(-1)));
  const path = pathOf(steps);
  const wrong = useMistakes(path, value)[path];
  const over = useOver(path);
  const colour = useOnce(isColour(value));
  const file = useStore((s) => (isInline(value) ? value : typeof value === "string" ? s.files[value] : undefined));
  const usesFile = useOnce(!!file || isFileName(value));
  const text = typeof value === "string" ? value : "";
  const unit = useStore((s) => (typeof value === "number" ? unitsOf(s.template)[bare(path)] : undefined));
  const { before } = unit ?? {};
  // "Hours" with "40 hours" would say it twice.
  const after = before || name.toLowerCase().includes(unit?.after?.toLowerCase() ?? "") ? undefined : unit?.after;

  async function replace() {
    const [next] = await chooseFiles(isFont(text) ? FONTS : IMAGES);
    if (!next) return;
    await addFiles([next]);
    edit(steps, next.name);
  }

  const row = { className: "pg-row", "data-path": path, "data-over": over || undefined, "data-wrong": !!wrong || undefined };
  if (typeof value === "boolean") return <div {...row}><Switch checked={value} onChange={(next) => edit(steps, next)}>{name}</Switch></div>;
  return (
    <div {...row}>
      <label htmlFor={id}>{name}{(before || after) && <span className="bm-hidden"> in {before ?? after}</span>}</label>
      <div className="pg-value">
        {colour && <input type="color" className="pg-swatch" aria-label={`${name}, pick a colour`} value={longColour(text)} onChange={(e) => edit(steps, e.target.value)} />}
        {usesFile && (file && !isFont(text) ? <img className="pg-lead" src={file} alt="" /> : <span className="pg-lead"><Icon name={isFont(text) ? "text" : "image"} /></span>)}
        {before && <span className="pg-unit" aria-hidden="true">{spaced(before) ? `${before} ` : before}</span>}
        <Field steps={steps} value={value} id={id} hint="Empty" wrongId={wrong ? `${id}-wrong` : undefined} grouping={unit?.grouping} />
        {after && <span className="pg-unit" aria-hidden="true">{spaced(after) ? ` ${after}` : after}</span>}
        {usesFile && <Button kind="ghost" size="s" className={file ? "pg-late" : undefined} onClick={replace}>{file ? "Replace" : "Add file"}</Button>}
        {wrong && <p id={`${id}-wrong`} className="pg-wrong">{wrong}</p>}
      </div>
    </div>
  );
}
