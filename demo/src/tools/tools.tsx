/** The PDF tools: one desk for all jobs. The files stay in this browser. */

import { useCallback, useEffect, useRef, useState, type PointerEvent } from "react";
import { createRoot } from "react-dom/client";
import { flushSync } from "react-dom";
import { findBlanks, readPicture } from "@bloodmark/core";
import { Button, IconButton, Menu, mod, toast, Toaster, Tooltips } from "@bloodmark/react/ui";
import "@bloodmark/react/ui/ui.css";
import { chooseFiles } from "../playground/files";
import { fileName, makePdf, save, type Mark, type Pdf, type Sheet } from "./desk";
import { run } from "./engine";
import { Page } from "./Page";
import { Ink, SignDialog } from "./Sign";
import { Template, type Reading } from "./Template";
import { zip } from "./zip";
import "./tools.css";

type Desk = { files: Pdf[]; sheets: Sheet[] };
let count = 0;
const next = () => (count += 1);
const calm = matchMedia("(prefers-reduced-motion: reduce)");
const pagesOf = (n: number) => `${n} ${n === 1 ? "page" : "pages"}`;

/** Lets the sheets slide to their new places. */
function slide(change: () => void, sheets: number) {
  if (!document.startViewTransition || calm.matches || sheets > 80) return change();
  document.startViewTransition(() => flushSync(change));
}

function App() {
  const [files, setFiles] = useState<Pdf[]>([]);
  const [sheets, setSheets] = useState<Sheet[]>([]);
  const [picked, setPicked] = useState<ReadonlySet<number>>(new Set());
  const [name, setName] = useState("");
  const [past, setPast] = useState<Sheet[][]>([]);
  const [signing, setSigning] = useState<Sheet | null>(null);
  const [reading, setReading] = useState<Reading | null>(null);
  const [busy, setBusy] = useState("");
  const [over, setOver] = useState(false);
  const now = useRef({ files, sheets, past, picked });
  now.current = { files, sheets, past, picked };

  const change = useCallback((to: Sheet[], moves = true) => {
    const { sheets, past } = now.current, act = () => { setPast([...past.slice(-49), sheets]); setSheets(to); };
    if (moves) slide(act, sheets.length); else act();
  }, []);
  const undo = useCallback(() => {
    const { past, sheets } = now.current;
    if (past.length) slide(() => { setSheets(past.at(-1)!); setPast(past.slice(0, -1)); }, sheets.length);
  }, []);

  const open = useCallback(async (list: File[], then?: "template") => {
    const added: Desk = { files: [], sheets: [] };
    for (const file of list) {
      const bytes = new Uint8Array(await file.arrayBuffer());
      try {
        const info = await run("info", bytes);
        if (info.ok === false) { toast(`${file.name} cannot be opened`, { tone: "problem", note: `${info.message} ${info.hint}` }); continue; }
        const pdf: Pdf = { id: next(), name: file.name.replace(/\.pdf$/i, ""), bytes, pages: info.pages, notes: [], read: false };
        added.files.push(pdf);
        added.sheets.push(...info.pages.map((_, page) => ({ key: next(), file: pdf.id, page, turn: 0, marks: [] })));
      } catch (error) {
        toast(`${file.name} cannot be opened`, { tone: "problem", note: (error as Error).message });
      }
    }
    if (!added.files.length) return;
    const { files, sheets } = now.current;
    setFiles([...files, ...added.files]);
    if (sheets.length) change([...sheets, ...added.sheets]);
    else { setSheets(added.sheets); setName(added.files.length > 1 ? "Joined" : added.files[0].name); }
    if (then === "template") void makeOne(added.files, added.sheets);
    for (const pdf of added.files) {
      const read = await run("read", pdf.bytes).catch(() => null);
      const more = read && read.ok !== false ? { picture: readPicture(read.packed), notes: read.notes } : { notes: [{ message: "The preview cannot show this file. Its pages are still copied exactly.", pages: [] }] };
      setFiles((all) => all.map((one) => one.id === pdf.id ? { ...one, ...more, read: true } : one));
    }
  }, []);

  const make = async (list: Sheet[]) => makePdf(now.current.files, list);
  const work = async (what: string, job: () => Promise<void>) => {
    setBusy(what);
    try { await job(); } catch (error) { toast("That did not work", { tone: "problem", note: (error as Error).message }); }
    setBusy("");
  };
  const makeOne = (files: Pdf[], sheets: Sheet[]) => work("template", async () => {
    const pdf = await makePdf(files, sheets), read = await run("read", pdf, true);
    if (read.ok === false) throw new Error(read.message);
    setReading(read as Reading);
    scrollTo(0, 0);
  });

  const chosen = sheets.filter((sheet) => picked.has(sheet.key)), title = fileName(name);
  const saveAs = (list: Sheet[], as: string) => work("save", async () => {
    save(`${as}.pdf`, await make(list), "application/pdf");
    toast(`${as}.pdf is saved`, { note: pagesOf(list.length) });
  });
  const split = () => work("save", async () => {
    const list = chosen.length ? chosen : sheets, digits = String(sheets.length).length, out = [];
    for (const sheet of list) out.push({ name: `${title} ${String(sheets.indexOf(sheet) + 1).padStart(digits, "0")}.pdf`, bytes: await make([sheet]) });
    save(`${title}.zip`, zip(out), "application/zip");
    toast(`${title}.zip is saved`, { note: `${out.length} PDFs with one page each` });
  });
  const turn = () => { const list = chosen.length ? chosen : sheets; change(sheets.map((sheet) => list.includes(sheet) ? { ...sheet, turn: (sheet.turn + 90) % 360 } : sheet), false); };
  const remove = useCallback(() => {
    const { sheets, picked } = now.current, left = sheets.filter((sheet) => !picked.has(sheet.key));
    if (left.length === sheets.length) return;
    if (!left.length) return toast("A PDF needs one page", { tone: "problem", note: "To begin again, press Close all." });
    change(left);
    setPicked(new Set());
    toast(`${pagesOf(sheets.length - left.length)} removed`, { action: { label: "Undo", run: undo } });
  }, []);
  const move = (by: -1 | 1) => {
    const list = [...sheets], order = by < 0 ? list.keys() : [...list.keys()].reverse();
    for (const i of order) if (picked.has(list[i].key) && list[i + by] && !picked.has(list[i + by].key)) [list[i], list[i + by]] = [list[i + by], list[i]];
    change(list);
  };
  const close = () => { setFiles([]); setSheets([]); setPast([]); setPicked(new Set()); setReading(null); };

  useEffect(() => {
    const key = (event: KeyboardEvent) => {
      if ((event.target as HTMLElement).closest?.("input, textarea, dialog") || !now.current.sheets.length || document.querySelector(".tl-template")) return;
      const command = event.metaKey || event.ctrlKey;
      if (command && event.key === "z") undo();
      else if (command && event.key === "a") setPicked(new Set(now.current.sheets.map((sheet) => sheet.key)));
      else if (event.key === "Delete" || event.key === "Backspace") remove();
      else if (event.key === "Escape") setPicked(new Set());
      else return;
      event.preventDefault();
    };
    let depth = 0;
    const holds = (event: DragEvent) => event.dataTransfer?.types.includes("Files");
    const enter = (event: DragEvent) => { if (holds(event)) { depth += 1; setOver(true); } };
    const leave = (event: DragEvent) => { if (holds(event)) { depth -= 1; if (depth <= 0) setOver(false); } };
    const hold = (event: DragEvent) => { if (holds(event)) event.preventDefault(); };
    const drop = (event: DragEvent) => {
      if (!holds(event)) return;
      event.preventDefault();
      depth = 0;
      setOver(false);
      setReading(null);
      void open([...event.dataTransfer!.files]);
    };
    const list = { keydown: key, dragenter: enter, dragleave: leave, dragover: hold, drop } as Record<string, any>;
    for (const [kind, act] of Object.entries(list)) addEventListener(kind, act);
    return () => { for (const [kind, act] of Object.entries(list)) removeEventListener(kind, act); };
  }, []);
  // A closed tab would lose the work.
  useEffect(() => {
    if (!past.length && !reading) return;
    const ask = (event: BeforeUnloadEvent) => event.preventDefault();
    if (past.length) addEventListener("beforeunload", ask);
    return () => removeEventListener("beforeunload", ask);
  }, [past.length, reading]);

  const choose = async (then?: "template") => open(await chooseFiles("application/pdf,.pdf", then !== "template"), then);
  const sample = async (then?: "template") => {
    const invoice = await (await fetch("invoice.json")).json();
    await open([new File([await run("pdf", invoice) as BlobPart], "Example invoice.pdf")], then);
  };

  if (reading) return <><Template name={name} reading={reading} onClose={() => setReading(null)} /><Toaster /><Tooltips /></>;
  if (!sheets.length) return <><Start onChoose={choose} onSample={sample} over={over} busy={!!busy} /><Toaster /><Tooltips /></>;
  const fileOf = new Map(files.map((file) => [file.id, file]));
  const notes = files.flatMap((file) => file.notes.filter((note) => !note.message.startsWith("The page is a picture")).map((note) => ({ ...note, message: `${files.length > 1 ? `${file.name}: ` : ""}${note.message}` })));
  return (
    <div className="tl-desk" data-over={over || undefined}>
      <header className="tl-bar">
        <a href="./" className="tl-brand" aria-label="Bloodmark"><Logo /></a>
        <input className="tl-title" value={name} onChange={(event) => setName(event.target.value)} aria-label="Name of the new PDF" spellCheck={false} />
        <span className="tl-count">{pagesOf(sheets.length)}</span>
        <IconButton label="Undo" shortcut={`${mod}Z`} icon="undo" disabled={!past.length} onClick={undo} />
        <Button icon="blocks" busy={busy === "template"} disabled={!!busy} onClick={() => makeOne(files, chosen.length ? chosen : sheets)}>{chosen.length ? "Make these a template" : "Make it a template"}</Button>
        <Button kind="primary" icon="download" busy={busy === "save"} disabled={!!busy} onClick={() => saveAs(sheets, title)}>Save PDF</Button>
      </header>
      <Sheets sheets={sheets} files={fileOf} picked={picked} onPick={setPicked} onOrder={change} onOpen={setSigning} onAdd={() => choose()} />
      {notes.length > 0 && <details className="tl-preview-notes"><summary>The preview leaves something out. The saved PDF does not.</summary><ul>{notes.map((note, i) => <li key={i}>{note.message}{note.pages.length > 0 && ` Page ${note.pages.slice(0, 8).map((page) => page + 1).join(", ")}.`}</li>)}</ul></details>}
      <div className="tl-dock" role="toolbar" aria-label="Pages">
        <strong>{chosen.length ? `${chosen.length} chosen` : "All pages"}</strong>
        <Button kind="ghost" icon="rotate" onClick={turn}>Turn</Button>
        <Button kind="ghost" icon="signature" disabled={chosen.length > 1 || (!chosen.length && sheets.length > 1)} data-tip={chosen.length > 1 || (!chosen.length && sheets.length > 1) ? "Choose one page" : undefined} onClick={() => setSigning(chosen[0] ?? sheets[0])}>Sign</Button>
        <IconButton label="Move earlier" icon="left" disabled={!chosen.length} onClick={() => move(-1)} />
        <IconButton label="Move later" icon="right" disabled={!chosen.length} onClick={() => move(1)} />
        <IconButton label="Remove" shortcut="Delete" icon="trash" disabled={!chosen.length} onClick={remove} />
        <Menu label="Split" side="top" align="end" items={[
          { label: chosen.length ? `Save the ${pagesOf(chosen.length)} as one PDF` : "Choose pages to save them as one PDF", icon: "page", disabled: !chosen.length, onSelect: () => saveAs(chosen, `${title} part`) },
          { label: chosen.length ? "Save each chosen page as a PDF" : "Save each page as a PDF", icon: "copy", onSelect: split },
        ]}>Split</Menu>
        <IconButton label="Close all" icon="close" onClick={() => { const old = { files, sheets, name }; close(); toast("Closed", { action: { label: "Open again", run: () => { setFiles(old.files); setSheets(old.sheets); setName(old.name); } } }); }} />
      </div>
      {signing && fileOf.get(signing.file) && <SignDialog sheet={signing} pdf={fileOf.get(signing.file)!} onClose={() => setSigning(null)} onDone={(marks: Mark[]) => { change(sheets.map((sheet) => sheet.key === signing.key ? { ...sheet, marks } : sheet), false); setSigning(null); }} />}
      <Toaster /><Tooltips />
    </div>
  );
}

function Sheets({ sheets, files, picked, onPick, onOrder, onOpen, onAdd }: { sheets: Sheet[]; files: Map<number, Pdf>; picked: ReadonlySet<number>; onPick: (keys: Set<number>) => void; onOrder: (sheets: Sheet[]) => void; onOpen: (sheet: Sheet) => void; onAdd: () => void }) {
  const list = useRef<HTMLOListElement>(null);
  const [drag, setDrag] = useState<{ keys: Set<number>; x: number; y: number; to: number } | null>(null);
  const last = useRef(0);
  const moved = useRef(false);

  const press = (event: PointerEvent<HTMLElement>, sheet: Sheet) => {
    // A finger scrolls the page. The buttons below move the pages there.
    if (event.button || event.pointerType === "touch") return;
    const target = event.currentTarget, from = [event.clientX, event.clientY], keys = new Set(picked.has(sheet.key) ? picked : [sheet.key]);
    const places = [...list.current!.children].slice(0, sheets.length).map((one) => one.getBoundingClientRect()), top = scrollY;
    let to = -1;
    moved.current = false;
    const move = (now: globalThis.PointerEvent) => {
      const [x, y] = [now.clientX - from[0], now.clientY - from[1]];
      if (!moved.current && Math.hypot(x, y) < 6) return;
      if (!moved.current) { moved.current = true; target.setPointerCapture(now.pointerId); }
      const down = now.clientY + scrollY - top;
      const row = places.filter((place) => down < place.bottom + 24).length ? places.find((place) => down < place.bottom + 24)!.top : places.at(-1)!.top;
      const inRow = places.map((place, i) => ({ place, i })).filter(({ place }) => Math.abs(place.top - row) < 8);
      to = inRow.find(({ place }) => now.clientX < (place.left + place.right) / 2)?.i ?? inRow.at(-1)!.i + 1;
      setDrag({ keys, x, y: y + scrollY - top, to });
      if (now.clientY > innerHeight - 90) scrollBy(0, 14); else if (now.clientY < 130) scrollBy(0, -14);
    };
    const end = () => {
      target.removeEventListener("pointermove", move);
      setDrag(null);
      if (!moved.current || to < 0) return;
      const own = sheets.filter((one) => keys.has(one.key)), rest = (part: Sheet[]) => part.filter((one) => !keys.has(one.key));
      const order = [...rest(sheets.slice(0, to)), ...own, ...rest(sheets.slice(to))];
      if (order.some((one, i) => one !== sheets[i])) onOrder(order);
    };
    target.addEventListener("pointermove", move);
    target.addEventListener("pointerup", end, { once: true });
    target.addEventListener("pointercancel", () => { to = -1; end(); }, { once: true });
  };
  const click = (i: number, range: boolean) => {
    if (moved.current) { moved.current = false; return; }
    const keys = new Set(picked), key = sheets[i].key;
    if (range) for (let k = Math.min(i, last.current); k <= Math.max(i, last.current); k++) keys.add(sheets[k]?.key ?? key);
    else if (keys.has(key)) keys.delete(key); else keys.add(key);
    last.current = i;
    onPick(keys);
  };

  return (
    <ol ref={list} className="tl-sheets" data-dragging={drag ? "" : undefined}>
      {sheets.map((sheet, i) => {
        const pdf = files.get(sheet.file)!, { w, h } = pdf.pages[sheet.page], lying = sheet.turn % 180 !== 0, held = drag?.keys.has(sheet.key);
        return (
          <li key={sheet.key} data-held={held || undefined} data-before={drag?.to === i || undefined} data-after={(drag?.to === sheets.length && i === sheets.length - 1) || undefined} style={{ viewTransitionName: sheets.length > 80 ? undefined : `sheet-${sheet.key}`, translate: held ? `${drag!.x}px ${drag!.y}px` : undefined }}>
            <button
              type="button" aria-pressed={picked.has(sheet.key)} aria-label={`Page ${i + 1}${files.size > 1 ? `, from ${pdf.name}` : ""}${sheet.marks.length ? ", signed" : ""}`}
              onPointerDown={(event) => press(event, sheet)} onClick={(event) => click(i, event.shiftKey)} onDoubleClick={() => onOpen(sheet)} style={{ "--ratio": lying ? h / w : w / h, "--turn": `${sheet.turn}deg`, "--fit": lying ? w / h : 1 } as React.CSSProperties}
            >
              <span className="tl-turned" style={{ aspectRatio: `${w} / ${h}` }}>
                <Page picture={pdf.picture} index={sheet.page} w={w} h={h}>
                  {sheet.marks.map((mark, k) => <span key={k} className="tl-ink" style={{ left: `${mark.x / w * 100}%`, top: `${mark.y / h * 100}%`, width: `${mark.w / w * 100}%`, height: `${mark.h / h * 100}%` }}><Ink mark={mark} /></span>)}
                </Page>
              </span>
            </button>
            <small>{i + 1}</small>
          </li>
        );
      })}
      <li className="tl-add"><button type="button" onClick={onAdd}><span>Add a PDF</span><small>or drop it here</small></button></li>
    </ol>
  );
}

const Logo = () => (
  <svg viewBox="30 10 158 184" width="26" height="30" aria-hidden="true">
    <path fill="currentColor" d="M82 14H184V36H170V126H148V36H128V186H106V110H82A48 48 0 0 1 82 14Z" />
    <path fill="var(--blood)" d="M159 134C159 134 141 156 141 170A18 18 0 0 0 177 170C177 156 159 134 159 134Z" />
  </svg>
);

/** The first view. The invoice on it is a real one: the engine makes its PDF, reads it back and finds the blanks. */
function Start({ onChoose, onSample, over, busy }: { onChoose: (then?: "template") => void; onSample: (then?: "template") => void; over: boolean; busy: boolean }) {
  const [shown, setShown] = useState<{ picture: Pdf["picture"]; marks: { x: number; y: number; w: number; h: number; name: string }[] } | null>(null);
  useEffect(() => {
    void (async () => {
      const read = await run("read", await run("pdf", await (await fetch("invoice.json")).json()), true);
      if (read.ok === false || !read.document) return;
      const blanks = findBlanks(read.document), names = new Map(blanks.map((blank) => [blank.id, blank.name]));
      setShown({ picture: readPicture(read.packed), marks: read.boxes[0].filter((box) => names.has(box.id)).map((box) => ({ ...box, name: names.get(box.id)!.replace(/^.*\./, "") })) });
    })().catch(() => undefined);
  }, []);
  return (
    <div className="tl-start" data-over={over || undefined}>
      <header className="tl-bar">
        <a href="./" className="tl-brand"><Logo /><span>Bloodmark</span></a>
        <nav aria-label="Bloodmark"><a href="./editor.html">Editor</a><a href="./playground.html">Playground</a><a href="./docs.html">Guide</a><a href="https://github.com/farhanmansurii/bloodmark">GitHub</a></nav>
      </header>
      <main>
        <div className="tl-words">
          <h1>Every PDF job, on one page.</h1>
          <p>Drop a file and do the work here. Nothing is uploaded, because your own browser does it. There are no ads and no accounts.</p>
          <p className="tl-ways"><Button kind="primary" disabled={busy} onClick={() => onChoose()}>Open PDFs</Button><Button disabled={busy} onClick={() => onSample()}>Try an example</Button></p>
          <dl>
            <div><dt>Make it a template</dt><dd>Your old invoice becomes a form. Type new values, and get a new PDF with the same look.</dd></div>
            <div><dt>Split and join</dt><dd>Take pages out, or put several PDFs behind each other.</dd></div>
            <div><dt>Reorder and turn</dt><dd>Drag the pages to their places. Turn the ones that lie on their side.</dd></div>
            <div><dt>Sign</dt><dd>Write with your mouse or finger, and drag it to the line.</dd></div>
          </dl>
        </div>
        <button type="button" className="tl-demo" disabled={busy} onClick={() => onSample("template")} aria-label="Make a template from the example invoice">
          <Page picture={shown?.picture} index={0} w={595.28} h={841.89}>
            {shown?.marks.map((mark, i) => <i key={i} style={{ left: `${(mark.x - 3) / 5.9528}%`, top: `${(mark.y - 2) / 8.4189}%`, width: `${(mark.w + 6) / 5.9528}%`, height: `${(mark.h + 4) / 8.4189}%`, animationDelay: `${500 + i * 70}ms` }}><em>{mark.name}</em></i>)}
          </Page>
          <span>These blanks were found in a finished PDF. Click it and change one.</span>
        </button>
      </main>
      <footer>Bloodmark is free and open source. <a href="https://github.com/farhanmansurii/bloodmark">Read the code</a>, or run it offline with <code>npx bloodmark tools</code>.</footer>
    </div>
  );
}

createRoot(document.getElementById("root")!).render(<App />);
