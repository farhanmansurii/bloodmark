/** A small editor for JSON. A real text field takes the typing, so undo, input methods and screen readers work. The coloured lines are a drawing on top of it. */

import { memo, useEffect, useId, useImperativeHandle, useLayoutEffect, useMemo, useRef, useState, type KeyboardEvent, type ReactNode, type Ref } from "react";
import { flushSync } from "react-dom";
import { formatJson, lineAt, mapJson, pathAt, type Problem } from "@bloodmark/core";
import { Button, toast } from "@bloodmark/react/ui";
import "./code.css";
import { placeholderAt, type Choice } from "./suggest";
import { insertText } from "./typing";

export type Editor = {
  /** Puts the caret at a place in the text and shows it. With `end` it selects the letters up to there. */
  goTo: (offset: number, end?: number) => void;
  /** Types the difference to another text. The browser can undo it. */
  replace: (text: string) => void;
};

type Props = {
  ref?: Ref<Editor>;
  name: string;
  text: string;
  /** What "Copy" copies, when `text` is a shorter version of it. */
  full?: string;
  /** Without it, the text is read only. */
  onChange?: (text: string) => void;
  problems?: Problem[];
  /** First and last line of the part that belongs to the selection, counted from 0. */
  lit?: [number, number] | null;
  onCaret?: (offset: number) => void;
  /** The list that opens while someone types a placeholder. Only a template has placeholders. */
  choices?: (word: string, offset: number) => Choice[];
  /** Gets the text as it would be after a paste, and may return a better one. */
  onPaste?: (next: string) => string | null;
  children?: ReactNode;
};

const TOKEN = /("(?:\\.|[^"\\])*"?)(\s*:)?|-?\d[\d.eE+-]*|\b(?:true|false|null)\b/g;
const NONE: Problem[] = [];
const fine = matchMedia("(pointer: fine)");

const Line = memo(function Line({ text, blanks }: { text: string; blanks: boolean }) {
  // A line this long is not JSON that someone reads.
  if (text.length > 4000) return <div>{text}</div>;
  const parts: ReactNode[] = [];
  let at = 0;
  for (const { 0: all, 1: string, 2: colon, index } of text.matchAll(TOKEN)) {
    parts.push(text.slice(at, index));
    at = index + all.length;
    if (!string) parts.push(<span key={index} data-is="number">{all}</span>);
    else if (colon) parts.push(<span key={index} data-is="key">{string}</span>, colon);
    else parts.push(<span key={index} data-is="text">{blanks && string.includes("{{") ? string.split(/(\{\{.*?(?:\}\}|$))/).map((part, i) => (i % 2 ? <mark key={i}>{part}</mark> : part)) : string}</span>);
  }
  return <div>{parts}{text.slice(at)}</div>;
});

/** Letters of other scripts can be twice as wide as a digit. */
const widthOf = (line: string) => line.length + (/[^\x00-\u024f]/.test(line) ? line.length : 0);

export function CodeEditor({ ref, name, text, full = text, onChange, problems = NONE, lit, onCaret, choices, onPaste, children }: Props) {
  const help = useId();
  const list = useId();
  const scroller = useRef<HTMLDivElement>(null);
  const area = useRef<HTMLTextAreaElement>(null);
  const drawing = useRef<HTMLDivElement>(null);
  const menu = useRef<HTMLDivElement>(null);
  const leaving = useRef(false);
  const seen = useRef("");
  const [view, setView] = useState({ first: 0, last: 60 });
  const [caretLine, setCaretLine] = useState(-1);
  const [tabbed, setTabbed] = useState(false);
  const [open, setOpen] = useState<{ from: number; to: number; closed: boolean; choices: Choice[]; active: number } | null>(null);

  const lines = useMemo(() => text.split("\n"), [text]);
  // In steps of 8 letters, because the browser lays out the whole text again when its width changes.
  const widest = useMemo(() => Math.ceil((lines.reduce((most, line) => Math.max(most, widthOf(line)), 0) + 1) / 8) * 8, [lines]);
  const byLine = useMemo(() => {
    const map = new Map<number, Problem[]>();
    for (const problem of problems) if (problem.line) map.set(problem.line, [...(map.get(problem.line) ?? []), problem]);
    return map;
  }, [problems]);

  const lineHeight = () => parseFloat(getComputedStyle(area.current!).lineHeight);
  function look() {
    const { scrollTop, clientHeight } = scroller.current!;
    const step = 12 * lineHeight();
    const first = Math.max(0, Math.floor(scrollTop / step) - 1) * 12;
    const last = (Math.ceil((scrollTop + clientHeight) / step) + 1) * 12;
    setView((old) => (old.first === first && old.last === last ? old : { first, last }));
  }
  useLayoutEffect(() => {
    look();
    const watch = new ResizeObserver(look);
    watch.observe(scroller.current!);
    return () => watch.disconnect();
  }, []);

  /** Scrolls only when the place is not on screen. `calm` puts it at a third of the height, for a jump from somewhere else. */
  function reveal(offset: number, calm = false) {
    const box = scroller.current!;
    const { value } = area.current!;
    const { line, column } = lineAt(value, offset);
    const unit = lineHeight();
    const top = (line - 1) * unit;
    const room = box.clientHeight - unit * 2.5;
    if (top < box.scrollTop || top > box.scrollTop + room) box.scrollTop = calm ? top - box.clientHeight / 3 : top < box.scrollTop ? top : top - room;
    const letter = unit * 0.36;
    const from = offset - column + 1;
    const left = widthOf(value.slice(from, offset)) * letter;
    const seen = box.clientWidth - drawing.current!.parentElement!.offsetLeft - letter * 4;
    if (left >= box.scrollLeft && left <= box.scrollLeft + seen) return;
    // No further than the end of the line needs, so that a short line keeps its first words.
    const end = widthOf(value.slice(from).split("\n", 1)[0]) * letter;
    box.scrollLeft = left < seen ? 0 : Math.min(left - seen / 2, end - seen);
  }

  useLayoutEffect(() => {
    const el = area.current!;
    // The field grows with its text. It must never scroll by itself, or the drawing would not fit on it.
    el.scrollTop = 0;
    el.scrollLeft = 0;
    if (document.activeElement === el) {
      if (el.selectionStart === el.selectionEnd) reveal(el.selectionEnd);
    } else if (seen.current !== text && fine.matches) el.setSelectionRange(0, 0); // A text from elsewhere leaves the caret at its end, and the Tab key would scroll there.
    seen.current = text;
  }, [text]);

  function replace(next: string) {
    const el = area.current!;
    const { value } = el;
    if (next === value) return;
    // Typing opens the keyboard of a phone, and nobody asked for it.
    if (!fine.matches) return flushSync(() => onChange?.(next));
    let from = 0;
    while (value[from] === next[from]) from += 1;
    let same = 0;
    while (same < Math.min(value.length, next.length) - from && value.at(-1 - same) === next.at(-1 - same)) same += 1;
    el.setSelectionRange(from, value.length - same);
    insertText(el, next.slice(from, next.length - same));
  }
  function goTo(offset: number, end = offset) {
    const el = area.current!;
    el.setSelectionRange(offset, end);
    if (fine.matches) el.focus({ preventScroll: true });
    reveal(offset, true);
    look();
  }
  useImperativeHandle(ref, () => ({ goTo, replace }));

  /* The list of fields and functions */

  function suggest() {
    const { value, selectionStart: caret, selectionEnd } = area.current!;
    const blank = choices && caret === selectionEnd ? placeholderAt(value, caret) : null;
    if (!blank) return setOpen(null);
    const word = /[\w.]*$/.exec(value.slice(blank.from, caret))![0];
    const found = choices!(word, caret);
    setOpen(found.length ? { from: caret - word.length, to: caret, closed: blank.closed, choices: found, active: 0 } : null);
  }
  function take(choice: Choice) {
    const el = area.current!;
    const { from, to, closed } = open!;
    const isFunction = choice.kind === "function";
    el.setSelectionRange(from, to);
    insertText(el, choice.name + (isFunction ? "()" : "") + (closed ? "" : "}}"));
    if (!isFunction) return setOpen(null);
    const caret = from + choice.name.length + 1;
    el.setSelectionRange(caret, caret);
    suggest();
  }
  useLayoutEffect(() => {
    const el = menu.current;
    if (!el) return;
    if (!open) return el.hidePopover();
    el.showPopover();
    const before = area.current!.value.slice(0, open.to);
    const column = before.length - before.lastIndexOf("\n") - 1;
    const line = drawing.current!.children[before.split("\n").length - 1 - view.first];
    if (!line) return setOpen(null);
    const walker = document.createTreeWalker(line, NodeFilter.SHOW_TEXT);
    let left = column;
    while (walker.nextNode() && left > walker.currentNode.textContent!.length) left -= walker.currentNode.textContent!.length;
    const range = document.createRange();
    range.setStart(walker.currentNode, Math.max(0, left - 1));
    range.setEnd(walker.currentNode, left);
    const caret = range.getBoundingClientRect();
    const below = caret.bottom + el.offsetHeight + 12 < innerHeight;
    el.style.top = `${below ? caret.bottom + 4 : caret.top - el.offsetHeight - 4}px`;
    el.style.left = `${Math.max(8, Math.min(caret.left - 8, innerWidth - el.offsetWidth - 8))}px`;
    el.querySelector('[aria-selected="true"]')?.scrollIntoView({ block: "nearest" });
  }, [open, view]);

  /* Keys */

  function indent(back: boolean) {
    const el = area.current!;
    const { value, selectionStart: a, selectionEnd: b } = el;
    const from = value.lastIndexOf("\n", a - 1) + 1;
    if (!back && a === b) return insertText(el, " ".repeat(2 - ((a - from) % 2)));
    const end = value.indexOf("\n", b);
    const to = end < 0 ? value.length : end;
    const old = value.slice(from, to);
    const next = back ? old.replace(/^ {1,2}/gm, "") : old.replace(/^(?=.)/gm, "  ");
    if (next === old) return;
    const first = next.split("\n")[0].length - old.split("\n")[0].length;
    el.setSelectionRange(from, to);
    insertText(el, next);
    el.setSelectionRange(Math.max(from, a + first), b + next.length - old.length);
  }
  function newLine() {
    const el = area.current!;
    const { value, selectionStart: a, selectionEnd: b } = el;
    const before = value.slice(value.lastIndexOf("\n", a - 1) + 1, a);
    const pad = /^\s*/.exec(before)![0];
    if (!/[{[]\s*$/.test(before)) return insertText(el, `\n${pad}`);
    const closes = /^[^\S\n]*[}\]]/.test(value.slice(b));
    insertText(el, `\n${pad}  ${closes ? `\n${pad}` : ""}`);
    const caret = a + pad.length + 3;
    el.setSelectionRange(caret, caret);
  }
  function key(event: KeyboardEvent) {
    if (event.nativeEvent.isComposing) return;
    if (open) {
      const by = event.key === "ArrowDown" ? 1 : event.key === "ArrowUp" ? -1 : 0;
      if (by) setOpen({ ...open, active: (open.active + by + open.choices.length) % open.choices.length });
      else if (event.key === "Enter" || event.key === "Tab") take(open.choices[open.active]);
      else if (event.key === "Escape") setOpen(null);
      else return;
      event.preventDefault();
      event.stopPropagation();
      return;
    }
    if (event.key === "Escape") leaving.current = true;
    else if (event.key === "Tab" && !leaving.current && onChange && !event.ctrlKey && !event.altKey && !event.metaKey) {
      event.preventDefault();
      setTabbed(true);
      indent(event.shiftKey);
    } else if (event.key === "Enter" && onChange && !event.metaKey && !event.ctrlKey) {
      event.preventDefault();
      newLine();
    }
    if (event.key !== "Escape" && event.key !== "Shift") leaving.current = false;
  }

  function caretMoved() {
    const el = area.current!;
    const { line } = lineAt(el.value, el.selectionEnd);
    setCaretLine(line - 1);
    if (el.selectionStart === el.selectionEnd) reveal(el.selectionEnd);
    if (open && (el.selectionEnd < open.from || el.selectionEnd > open.to)) setOpen(null);
    onCaret?.(el.selectionEnd);
  }

  function tidy() {
    const el = area.current!;
    const caret = pathAt(mapJson(text), el.selectionEnd);
    let next: string;
    try {
      next = formatJson(JSON.parse(text));
    } catch {
      const first = problems.find((problem) => problem.line);
      toast(first ? `Fix line ${first.line} first` : "Fix the JSON first", { note: "A text with a mistake cannot be tidied up.", tone: "problem" });
      if (first) goTo(offsetOf(text, first.line!, first.column));
      return;
    }
    replace(next);
    goTo(mapJson(next).get(caret)?.start ?? 0);
  }

  const shown = lines.slice(view.first, view.last);
  const at = (line: number) => `calc(var(--pad) + var(--line) * ${line})`;
  const bands = (
    <>
      {lit && <div className="pg-code-lit" style={{ top: at(lit[0]), height: `calc(var(--line) * ${lit[1] - lit[0] + 1})` }} />}
      {caretLine >= 0 && <div className="pg-code-now" style={{ top: at(caretLine) }} />}
    </>
  );
  return (
    <div className="pg-code" style={{ "--lines": lines.length, "--widest": widest, "--digits": Math.max(2, String(lines.length).length) } as React.CSSProperties}>
      <div className="pg-code-scroll" ref={scroller} onScroll={look}>
        <div className="pg-code-sheet">
          <div className="pg-code-gutter">
            {bands}
            <div style={{ transform: `translateY(calc(var(--line) * ${view.first}))` }}>
              {shown.map((_, i) => {
                const number = view.first + i + 1;
                const here = byLine.get(number);
                if (!here) return <span key={number} aria-hidden="true" data-now={number - 1 === caretLine || undefined}>{number}</span>;
                const what = here.map((problem) => [problem.message, problem.hint].filter(Boolean).join(" ")).join(" ");
                const level = here.some((problem) => problem.level === "error") ? "error" : "warning";
                return <button key={number} type="button" data-level={level} data-tip={what} aria-label={`Line ${number}, ${level}: ${what}`} onClick={() => goTo(offsetOf(text, number, here[0].column))}>{number}</button>;
              })}
            </div>
          </div>
          <div className="pg-code-text">
            {bands}
            <textarea
              ref={area} aria-label={name} aria-describedby={onChange ? help : undefined} value={text} readOnly={!onChange} wrap="off" spellCheck={false} autoCapitalize="off" autoCorrect="off" autoComplete="off"
              aria-autocomplete={choices ? "list" : undefined} aria-controls={open ? list : undefined} aria-activedescendant={open ? `${list}-${open.active}` : undefined}
              onChange={(e) => {
                onChange?.(e.target.value);
                const typed = (e.nativeEvent as InputEvent).inputType;
                if (open || typed === "insertText") suggest();
              }}
              onSelect={caretMoved} onKeyDown={key}
              onBlur={() => { setOpen(null); setCaretLine(-1); setTabbed(false); leaving.current = false; }}
              onPaste={(e) => {
                const { value, selectionStart: a, selectionEnd: b } = e.currentTarget;
                const pasted = e.clipboardData.getData("text/plain");
                const better = onPaste?.(value.slice(0, a) + pasted + value.slice(b));
                if (!better) return;
                e.preventDefault();
                replace(better);
                goTo(Math.min(a, better.length));
              }}
            />
            <div className="pg-code-drawn" aria-hidden="true" ref={drawing} style={{ transform: `translateY(calc(var(--line) * ${view.first}))` }}>
              {shown.map((line, i) => <Line key={view.first + i} text={line} blanks={!!choices} />)}
            </div>
          </div>
        </div>
      </div>
      {onChange && <p id={help} className="bm-hidden">Tab moves the text to the right. To leave the editor, press Escape and then Tab.</p>}
      {choices && (
        <div ref={menu} id={list} popover="manual" role="listbox" aria-label="Fields and functions" className="pg-choices" onPointerDown={(e) => e.preventDefault()}>
          {open?.choices.map((choice, i) => (
            <div key={`${choice.kind} ${choice.name}`} id={`${list}-${i}`} role="option" aria-selected={i === open.active} className="pg-choice" data-first-function={(choice.kind === "function" && open.choices[i - 1]?.kind === "field") || undefined} onClick={() => take(choice)} onPointerMove={() => { if (i !== open.active) setOpen({ ...open, active: i }); }}>
              <b>{choice.name}</b>
              <span>{choice.note}</span>
            </div>
          ))}
        </div>
      )}
      <div className="pg-code-foot">
        <div className="pg-code-note" aria-live="polite">{children || (tabbed && "Press Esc, then Tab to leave the editor")}</div>
        {onChange && <Button kind="ghost" size="s" onClick={tidy}>Tidy up</Button>}
        <CopyButton text={full} />
      </div>
    </div>
  );
}

/** Says "Copied" in its own place, without moving anything. */
export function CopyButton({ text, label = "Copy" }: { text: string; label?: string }) {
  const [done, setDone] = useState(false);
  useEffect(() => {
    if (!done) return;
    const timer = setTimeout(() => setDone(false), 1600);
    return () => clearTimeout(timer);
  }, [done]);
  async function copy() {
    try {
      await navigator.clipboard.writeText(text);
      setDone(true);
    } catch {
      toast("Copying is not allowed here", { note: "Select the text and copy it with the keyboard.", tone: "problem" });
    }
  }
  return (
    <Button kind="ghost" size="s" className="pg-copy" icon={done ? "check" : "copy"} onClick={copy}>
      <span data-done={done || undefined}><i>{label}</i><i role="status">{done ? "Copied" : ""}</i></span>
    </Button>
  );
}

export function offsetOf(text: string, line: number, column = 1): number {
  let from = 0;
  for (let i = 1; i < line; i += 1) {
    const next = text.indexOf("\n", from);
    if (next < 0) break;
    from = next + 1;
  }
  return Math.min(text.length, from + column - 1);
}
