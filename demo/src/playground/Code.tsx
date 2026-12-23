/** The template, the data as JSON and the document, each in the same code view. */

import { useDeferredValue, useEffect, useMemo, useRef, useState } from "react";
import { lineAt, mapJson, pathAt, type Problem } from "@bloodmark/core";
import { CodeEditor, offsetOf, type Editor } from "./CodeEditor";
import { liftFiles } from "./lift";
import { elementOf } from "./problems";
import { focusField, get, keepFiles, set, setData, setTemplate, tryOut, useStore } from "./store";
import { choicesFor, inRepeat, loopsAt, placeholderAt, type Loop } from "./suggest";
import { isObject } from "./values";

/** Each key asks several times for the places in the same text. */
let last = { text: "", places: mapJson("") };
function placesIn(text: string) {
  if (text !== last.text) last = { text, places: mapJson(text) };
  return last.places;
}

/** The problem that someone just clicked. The code view that opens goes to its line, then forgets it. */
export const clicked: { problem: Problem | null } = { problem: null };

/** The code view of the template, while its tab is open. */
const editor: { current: Editor | null } = { current: null };
/** Types a new template, so that Cmd+Z takes it back, and selects the text at `path` in it. */
export function typeTemplate(text: string, path = "") {
  if (!editor.current) return setTemplate(text);
  editor.current.replace(text);
  const spot = placesIn(text).get(path);
  if (path && spot) editor.current.goTo(spot.start + 1, spot.end - 1);
}

function useJson(text: string) {
  // The last text that was complete JSON. Half-typed text keeps its fields and its loops.
  const good = useRef<unknown>({});
  return useMemo(() => {
    try {
      good.current = JSON.parse(text || "{}");
    } catch {
      // Still being typed.
    }
    return good.current;
  }, [text]);
}

function useProblems(pane: Problem["in"]): Problem[] {
  const all = useStore((s) => s.problems);
  return useMemo(() => all.filter((problem) => problem.in === pane), [all, pane]);
}

/** Runs once for each new jump, also when the view was hidden while it happened. */
function useJump(go: () => void) {
  const jump = useStore((s) => s.jump);
  const seen = useRef(0);
  useEffect(() => {
    if (seen.current === jump) return;
    seen.current = jump;
    go();
  }, [jump]);
}

/** The place in a text to go to: the line of a problem, or the start of what is selected. */
function targetIn(text: string, pane: Problem["in"], path: string | null, problems: Problem[]): number | null {
  const wanted = clicked.problem?.in === pane ? clicked.problem : path ? null : problems.find((problem) => problem.level === "error");
  clicked.problem = null;
  if (wanted?.line) return offsetOf(text, wanted.line, wanted.column);
  const spot = path || wanted?.path ? placesIn(text).get(path || wanted!.path) : undefined;
  return spot ? spot.start : null;
}

/** A picture inside pasted text goes to the files, and its name stays in the text. */
function lifted(text: string): string | null {
  const better = liftFiles(text, get().files);
  if (better.text === text) return null;
  if (Object.keys(better.files).length) keepFiles(better.files);
  return better.text;
}

/** First and last line of the value at a path. */
function useLines(text: string, path: string | null): [number, number] | null {
  const calm = useDeferredValue(text);
  return useMemo(() => {
    const spot = path ? placesIn(calm).get(path) : undefined;
    return spot ? [lineAt(calm, spot.key ?? spot.start).line - 1, lineAt(calm, spot.end).line - 1] : null;
  }, [calm, path]);
}

export function TemplateCode() {
  const text = useStore((s) => s.template);
  const data = useJson(useStore((s) => s.data));
  const selected = useStore((s) => s.selected);
  const problems = useProblems("template");
  const template = useJson(text);
  const [caret, setCaret] = useState<number | null>(null);

  useJump(() => {
    const place = targetIn(text, "template", selected, problems);
    if (place !== null) editor.current!.goTo(place);
  });
  useEffect(() => {
    if (caret === null) return;
    // No `jump`: the page follows the caret, and the caret stays where it is.
    const path = elementOf(pathAt(placesIn(text), caret)) || null;
    if (path !== get().selected) set({ selected: path, field: null });
  }, [caret]);

  const blank = useMemo(() => (caret === null ? null : placeholderAt(text, caret)), [text, caret]);
  const loops = useMemo(() => (blank ? loopsAt(template, pathAt(placesIn(text), blank.from)) : []), [template, blank?.from]);
  return (
    <CodeEditor
      ref={editor} name="Template, as JSON" text={text} onChange={setTemplate} problems={problems} lit={useLines(text, selected)} onCaret={setCaret} onPaste={lifted}
      choices={(word, offset) => choicesFor(word, data, loopsAt(template, pathAt(placesIn(text), offset)))}
    >
      {blank?.closed && blank.formula.trim() ? <Now formula={blank.formula.trim()} loops={loops} template={template} data={data} /> : null}
    </CodeEditor>
  );
}

/** What a placeholder prints now. In a list it is the value of the first entry. */
function Now({ formula, loops, template, data }: { formula: string; loops: Loop[]; template: unknown; data: unknown }) {
  const [now, setNow] = useState<{ text: string; wrong?: boolean } | null>(null);
  useEffect(() => {
    let old = false;
    const print = async (formula: string) => {
      const drawn = await tryOut(probe(inRepeat(formula, data, loops), loops, template));
      return { text: drawn?.sheet ? textIn(JSON.parse(drawn.sheet.document)) : undefined, problem: drawn?.problems.find((p) => p.level === "error") };
    };
    const timer = setTimeout(async () => {
      const { text, problem } = await print(formula);
      // A list cannot be printed, but it is right for `rows` and `each`.
      const count = problem?.code === "bad_type" ? (await print(`len(${formula})`)).text : undefined;
      if (old) return;
      setNow(
        text !== undefined ? { text: text || SHEET[formula] || "Nothing" }
        : count ? { text: `${count} ${count === "1" ? "entry" : "entries"}` }
        : problem ? { text: problem.message, wrong: true } : null,
      );
    }, 120);
    return () => { old = true; clearTimeout(timer); };
  }, [formula, loops, data]);
  return <div className="pg-now"><code>{formula}</code>{now && <span data-wrong={now.wrong}>{now.text}</span>}</div>;
}

/** These print a number that each page has for itself. */
const SHEET: Record<string, string> = { page: "The number of the page", pages: "How many pages there are" };
const PROBE = "bloodmark-now";
/** The tables of a page or of one repeat. A formula can use their totals. */
const tablesIn = (nodes: unknown): unknown[] =>
  Array.isArray(nodes) ? nodes.filter(isObject).flatMap((node) => (node.type === "table" ? [node] : node.type === "repeat" ? [] : tablesIn(node.elements ?? node.pages))) : [];
/** A page with only this placeholder, and with the names around it that come from the template. */
function probe(formula: string, loops: Loop[], template: unknown): object {
  const file = isObject(template) ? template : {};
  const tables = (nodes: unknown) => (formula.includes("tables.") ? tablesIn(nodes) : []);
  const text = { type: "text", id: PROBE, x: 0, y: 0, text: `{{${formula}}}` };
  const elements = loops.reduceRight<unknown[]>((inner, { each, as, let: given, inside }) => [{ type: "repeat", each, as, let: given, elements: [...tables(inside), ...inner] }], [text]);
  return { version: 1, kind: "template", let: file.let, pages: [{ size: "A4", elements: [...tables(file.pages), ...elements] }] };
}
function textIn(value: unknown): string | undefined {
  if (isObject(value) && value.id === PROBE) return String(value.text ?? "");
  if (!value || typeof value !== "object") return;
  for (const child of Object.values(value)) {
    const found = textIn(child);
    if (found !== undefined) return found;
  }
}

export function DataCode() {
  const text = useStore((s) => s.data);
  const field = useStore((s) => s.field);
  const problems = useProblems("data");
  const editor = useRef<Editor>(null);
  useJump(() => {
    const place = targetIn(text, "data", field, problems);
    if (place !== null) editor.current!.goTo(place);
  });
  return (
    <CodeEditor
      ref={editor} name="Data, as JSON" text={text} onChange={setData} problems={problems} lit={useLines(text, field)} onPaste={lifted}
      onCaret={(offset) => focusField(pathAt(placesIn(get().data), offset) || null)}
    />
  );
}

export function DocumentCode() {
  const text = useStore((s) => s.document);
  // A photo is one line with millions of letters. "Copy" still copies all of it.
  const short = useMemo(() => text.replace(/("data:[^"]{40})[^"]{200,}"/g, '$1…"'), [text]);
  return (
    <CodeEditor name="Document, as JSON" text={short} full={text}>
      This gets printed: the template with your data in it.
    </CodeEditor>
  );
}
