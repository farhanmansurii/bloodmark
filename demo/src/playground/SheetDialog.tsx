/** One PDF for each line of a spreadsheet: which column goes where, what is wrong, and the files. */

import { useEffect, useMemo, useRef, useState } from "react";
import { dataOf, fileNames, matchColumns, placesOf, readSheet, sharedPlaces, zip, type Match, type RowProblem, type Sheet } from "@bloodmark/core";
import { Button, Dialog, Icon, toast } from "@bloodmark/react/ui";
import "./sheet-dialog.css";
import { fileName, save } from "./export";
import { fillEach, get, joinPdfs } from "./store";
import { show, useView } from "./view";

type Told = { level: "error" | "warning"; lines: number[]; column?: string; text: string };
const SHOWN = 12;
/** So many lines go to the engine at once. Between them the page answers and the count goes up. */
const STEP = 20;
const short = (value: unknown) => { const text = String(value ?? "").replace(/\s+/g, " "); return text.length > 34 ? `${text.slice(0, 32)}…` : text || "empty"; };
const count = (n: number, one: string, more = `${one}s`) => `${n.toLocaleString("en")} ${n === 1 ? one : more}`;

export function SheetDialog() {
  const open = useView((v) => v.window === "sheet"), file = useView((v) => v.sheet);
  return (
    <Dialog open={open} onClose={() => show({ window: null, sheet: null })} title="One PDF for each line" width={680}>
      {open && file && <Lines key={`${file.name} ${file.lastModified} ${file.size}`} file={file} />}
    </Dialog>
  );
}

function Lines({ file }: { file: File }) {
  // The work stays as it is behind the window, so it is read once.
  const [{ template, data, name }] = useState(get);
  const example = useMemo(() => { try { return JSON.parse(data) as object; } catch { return null; } }, [data]);
  const places = useMemo(() => placesOf(example), [example]);
  const [sheet, setSheet] = useState<Sheet | null>(null);
  const [wrong, setWrong] = useState(example ? "" : "The data here has a mistake. Correct it first, because it is the example for all PDFs.");
  const [matches, setMatches] = useState<Match[]>([]);
  /** Columns that people left out on purpose. */
  const [out, setOut] = useState(new Set<number>());
  const [told, setTold] = useState<Told[] | null>(null);
  const [done, setDone] = useState<number | null>(null);
  const here = useRef(true);
  useEffect(() => { here.current = true; return () => { here.current = false; }; }, []);

  async function read(wanted?: string) {
    try {
      const next = await readSheet(new Uint8Array(await file.arrayBuffer()), { sheet: wanted });
      if (!here.current) return;
      setSheet(next); setMatches(matchColumns(next.columns, example)); setOut(new Set()); setWrong("");
    } catch (error) {
      if (here.current) setWrong(error instanceof Error ? error.message : String(error));
    }
  }
  useEffect(() => { if (example) void read(); }, []);

  const open = matches.filter((one) => !one.path && !out.has(one.index)), used = matches.some((one) => one.path);
  const rows = useMemo(() => (sheet ? sheet.lines.map((line) => dataOf(line, matches, example!)) : []), [sheet, matches, example]);
  const ready = !!sheet && used && !open.length;

  /* Every line is checked before the first PDF. */
  useEffect(() => {
    setTold(null);
    if (!ready) return;
    let stopped = false;
    void (async () => {
      const all = new Map<string, Told>();
      const tell = (level: Told["level"], text: string, line: number, column?: string) => {
        const key = `${column}|${text}`, one = all.get(key) ?? { level, text, column, lines: [] };
        one.lines.push(line);
        all.set(key, one);
      };
      rows.forEach(({ problems }) => problems.forEach((one: RowProblem) => tell(one.level, one.message, one.line, one.column)));
      const good = rows.map((_, i) => i).filter((i) => !rows[i].problems.some((one) => one.level === "error"));
      try {
        for (let i = 0; i < good.length; i += STEP) {
          const part = good.slice(i, i + STEP), filled = await fillEach(template, part.map((at) => rows[at].data), false);
          if (stopped) return;
          filled.forEach(({ problems }, k) => { for (const { level, code, message, hint } of problems) tell(code === "missing_character" ? "error" : level, hint ? `${message} ${hint}` : message, sheet!.lines[part[k]].line); });
        }
        setTold([...all.values()].sort((a, b) => a.level.localeCompare(b.level)));
      } catch (error) { if (!stopped) setWrong(error instanceof Error ? error.message : String(error)); }
    })();
    return () => { stopped = true; };
  }, [ready, rows, template]);

  function place(index: number, path: string) {
    // A place takes one column. The one that was there needs a new one.
    setMatches(matches.map((one) => (one.index === index ? { ...one, path: path && path !== "-" ? path : undefined } : one.path === path ? { ...one, path: undefined } : one)));
    const next = new Set(out);
    if (path === "-") next.add(index); else next.delete(index);
    setOut(next);
  }

  async function make(kind: "zip" | "pdf" | "first") {
    const lines = kind === "first" ? rows.slice(0, 1) : rows, pdfs: Uint8Array[] = [], title = fileName(name);
    setDone(0);
    try {
      for (let i = 0; i < lines.length; i += STEP) {
        const part = await fillEach(template, lines.slice(i, i + STEP).map((one) => one.data), true);
        if (!here.current) return;
        for (const { pdf } of part) { if (!pdf) throw new Error("One of the lines has an error."); pdfs.push(pdf); }
        setDone(pdfs.length);
      }
      if (kind === "zip") save(`${title}.zip`, zip(fileNames(sheet!, matches).map((name, i) => ({ name, bytes: pdfs[i] }))) as BlobPart, "application/zip");
      else {
        const pdf = kind === "first" ? pdfs[0] : await joinPdfs(pdfs);
        const file = kind === "first" ? fileNames(sheet!, matches)[0] : `${title}.pdf`;
        const url = save(file, pdf as BlobPart, "application/pdf");
        toast(file, { action: { label: "Open", run: () => window.open(url) } });
      }
      if (kind === "zip") toast(`${title}.zip`, { note: count(pdfs.length, "PDF") });
    } catch (error) {
      toast("The PDFs were not made", { note: error instanceof Error ? error.message : String(error), tone: "problem" });
    } finally { if (here.current) setDone(null); }
  }

  if (wrong && !sheet) return <div className="bm-dialog-body pg-lines"><p className="pg-lines-wrong" role="alert"><Icon name="problem" />{wrong}</p></div>;
  if (!sheet) return <div className="bm-dialog-body pg-lines"><p role="status">Reading {file.name}</p></div>;
  const shared = sharedPlaces(example, matches), errors = told?.filter((one) => one.level === "error") ?? [], busy = done !== null;
  const state = wrong || (open.length ? `${count(open.length, "column needs", "columns need")} a place. Choose one, or leave it out.`
    : !used ? "Give at least one column a place."
      : !told ? "Checking every line"
        : errors.length ? "No PDF is made until these lines are right. Correct the file and open it again." : `All ${count(rows.length, "line")} can be printed.`);
  return (
    <div className="bm-dialog-body pg-lines">
      <p className="pg-lines-file">
        <b>{file.name}</b><span>{count(sheet.lines.length, "line")}</span>
        {sheet.names.length > 1 && (
          <select className="bm-field" aria-label="Sheet" value={sheet.name} disabled={busy} onChange={(event) => void read(event.target.value)}>
            {sheet.names.map((one) => <option key={one}>{one}</option>)}
          </select>
        )}
      </p>
      {sheet.notes.map((note) => <p key={note} className="pg-lines-note">{note}</p>)}
      <table>
        <thead><tr><th scope="col">Column</th><th scope="col">First line</th><th scope="col">Goes to</th></tr></thead>
        <tbody>
          {matches.map(({ column, index, path, could }) => {
            const first = could.length ? places.filter((one) => could.includes(one.path)) : [];
            return (
              <tr key={index}>
                <th scope="row">{column}</th>
                <td>{short(sheet.lines[0].cells[index].text)}</td>
                <td>
                  <select
                    className="bm-field" aria-label={`Place of ${column}`} disabled={busy} data-open={(!path && !out.has(index)) || undefined}
                    value={path ?? (out.has(index) ? "-" : "")} onChange={(event) => place(index, event.target.value)}
                  >
                    {!path && !out.has(index) && <option value="">Choose a place</option>}
                    <option value="-">Leave it out</option>
                    {first.length > 0 && <optgroup label="Fits the name">{first.map((one) => <option key={one.path} value={one.path}>{one.path}: {short(one.sample)}</option>)}</optgroup>}
                    <optgroup label="All places">{places.filter((one) => !first.includes(one)).map((one) => <option key={one.path} value={one.path}>{one.path}: {short(one.sample)}</option>)}</optgroup>
                  </select>
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
      {open.length > 1 && used && <Button size="s" kind="ghost" onClick={() => setOut(new Set([...out, ...open.map((one) => one.index)]))}>Leave out the other {open.length}</Button>}
      {shared.length > 0 && (
        <details>
          <summary>{count(shared.length, "value stays", "values stay")} the same in every PDF</summary>
          <ul>{shared.slice(0, 60).map((one) => <li key={one.path}><code>{one.path}</code> {short(one.sample)}</li>)}{shared.length > 60 && <li>and {shared.length - 60} more</li>}</ul>
        </details>
      )}
      <p className="pg-lines-state" role="status" data-wrong={errors.length > 0 || !!wrong || undefined}>{state}</p>
      {!!told?.length && (
        <ul className="pg-lines-problems">
          {told.slice(0, SHOWN).map((one) => (
            <li key={`${one.column}|${one.text}`} data-level={one.level}>
              <b>{one.lines.length === 1 ? "Line" : "Lines"} {one.lines.slice(0, 5).join(", ")}{one.lines.length > 5 && ` and ${one.lines.length - 5} more`}{one.column && `, ${one.column}`}</b> {one.text}
            </li>
          ))}
          {told.length > SHOWN && <li>and {told.length - SHOWN} more</li>}
        </ul>
      )}
      <footer>
        <Button kind="ghost" disabled={!told || errors.length > 0 || busy} onClick={() => void make("first")}>Try the first one</Button>
        <Button disabled={!told || errors.length > 0 || busy} onClick={() => void make("pdf")}>One PDF to print</Button>
        <Button kind="primary" icon="download" disabled={!told || errors.length > 0 || busy} onClick={() => void make("zip")}>{busy ? `${done} of ${rows.length}` : `Download ${count(rows.length, "PDF")}`}</Button>
      </footer>
    </div>
  );
}
