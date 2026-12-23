/** Saves the file with the last choice. All other ways out of the editor are in the panel beside it. */

import { useEffect, useMemo, useState } from "react";
import { shortcutOf } from "./actions.ts";
import { choice, choose, copyImage, cutOf, exportAs, FORMATS, pixelsOf, printPdf, type Format, type Order } from "./pages/export.ts";
import { usePages } from "./pages/list.ts";
import { pagesIn, pagesText } from "./pages/order.ts";
import { saveJson } from "./save.ts";
import { useNow, useSession, useView, type Session } from "./session.ts";
import { useStore } from "./store.ts";
import { Button, Icon, Pop, Switch, Tabs, type IconName } from "./ui";

const keyOf = (session: Session, id: string) => shortcutOf(session.actions.find((action) => action.id === id)!);
type Row = { label: string; icon: IconName; id?: string; run: () => unknown };

function Ways({ busy, run, close, onOpen, small }: { busy: boolean; run: (order: Order) => Promise<boolean>; close: () => void; onOpen: (open: boolean) => void; small?: boolean }) {
  const session = useSession();
  const { t } = session;
  const { format, times } = useStore(choice, (now) => now);
  const count = useNow((s) => s.doc.pages.length);
  const selection = useNow((s) => s.selection);
  const front = Math.min(useView((v) => v.page), count - 1);
  const many = usePages(session, (s) => s.many);
  const chosen = many.length ? session.pages.chosen.map((id) => session.now.doc.pages.findIndex((page) => page.id === id)) : [front];
  const isImage = format !== "pdf";
  const [part, setPart] = useState<"all" | "page" | "some">("all");
  const [some, setSome] = useState(pagesText(chosen));
  const [selected, setSelected] = useState(selection.length > 0);
  const [source, setSource] = useState(false);
  const only = selected && selection.length > 0;
  const cut = useMemo(() => (isImage ? cutOf(session, { selected: only }) : null), [isImage, only, front]);
  const pages = part === "page" ? chosen : pagesIn(some, count);
  const wrong = !isImage && part === "some" && !pages;

  useEffect(() => { onOpen(true); return () => onOpen(false); }, []);

  const go = () => {
    if (wrong || (isImage && !cut)) return;
    void run(isImage ? { format, times, selected: only } : { format, source, ...(part === "all" ? {} : { pages: pages! }) }).then((done) => { if (done) close(); });
  };
  const rows: Row[] = [
    { label: t("Copy as an image"), icon: "copy", id: "copy-image", run: () => copyImage(session) },
    { label: t("Print"), icon: "print", id: "print", run: () => printPdf(session) },
    { label: t("Save a copy as JSON"), icon: "file", run: () => saveJson(session) },
    // On a phone there is no other place for these in sight.
    ...(small && session.versions.on ? [{ label: t("Versions"), icon: "clock" as const, run: () => session.versions.open(true) }] : []),
    ...(small ? [
      { label: t("New document"), icon: "file-plus" as const, run: () => session.act("new") },
      { label: t("Open a document"), icon: "upload" as const, run: () => session.act("open") },
    ] : []),
  ];
  return (
    <div className="ed-export-ways">
      <Tabs label={t("Kind of file")} value={format} onChange={(next) => choose({ format: next })} options={(Object.keys(FORMATS) as Format[]).map((value) => ({ value, label: FORMATS[value] }))} />
      {!isImage && count > 1 && (
        <Tabs
          label={t("Pages")} value={part} onChange={(next) => setPart(next as typeof part)}
          options={[{ value: "all", label: `${t("All")} ${count}` }, { value: "page", label: many.length ? `${chosen.length} ${t("chosen")}` : `${t("Page")} ${front + 1}` }, { value: "some", label: t("Some") }]}
        />
      )}
      {!isImage && count > 1 && part === "some" && (
        <label className="ed-export-some">
          <input
            className="bm-field" autoFocus value={some} placeholder="1-3, 5" aria-label={t("Which pages")} aria-invalid={wrong || undefined} inputMode="numeric" autoComplete="off" spellCheck={false}
            onFocus={(e) => e.target.select()} onChange={(e) => setSome(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter") go(); }}
          />
          <small data-wrong={wrong || undefined}>{wrong ? `${t("Write pages from 1 to")} ${count}, ${t("such as")} 1-3, 5.` : `${pages!.length} ${t("of")} ${count}`}</small>
        </label>
      )}
      {isImage && selection.length > 0 && (
        <Tabs label={t("What is on the image")} value={selected ? "selected" : "page"} onChange={(next) => setSelected(next === "selected")} options={[{ value: "selected", label: t("Selected") }, { value: "page", label: `${t("Page")} ${front + 1}` }]} />
      )}
      {(format === "png" || format === "jpeg") && (
        <div className="ed-export-size">
          <Tabs label={t("Size")} value={`${times}`} onChange={(next) => choose({ times: Number(next) })} options={["1", "2", "3"].map((value) => ({ value, label: `${value}x` }))} />
          <span className="ed-dim">{cut && `${pixelsOf(cut, times)} px`}</span>
        </div>
      )}
      {!isImage && <Switch checked={source} onChange={setSource}>{t("Can be opened here again")}{source && <small>{t("The document goes along in the file. Whoever has it can read and change it.")}</small>}</Switch>}
      <Button kind="primary" icon="download" busy={busy} disabled={wrong || (isImage && !cut)} onClick={go}>{t("Export")} {FORMATS[format]}</Button>
      <ul>
        {rows.map(({ label, icon, id, run: act }) => (
          <li key={label}><button type="button" className="bm-menu-item" onClick={() => { close(); void act(); }}><Icon name={icon} /><span className="bm-menu-label">{label}</span>{id && <kbd className="bm-kbd">{keyOf(session, id)}</kbd>}</button></li>
        ))}
      </ul>
    </div>
  );
}

export function ExportButton({ small }: { small?: boolean }) {
  const session = useSession();
  const { t } = session;
  const ready = useNow((s) => s.ready);
  const { format, times } = useStore(choice, (now) => now);
  const [busy, setBusy] = useState(false);
  const [open, setOpen] = useState(false);
  async function run(order: Order) {
    setBusy(true);
    // The button shows that it works before photos hold the page for a moment.
    await new Promise((next) => setTimeout(next, 30));
    try { return await exportAs(session, order); } finally { setBusy(false); }
  }
  const ways = (close: () => void) => <Ways {...{ busy, run, close, small }} onOpen={setOpen} />;
  if (small) return <Pop label={t("Export and more")} icon="download" kind="primary" align="end" disabled={!ready}>{ways}</Pop>;
  // While the panel is open, the main button is in there.
  const kind = open ? "secondary" : "primary";
  return (
    <div className="ed-export">
      <Button icon="download" kind={kind} disabled={!ready} busy={busy} data-tip={t(format === "pdf" ? "Save all pages as a PDF" : "Save this page as an image")} data-key={format === "pdf" ? keyOf(session, "export") : undefined} onClick={() => void run({ format, times })}>{t("Export")} {FORMATS[format]}</Button>
      <Pop label={t("Other ways to export")} icon="down" kind={kind} align="end" disabled={!ready}>{ways}</Pop>
    </div>
  );
}
