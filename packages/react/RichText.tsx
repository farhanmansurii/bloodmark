/** A field for text with bold and italic words, links, lists and headings. Its value is Markdown, so it fits into plain data. */

import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { fromMarkdown, runLabel, toMarkdown, type Block } from "@bloodmark/editor";
import { readAddress } from "./clip.ts";
export { selectIn, wordsIn } from "./field.ts";
import { arrows, Button, IconButton, mod, type IconName } from "./ui";
import { PLAIN, Writer, type Look, type Mark } from "./writer.ts";

const MARKS: { mark: Mark; label: string; key: string }[] = [{ mark: "bold", label: "Bold", key: "B" }, { mark: "italic", label: "Italic", key: "I" }, { mark: "underline", label: "Underline", key: "U" }, { mark: "strike", label: "Strike through", key: "" }];
const LISTS = [{ list: "bullet", label: "List", icon: "bullets" }, { list: "number", label: "Numbered list", icon: "numbers" }] as const;

/**
 * The buttons for the look of the words. While someone gives a link an address, the address stands in their place.
 * They are one stop for the Tab key, and the arrow keys go between them. With `skip` the Tab key goes past them.
 */
export function FormatBar({ writer, look, asks, onAsk, skip = false, t = (text) => text, before, after, children }: { writer: Writer | null; look: Look; asks: boolean; onAsk: (asks: boolean) => void; skip?: boolean; t?: (text: string) => string; before?: ReactNode; after?: ReactNode; children?: ReactNode }) {
  const bar = useRef<HTMLDivElement>(null);
  const [stop, setStop] = useState(0);
  const buttons = () => [...(bar.current?.querySelectorAll("button") ?? [])].filter((button) => !button.closest("[popover]"));
  useLayoutEffect(() => buttons().forEach((button, i) => { button.tabIndex = i === stop && !skip ? 0 : -1; }));

  if (asks) return <LinkBar writer={writer!} look={look} t={t} onDone={() => { onAsk(false); writer!.focus(); }} />;
  // A press on a button leaves the caret where it is, and people go on typing.
  const button = (label: string, icon: IconName, on: boolean, run: () => void, shortcut?: string) => (
    <IconButton key={label} size="s" label={t(label)} icon={icon} shortcut={shortcut} aria-pressed={on} onPointerDown={(e) => e.preventDefault()} onClick={() => { writer!.focus(); run(); }} />
  );
  const { marks = [], headings } = writer?.own ?? {};
  return (
    <div ref={bar} className="bm-format" role="toolbar" aria-label={t("Look of the words")} onFocus={() => setStop(buttons().indexOf(document.activeElement as HTMLButtonElement))} onKeyDown={(e) => arrows(e, buttons(), "ArrowLeft", "ArrowRight")}>
      {before}
      {headings && button("Heading", "heading", look.heading > 0, () => writer!.toggleHeading(2))}
      {MARKS.filter(({ mark }) => marks.includes(mark)).map(({ mark, label, key }) => button(label, mark, look[mark] && !(mark === "underline" && !!look.link), () => writer!.toggle(mark), key && `${mod}${key}`))}
      {button("Link", "link", !!look.link, () => onAsk(true), `${mod}K`)}
      {children}
      <span className="bm-format-rule" />
      {LISTS.map(({ list, label, icon }) => button(label, icon, look.list === list, () => writer!.toggleList(list)))}
      {after}
    </div>
  );
}

function LinkBar({ writer, look, t, onDone }: { writer: Writer; look: Look; t: (text: string) => string; onDone: () => void }) {
  const [typed, setTyped] = useState(look.link);
  const [wrong, setWrong] = useState(false);
  useEffect(() => {
    writer.mark(true);
    return () => writer.mark(false);
  }, []);
  function done() {
    const address = readAddress(typed);
    if (typed.trim() && !address) return setWrong(true);
    writer.link(address ?? "");
    onDone();
  }
  return (
    <div
      className="bm-format" data-asks="" role="group" aria-label={t("Link")}
      onKeyDown={(e) => {
        if (e.key !== "Enter" && e.key !== "Escape") return;
        e.preventDefault();
        e.stopPropagation();
        if (e.key === "Escape") onDone();
        else if (e.target instanceof HTMLInputElement) done();
        else (e.target as HTMLElement).click();
      }}
    >
      <input
        className="bm-format-address" autoFocus inputMode="url" autoComplete="off" spellCheck={false} placeholder="example.org" aria-label={t("Address of the link")} aria-invalid={wrong || undefined}
        value={typed} onFocus={(e) => e.target.select()} onChange={(e) => { setTyped(e.target.value); setWrong(false); }}
      />
      {look.link && <IconButton size="s" label={t("Remove the link")} icon="trash" onClick={() => { writer.link(""); onDone(); }} />}
      <Button size="s" onClick={done}>{t(look.link ? "Change" : "Add link")}</Button>
    </div>
  );
}

function draw(field: HTMLElement, blocks: Block[]) {
  field.replaceChildren(...blocks.map(({ runs, list, heading }) => {
    const line = document.createElement("div");
    if (list) line.dataset.list = list;
    if (heading) line.dataset.heading = String(heading);
    for (const run of runs.filter(runLabel)) {
      const part = document.createElement("span");
      part.textContent = runLabel(run);
      if (run.bold) part.dataset.bold = "";
      if (run.italic) part.dataset.italic = "";
      if (run.link) part.title = part.dataset.link = run.link;
      line.append(part);
    }
    // A line without words needs something that gives it a height.
    if (!line.firstChild) line.append(document.createElement("br"));
    return line;
  }));
  field.toggleAttribute("data-empty", !field.textContent);
}

/** `wrongId` is the id of the message about a problem with the text. */
export function RichText({ label, title, value, onChange, placeholder = "Empty", wrongId }: { label: string; title?: ReactNode; value: string; onChange: (value: string) => void; placeholder?: string; wrongId?: string }) {
  const field = useRef<HTMLDivElement>(null);
  const [writer, setWriter] = useState<Writer | null>(null);
  const [look, setLook] = useState(PLAIN);
  const [asks, setAsks] = useState(false);
  const [inUse, setInUse] = useState(false);
  const own = useRef(value);
  const send = useRef(onChange);
  send.current = onChange;

  useLayoutEffect(() => {
    const next = new Writer(field.current!, fromMarkdown(value), {
      marks: ["bold", "italic"], headings: true, read: fromMarkdown,
      draw: (blocks) => draw(field.current!, blocks),
      onChange: (blocks) => { own.current = toMarkdown(blocks); send.current(own.current); },
      onLook: setLook,
      onLink: () => setAsks(true),
    });
    setWriter(next);
    return () => next.stop();
  }, []);
  // The text can also change somewhere else, such as in the JSON.
  useEffect(() => {
    if (value === own.current) return;
    own.current = value;
    writer?.set(fromMarkdown(value));
  }, [value, writer]);

  return (
    // In a form the Tab key goes from text to text. The buttons are one step back from their own text.
    <div className="bm-rich" onFocus={() => setInUse(true)} onBlur={(e) => setInUse(e.currentTarget.contains(e.relatedTarget))}>
      <div className="bm-rich-head">{title}<FormatBar writer={writer} look={look} asks={asks} onAsk={setAsks} skip={!inUse} /></div>
      <div
        ref={field} className="bm-rich-field" contentEditable suppressContentEditableWarning spellCheck role="textbox" aria-multiline="true" aria-label={label}
        aria-invalid={wrongId ? true : undefined} aria-describedby={wrongId} data-placeholder={placeholder} dir="auto"
      />
    </div>
  );
}
