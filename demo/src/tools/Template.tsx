/** A PDF as a Template: click what changes, type new values, and take the new PDF. */

import { useEffect, useMemo, useRef, useState, type MouseEvent } from "react";
import { formatJson, isName, makeTemplate, nameFrom, readPicture, textsOf, type Blank, type Box, type Picture, type Problem, type Words } from "@bloodmark/core";
import { Button, IconButton, Menu, toast } from "@bloodmark/react/ui";
import { handOver } from "../handoff";
import { editByHand } from "./byhand";
import { ChatGPT } from "./ChatGPT";
import { fileName, save } from "./desk";
import { run } from "./engine";
import { Page } from "./Page";
import { blankRow, carry, partsOf, put, valueAt } from "./values";
import { zip } from "./zip";

type Element = { id?: string; type?: string; font?: string; elements?: Element[]; [key: string]: unknown };
export type Reading = { document: Record<string, unknown>; packed: Uint8Array; boxes: Box[][]; blanks: Blank[]; fonts: { name: string; like: string }[]; notes: { message: string; pages: number[] }[] };
type Drawn = { picture: Picture; boxes: Box[][]; document: Record<string, unknown> };

const all = (list: Element[]): Element[] => list.flatMap((one) => [one, ...(one.elements ? all(one.elements) : [])]);
const elementsOf = (template: object) => all((template as { pages: { elements: Element[] }[] }).pages.flatMap((page) => page.elements));
/** The element at `pages[0].elements[3]`. */
const elementAt = (template: object, path: string) => { const at = valueAt(template, path.replace(/\.(?!elements|pages)\w+.*$/, "")) as Element | undefined; return at?.type === "text" ? at : undefined; };

export function Template({ name, reading, onClose }: { name: string; reading: Reading; onClose: () => void }) {
  const { assets, ...bare } = reading.document;
  const texts = useMemo(() => new Map(textsOf(reading.document).map((words) => [words.id, words])), [reading]);
  const [blanks, setBlanks] = useState(reading.blanks);
  const [typed, setTyped] = useState<object>({});
  /** The texts that print in a built-in font, because the one of the PDF lacks a letter. */
  const [plain, setPlain] = useState<ReadonlySet<string>>(new Set());
  const [drawn, setDrawn] = useState<Drawn>(() => ({ picture: readPicture(reading.packed), boxes: reading.boxes, document: reading.document }));
  const [problems, setProblems] = useState<Problem[]>([]);
  const [at, setAt] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const before = useRef<Set<string> | null>(null);
  const panel = useRef<HTMLDivElement>(null);

  const { template, data, growing } = useMemo(() => {
    const made = makeTemplate(bare, blanks, reading.boxes), elements = elementsOf(made.template);
    for (const one of elements) if (one.id && plain.has(one.id)) { one.font = reading.fonts.find((font) => font.name === one.font)?.like ?? one.font; delete one.letter_spacing; }
    const growing = new Set(elements.filter((one) => one.type === "repeat").map((one) => String(one.each)));
    return { template: assets ? { ...made.template, assets } : made.template, data: carry(made.data, typed, growing) as Record<string, unknown>, growing };
  }, [blanks, typed, plain, reading]);
  const { values, lists } = useMemo(() => partsOf(data), [data]);
  const blankOf = useMemo(() => new Map(blanks.map((blank) => [blank.name, blank])), [blanks]);

  useEffect(() => {
    let old = false;
    // While people type, only the last page counts.
    const timer = setTimeout(async () => {
      try {
        const report = await run("fill", template, data);
        if (old) return;
        // A PDF of somebody else can have overlaps of its own. Only what the new values cause is news.
        const say = ({ code, path }: Problem) => `${code} ${path}`;
        before.current ??= new Set(report.problems.map(say));
        const fresh = report.problems.filter((problem) => !before.current!.has(say(problem)));
        const poor = fresh.filter((problem) => problem.code === "missing_character").map((problem) => elementAt(template, problem.path)).filter((one) => one?.id && !plain.has(one.id) && reading.fonts.some((font) => font.name === one.font));
        if (poor.length) return setPlain(new Set([...plain, ...poor.map((one) => one!.id!)]));
        setProblems(fresh);
        if (report.packed) setDrawn({ picture: readPicture(report.packed), boxes: report.boxes, document: report.document });
      } catch (error) {
        if (!old) toast("The page could not be drawn", { tone: "problem", note: (error as Error).message });
      }
    }, 60);
    return () => { old = true; clearTimeout(timer); };
  }, [template, data]);

  /** Shows a value in the panel, and its place on the page. */
  const go = (name: string) => { setAt(name); requestAnimationFrame(() => panel.current?.querySelector<HTMLElement>(`[data-path="${CSS.escape(name)}"]`)?.focus()); };
  const add = (words: Words) => {
    const label = words.text.length < 40 ? nameFrom(words.text.split("\n")[0], "text") : "text";
    let name = label;
    for (let n = 2; blankOf.has(name) || valueAt(data, name) !== undefined; n += 1) name = `${label}_${n}`;
    setBlanks([...blanks, { id: words.id, from: 0, to: words.text.length, name }]);
    go(name);
  };
  const drop = (gone: (blank: Blank) => boolean, said: string) => {
    const old = blanks;
    setBlanks(blanks.filter((blank) => !gone(blank)));
    toast(said, { action: { label: "Undo", run: () => setBlanks(old) } });
  };
  const rename = (from: string, to: string) => {
    if (from === to) return true;
    const value = valueAt(data, from);
    const next = blanks.map((blank) => blank.name === from ? { ...blank, name: to } : blank), made = makeTemplate(bare, next);
    if (!isName(to) || valueAt(data, to) !== undefined || made.left.length) return false;
    setTyped(put(carry(made.data, data, growing), to, value));
    setBlanks(next);
    setAt(to);
    return true;
  };
  const resize = (blank: Blank, from: number, to: number) => {
    setBlanks(blanks.map((one) => one === blank ? { ...one, from, to } : one));
    setTyped(put(data, blank.name, texts.get(blank.id)!.text.slice(from, to)));
  };

  const title = fileName(name);
  const savePdf = async () => {
    setSaving(true);
    try {
      save(`${title}.pdf`, await run("pdf", drawn.document), "application/pdf");
      toast(`${title}.pdf is saved`);
    } catch (error) {
      toast("The PDF could not be made", { tone: "problem", note: (error as Error).message });
    }
    setSaving(false);
  };
  const saveTemplate = () => {
    const text = (value: object) => new TextEncoder().encode(formatJson(value));
    save(`${title} template.zip`, zip([{ name: "template.json", bytes: text(template) }, { name: "data.json", bytes: text(data) }]), "application/zip");
    toast("Saved the template and its data", { note: "npx bloodmark render template.json --data data.json -o new.pdf" });
  };
  const files = () => Object.fromEntries(Object.entries((assets ?? {}) as Record<string, { data: string }>).map(([name, { data }]) => [name, data.startsWith("data:") ? data : `data:${name.endsWith(".png") ? "image/png" : name.endsWith(".jpg") ? "image/jpeg" : "font/ttf"};base64,${data}`]));
  const tooFull = () => { toast("This browser window cannot keep files", { tone: "problem", note: "Save the template, and open it there." }); };
  const { assets: _, ...open } = template as Record<string, unknown>;

  const words = at ? texts.get(blankOf.get(at)?.id ?? "") : undefined;
  return (
    <div className="tl-template">
      <header className="tl-bar">
        <Button kind="ghost" icon="left" onClick={onClose}>All pages</Button>
        <h1>{name}</h1>
        <Button icon="pencil" onClick={() => editByHand(name, drawn.document).catch(tooFull)}><span className="tl-wide">Edit by hand</span><span className="tl-short">Edit</span></Button>
        <Menu label="More" align="end" items={[
          { label: "Save the template and data", icon: "download", onSelect: saveTemplate },
          { label: "Go on in the playground", icon: "code", onSelect: () => handOver("bloodmark:template", { name, template: formatJson(open), data: formatJson(data), files: files() }, "playground.html").catch(tooFull) },
        ]}>More</Menu>
        <Button kind="primary" icon="download" busy={saving} onClick={savePdf}>Save PDF</Button>
      </header>
      <div className="tl-pages">
        {drawn.picture.pages.map(({ w, h }, page) => (
          <Page key={page} picture={drawn.picture} index={page} w={w} h={h}>
            <Marks w={w} h={h} boxes={drawn.boxes[page] ?? []} texts={texts} blanks={blanks} at={at} onPick={(words, name) => name ? go(name) : add(words)} />
          </Page>
        ))}
      </div>
      <aside ref={panel} className="tl-panel" aria-label="What changes">
        <h2>What changes from one PDF to the next?</h2>
        <p>{blanks.length ? "Type new values here. Click any other text on the page to make it a blank too." : "Click a text on the page. It becomes a blank that you fill here."}</p>
        <ChatGPT texts={[...texts.values()]} document={bare} onFound={(found) => { const old = blanks; setBlanks(found); toast(`ChatGPT found ${found.length} ${found.length === 1 ? "blank" : "blanks"}`, { action: { label: "Undo", run: () => setBlanks(old) } }); }} />
        {values.map((path) => {
          const blank = blankOf.get(path);
          return (
            <div key={blank ? `${blank.id}.${blank.from}` : path} className="tl-value" data-on={at === path || undefined}>
              <NameField name={path} onRename={(to) => rename(path, to)} />
              <textarea className="bm-field" rows={1} data-path={path} aria-label={`Value of ${path}`} value={String(valueAt(data, path))} onFocus={() => setAt(path)} onChange={(event) => setTyped(put(data, path, event.target.value))} />
              <IconButton label="No blank here" icon="close" size="s" onClick={() => drop((one) => one.name === path, `${path} is fixed text again`)} />
              {at === path && blank && words?.text.includes(" ") && <Part key={`${blank.from}-${blank.to}`} blank={blank} text={words.text} onChange={(from, to) => resize(blank, from, to)} />}
            </div>
          );
        })}
        {lists.map(({ path, rows }) => (
          <section key={path} className="tl-list">
            <h3><code>{path}</code>{!growing.has(path) && <small>The rows of this PDF have their own places, so their number is fixed.</small>}</h3>
            {rows.map((row, i) => (
              <div key={i} className="tl-row" data-on={at?.startsWith(`${path}[${i}]`) || undefined}>
                <div>
                  {Object.keys(row).map((key) => {
                    const own = `${path}[${i}].${key}`;
                    return <label key={key}><span>{key}</span><textarea className="bm-field" rows={1} data-path={own} value={String(row[key] ?? "")} onFocus={() => setAt(own)} onChange={(event) => setTyped(put(data, own, event.target.value))} /></label>;
                  })}
                </div>
                {growing.has(path) && rows.length > 1 && <IconButton label={`Remove row ${i + 1}`} icon="close" size="s" onClick={() => setTyped(put(data, path, rows.filter((_, k) => k !== i)))} />}
              </div>
            ))}
            <footer>
              {growing.has(path) && <Button size="s" icon="plus" onClick={() => { setTyped(put(data, path, [...rows, blankRow(rows[0])])); go(`${path}[${rows.length}].${Object.keys(rows[0])[0]}`); }}>Add a row</Button>}
              <Button size="s" kind="ghost" onClick={() => drop((one) => one.name.startsWith(`${path}[`), "The rows are fixed text again")}>Keep these rows as they are</Button>
            </footer>
          </section>
        ))}
        {blanks.length > 0 && <Button size="s" kind="ghost" onClick={() => drop(() => true, "All blanks are fixed text again")}>Clear all blanks</Button>}
        <details>
          <summary>Other texts on {drawn.picture.pages.length === 1 ? "the page" : "the pages"}</summary>
          <ul>{[...texts.values()].filter((one) => !blanks.some((blank) => blank.id === one.id)).slice(0, 300).map((one) => <li key={one.id}><button type="button" onClick={() => add(one)}>{one.text.slice(0, 90)}</button></li>)}</ul>
        </details>
        {(problems.length > 0 || plain.size > 0 || reading.notes.length > 0) && (
          <ul className="tl-notes" role="status">
            {problems.slice(0, 5).map((problem, i) => <li key={i} data-tone="problem">{problem.message} {problem.code === "missing_character" ? "Open it in the playground to add a font." : problem.hint}</li>)}
            {plain.size > 0 && <li>The PDF holds only the letters it prints. {plain.size === 1 ? "One text needs" : `${plain.size} texts need`} other letters, so {plain.size === 1 ? "it uses" : "they use"} a similar font.</li>}
            {reading.notes.map((note) => <li key={note.message}>{note.message}{note.pages.length > 0 && ` Page ${note.pages.slice(0, 6).map((page) => page + 1).join(", ")}${note.pages.length > 6 ? " and more" : ""}.`}</li>)}
          </ul>
        )}
      </aside>
    </div>
  );
}

function NameField({ name, onRename }: { name: string; onRename: (to: string) => boolean }) {
  const [text, setText] = useState(name);
  const [wrong, setWrong] = useState(false);
  useEffect(() => { setText(name); setWrong(false); }, [name]);
  return (
    <input
      className="tl-name" value={text} aria-label={`Name of ${name}`} aria-invalid={wrong || undefined} spellCheck={false} data-tip={wrong ? "Use letters, digits and _, and a name that is free" : undefined}
      onChange={(event) => { setText(event.target.value); setWrong(false); }}
      onKeyDown={(event) => { if (event.key === "Enter") event.currentTarget.blur(); if (event.key === "Escape") { setText(name); setWrong(false); } }}
      onBlur={() => setWrong(!onRename(text.trim()))}
    />
  );
}

/** The whole text of a blank, where people mark the part that changes. */
function Part({ blank, text, onChange }: { blank: Blank; text: string; onChange: (from: number, to: number) => void }) {
  const field = useRef<HTMLTextAreaElement>(null);
  const [marked, setMarked] = useState<[number, number]>([blank.from, blank.to]);
  const other = marked[0] < marked[1] && (marked[0] !== blank.from || marked[1] !== blank.to);
  return (
    <div className="tl-part">
      <label>Does only a part of it change? Mark that part.<textarea ref={field} className="bm-field" readOnly rows={1} value={text} onSelect={(event) => setMarked([event.currentTarget.selectionStart, event.currentTarget.selectionEnd])} /></label>
      {other ? <Button size="s" kind="primary" onClick={() => onChange(...marked)}>Only “{text.slice(...marked).slice(0, 24)}”</Button>
        : (blank.from > 0 || blank.to < text.length) && <Button size="s" onClick={() => onChange(0, text.length)}>Use the whole text</Button>}
    </div>
  );
}

/** What can be clicked on a page: blue where a blank is, and a thin line around the text under the pointer. */
function Marks({ w, h, boxes, texts, blanks, at, onPick }: { w: number; h: number; boxes: Box[]; texts: Map<string, Words>; blanks: Blank[]; at: string | null; onPick: (words: Words, name?: string) => void }) {
  const [over, setOver] = useState<Box | null>(null);
  const known = useMemo(() => {
    const turns = new Map<string, number>();
    return boxes.filter((box) => texts.has(box.id)).map((box) => {
      const turn = turns.get(box.id) ?? 0, own = blanks.filter((blank) => blank.id === box.id);
      turns.set(box.id, turn + 1);
      // A box that comes again is the next row of a list.
      return { box, names: own.map(({ name }) => name.replace(/\[(\d+)\]/, (_, i) => `[${Number(i) + turn}]`)) };
    });
  }, [boxes, blanks, texts]);
  const under = (event: MouseEvent<HTMLElement>) => {
    const paper = event.currentTarget.getBoundingClientRect(), x = (event.clientX - paper.left) / paper.width * w, y = (event.clientY - paper.top) / paper.height * h;
    return known.filter(({ box }) => x > box.x - 3 && x < box.x + box.w + 3 && y > box.y - 2 && y < box.y + box.h + 2).sort((a, b) => a.box.w * a.box.h - b.box.w * b.box.h)[0];
  };
  const place = (box: Box) => ({ left: `${(box.x - 2) / w * 100}%`, top: `${(box.y - 1) / h * 100}%`, width: `${(box.w + 4) / w * 100}%`, height: `${(box.h + 2) / h * 100}%` });
  return (
    <div className="tl-marks" data-over={over ? "" : undefined} onPointerMove={(event) => { const next = under(event)?.box ?? null; if (next !== over) setOver(next); }} onPointerLeave={() => setOver(null)} onClick={(event) => { const hit = under(event); if (hit) onPick(texts.get(hit.box.id)!, hit.names[0]); }}>
      {known.filter(({ names }) => names.length).map(({ box, names }, i) => <i key={i} style={place(box)} data-on={(at && names.includes(at)) || undefined} />)}
      {over && <b style={place(over)} />}
    </div>
  );
}
