/** The list of fonts: the ones in the document, then all of Google Fonts, each in its own letters. Only what people pick is loaded as a whole. */

import { useEffect, useId, useMemo, useRef, useState, type CSSProperties, type KeyboardEvent } from "react";
import { faceOf, fontsOf } from "../faces.ts";
import { pickFiles } from "../files.ts";
import { between } from "../geometry.ts";
import { useNow, useSession } from "../session.ts";
import { Button, Icon, Pop } from "../ui";
import { askComputer, bringFamily, bringFile, canAskComputer, type OwnFont } from "./bring.ts";
import { findFamilies, readList, sampleOf, type Family, type Kind } from "./names.ts";

let list: Family[] | null = null;
/** All families, from a file of its own that loads when someone needs it. */
export function useFamilies(): Family[] | null {
  const [now, set] = useState(list);
  useEffect(() => { if (!now) void import("./google.ts").then(({ GOOGLE }) => set((list ??= readList(GOOGLE)))); }, []);
  return now;
}

const POPULAR = ["Inter", "Roboto", "Open Sans", "Montserrat", "Poppins", "Lato", "Noto Sans", "Nunito", "Work Sans", "DM Sans", "Playfair Display", "Merriweather", "Lora", "EB Garamond", "Oswald", "Bebas Neue", "Hind", "Mukta", "Caveat", "Dancing Script", "Roboto Mono", "JetBrains Mono"];
const KINDS: [Kind | "", string][] = [["", "All"], ["s", "Sans"], ["r", "Serif"], ["d", "Display"], ["h", "Script"], ["m", "Mono"]];
/** The height of a row, and how many of them show at once. */
const [ROW, SEEN] = [36, 9];

const samples = new Map<string, Promise<unknown>>();
/** The look of a family, when its small file is here. */
function useSample({ name, weights }: Family): CSSProperties | undefined {
  const css = `sample ${name}`;
  const [here, setHere] = useState(false);
  useEffect(() => {
    // Rows that fly by load nothing.
    const timer = setTimeout(() => {
      if (!samples.has(name)) {
        const face = new FontFace(css, `url(${sampleOf(name, weights.includes(400) ? 400 : weights[0])})`);
        document.fonts.add(face);
        samples.set(name, face.load());
      }
      samples.get(name)!.then(() => setHere(true), () => {});
    }, samples.has(name) ? 0 : 140);
    return () => clearTimeout(timer);
  }, [name]);
  return here ? { fontFamily: `"${css}"` } : undefined;
}

type Row = { title: string } | { own: string; label: string } | { family: Family } | { local: OwnFont };
const nameOf = (row: Row) => ("own" in row ? row.label : "family" in row ? row.family.name : "local" in row ? row.local.fullName : "");

function Name({ row }: { row: Row }) {
  const { doc, files } = useSession().now;
  if ("family" in row) return <Sampled family={row.family} />;
  return <span style={"own" in row ? (faceOf(row.own, false, doc, files) as CSSProperties) : "local" in row ? { fontFamily: `"${row.local.fullName}", "${row.local.family}"` } : undefined}>{nameOf(row)}</span>;
}
const Sampled = ({ family }: { family: Family }) => <span style={useSample(family)}>{family.name}</span>;

function List({ value, onPick }: { value: string | null; onPick: (font: string) => void }) {
  const session = useSession();
  const { t } = session;
  const doc = useNow((s) => s.doc);
  const families = useFamilies();
  const id = useId();
  const [typed, setTyped] = useState("");
  const [kind, setKind] = useState<Kind | "">("");
  const [local, setLocal] = useState<OwnFont[] | null>(null);
  const [top, setTop] = useState(0);
  const [at, setAt] = useState(-1);
  const [busy, setBusy] = useState("");
  const box = useRef<HTMLDivElement>(null);
  const rows = useMemo((): Row[] => {
    const wanted = typed.trim().toLowerCase();
    const has = (name: string) => name.toLowerCase().includes(wanted);
    if (local) return local.filter(({ fullName }) => has(fullName)).map((one) => ({ local: one }));
    const own = kind ? [] : fontsOf(doc).filter(({ label }) => has(label)).map(({ value, label }) => ({ own: value, label }));
    const found = findFamilies(families ?? [], typed, kind);
    if (wanted || kind) return [...own, ...found.map((family) => ({ family }))];
    const known = new Map(found.map((family) => [family.name, family]));
    return [{ title: "In this document" }, ...own, { title: "Popular" }, ...POPULAR.flatMap((name) => { const family = known.get(name); return family ? { family } : []; }), { title: "All fonts" }, ...found.map((family) => ({ family }))];
  }, [typed, kind, local, families, doc.font_files]);
  const first = Math.max(0, Math.floor(top / ROW) - 2);
  const back = () => { setAt(-1); setTop(0); box.current!.scrollTop = 0; };

  async function pick(row: Row | undefined) {
    if (!row || "title" in row || busy) return;
    setBusy(nameOf(row));
    const font = "own" in row ? row.own : "family" in row ? await bringFamily(session, row.family) : await row.local.blob().then((blob) => bringFile(session, blob, row.local.fullName), () => null);
    setBusy("");
    if (font) onPick(font);
  }
  async function pickFile() {
    const [file] = await pickFiles(".ttf,font/ttf");
    const font = file && await bringFile(session, file, file.name);
    if (font) onPick(font);
  }
  function onKeyDown(event: KeyboardEvent) {
    if (event.nativeEvent.isComposing) return;
    const way = event.key === "ArrowDown" ? 1 : event.key === "ArrowUp" ? -1 : 0;
    if (event.key === "Enter") void pick(rows[at] ?? (typed ? rows[0] : undefined));
    else if (way) {
      let next = between(at + way, 0, rows.length - 1);
      if (rows[next] && "title" in rows[next]) next = between(next + way, 0, rows.length - 1);
      setAt(next);
      const { scrollTop } = box.current!;
      box.current!.scrollTop = between(scrollTop, (next + 1.5 - SEEN) * ROW, next * ROW);
    } else return;
    event.preventDefault();
  }
  return (
    <div className="ed-fonts" onKeyDown={onKeyDown}>
      <label className="ed-well"><Icon name="search" /><input data-focus="" type="text" role="combobox" aria-expanded="true" aria-controls={id} aria-activedescendant={at >= 0 ? `${id}-${at}` : undefined} autoComplete="off" spellCheck={false} placeholder={t("Name, or a script such as Hindi")} aria-label={t("Search fonts")} value={typed} onChange={(e) => { setTyped(e.target.value); back(); }} /></label>
      {local ? <button type="button" className="ed-back" onClick={() => { setLocal(null); back(); }}><Icon name="left" />{t("Fonts on this computer")}</button>
        : <div className="ed-kinds" role="group" aria-label={t("Kind of font")}>{KINDS.map(([one, name]) => <button key={one} type="button" aria-pressed={kind === one} onClick={() => { setKind(one); back(); }}>{t(name)}</button>)}</div>}
      <div ref={box} className="ed-fontlist" id={id} role="listbox" aria-label={t("Fonts")} onScroll={(e) => setTop(e.currentTarget.scrollTop)}>
        <div style={{ height: rows.length * ROW }}>
          {rows.slice(first, first + SEEN + 5).map((row, i) => {
            const place = first + i;
            const style = { top: place * ROW };
            if ("title" in row) return <h4 key={place} style={style}>{t(row.title)}</h4>;
            const name = nameOf(row);
            const chosen = "own" in row && row.own === value;
            return <button key={`${place} ${name}`} id={`${id}-${place}`} type="button" role="option" tabIndex={-1} aria-selected={chosen} data-at={place === at || undefined} aria-busy={busy === name || undefined} style={style} onClick={() => void pick(row)}><Name row={row} />{busy === name ? <small>{t("Loading")}</small> : chosen && <Icon name="check" />}</button>;
          })}
        </div>
        {!rows.length && <p className="ed-none">{families || local ? t("No font has this name.") : t("Loading")}</p>}
      </div>
      <footer>
        <Button size="s" kind="ghost" icon="plus" onClick={() => void pickFile()}>{t("Font file")}</Button>
        {canAskComputer() && !local && <Button size="s" kind="ghost" icon="screen" onClick={() => void askComputer().then((fonts) => { if (fonts) { setLocal(fonts); back(); } })}>{t("From this computer")}</Button>}
      </footer>
    </div>
  );
}

/** A button with the font of now. It opens the list. */
export function FontPicker({ value, onPick, onLeave, size }: { value: string | null; onPick: (font: string) => void; onLeave?: () => void; size?: "s" }) {
  const session = useSession();
  const { t } = session;
  const { doc, files } = session.now;
  const label = value === null ? t("Mixed") : fontsOf(doc).find((font) => font.value === value)?.label ?? value;
  return (
    <Pop label={`${t("Font")}: ${label}`} size={size} onLeave={onLeave} face={<><span className="ed-font" style={value === null || size ? undefined : (faceOf(value, false, doc, files) as CSSProperties)}>{label}</span><Icon name="down" size={size && 12} /></>}>
      {(close) => <List value={value} onPick={(font) => { close(); onPick(font); }} />}
    </Pop>
  );
}
