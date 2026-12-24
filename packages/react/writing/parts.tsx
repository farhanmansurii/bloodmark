/** The parts of the bar at the words that go beyond bold and italic: letters, lines, and what people add to a text. */

import { useState, type CSSProperties, type PointerEvent } from "react";
import { calculate } from "@bloodmark/editor/formulas";
import { pickImage } from "../clipboard.ts";
import type { Frame } from "../draw.ts";
import { NumberInput } from "../fields";
import { FontPicker } from "../fonts/FontPicker";
import { boxOnPage, useSession } from "../session.ts";
import { choose } from "../table/cells.ts";
import { addTable, emptyTable } from "../table/make.ts";
import { Button, Icon, IconButton, Menu, Pop } from "../ui";
import { familyOf, sizeOf } from "../words.ts";
import type { Look, Writer } from "../writer.ts";

/** A menu or a panel of the bar closes. The caret goes back into the text, unless people went on somewhere else. */
const back = (writer: Writer) => () => { if (writer.field.isConnected && document.activeElement?.closest(".ed-format")) writer.focus(); };

type Props = { writer: Writer; look: Look; frame: Frame };

/** What whole lines can be. Their sizes go with the size that most words of the document have. */
const STYLES = [{ name: "Title", by: 2.2, bold: true }, { name: "Heading", by: 1.5, bold: true }, { name: "Subheading", by: 1.2, bold: true }, { name: "Normal text", by: 1, bold: undefined }, { name: "Small print", by: 0.8, bold: undefined }];
/** A step of the size: small letters need small ones. */
const step = (size: number) => (size < 24 ? 1 : size < 48 ? 2 : 4);

export function Letters({ writer, look, frame }: Props) {
  const session = useSession();
  const { t } = session;
  const base = familyOf(frame.el.font);
  const size = look.size === 0 ? sizeOf(frame.el) : look.size;
  const font = look.font === "" ? base : look.font;
  const body = session.lookNow().size;
  const sizeFor = (by: number) => Math.max(6, Math.round(body * by));
  const resize = (to: number, done = true) => writer.style({ size: Math.max(2, Math.min(400, to)) }, done);
  const now = STYLES.find(({ by, bold }) => size === sizeFor(by) && look.bold === Boolean(bold));
  return (
    <>
      <Menu size="s" onLeave={back(writer)} label={t("Style of the lines")} items={() => STYLES.map(({ name, by, bold }) => ({
        label: t(name), checked: name === now?.name, face: <span className="ed-style" style={{ fontSize: Math.min(20, 9 + by * 5), fontWeight: bold ? 650 : 400 }}>A</span>,
        onSelect: () => { writer.focus(); writer.styleLines({ size: sizeFor(by), bold }); },
      }))}>{t(now?.name ?? "Style")}<Icon name="down" size={12} /></Menu>
      <FontPicker size="s" value={font} onLeave={back(writer)} onPick={(value) => {
        if (!writer.field.isConnected) return;
        writer.focus();
        writer.styleAll({ font: value === base ? undefined : value });
      }} />
      <span className="ed-count" role="group" aria-label={t("Size of the letters")}>
        <IconButton size="s" label={t("Smaller")} icon="minus" disabled={size === null} onClick={() => { writer.focus(); resize(size! - step(size! - 1)); }} />
        <span data-tip={t("Size of the letters")} onKeyDown={(e) => { if (e.key === "Enter" || e.key === "Escape") { e.preventDefault(); setTimeout(() => writer.focus()); } }}>
          <NumberInput label={t("Size of the letters")} value={size} min={2} max={400} digits={1} onChange={resize} />
        </span>
        <IconButton size="s" label={t("Larger")} icon="plus" disabled={size === null} onClick={() => { writer.focus(); resize(size! + step(size!)); }} />
      </span>
      <span className="bm-format-rule" />
    </>
  );
}

/** The colours of the pens on a desk. All of them keep dark words readable. */
const PENS = [["Yellow", "#fff2a8"], ["Green", "#cdf3d3"], ["Blue", "#cfe6ff"], ["Pink", "#ffd9e6"], ["Orange", "#ffe0c2"], ["Grey", "#e6e8ec"]];
export function Highlight({ writer, look }: Omit<Props, "frame">) {
  const { t } = useSession();
  return (
    <Pop size="s" label={t("Highlight")} icon="highlight" onLeave={back(writer)}>
      {(close) => (
        <div className="ed-pens">
          {PENS.map(([name, color]) => <button key={color} type="button" className="ed-pen" aria-label={t(name)} data-tip={t(name)} aria-pressed={look.highlight === color} style={{ background: color }} onClick={() => { close(); writer.focus(); writer.style({ highlight: color }); }} />)}
          <IconButton size="s" label={t("No highlight")} icon="close" disabled={!look.highlight && look.highlight !== null} onClick={() => { close(); writer.focus(); writer.style({ highlight: undefined }); }} />
        </div>
      )}
    </Pop>
  );
}

const SIDES = [["left", "Left"], ["center", "Centre"], ["right", "Right"]] as const;
export function Align({ writer, look, frame }: Props) {
  const { t } = useSession();
  const now = look.align || String(frame.el.align ?? "left");
  return (
    <Menu size="s" onLeave={back(writer)} square label={t("Align")} items={() => SIDES.map(([to, name]) => ({ label: t(name), icon: `align-${to}` as const, checked: now === to, onSelect: () => { writer.focus(); writer.align(to); } }))}>
      <Icon name={now === "center" || now === "right" ? `align-${now}` : "align-left"} />
    </Menu>
  );
}

/** A table, an image or the result of a sum. The first two are elements of their own, and hang under the text. */
export function Add({ writer, frame }: Omit<Props, "look">) {
  const session = useSession();
  const { t } = session;
  const [sums, setSums] = useState(false);
  const under = () => ({ page: session.pageOf(frame.el.id!), box: boxOnPage(frame) });
  return (
    <Pop size="s" align="end" label={t("Add a table, an image or a sum")} face={<><Icon name="plus" /><Icon name="down" size={12} /></>} onLeave={() => { setSums(false); back(writer)(); }}>
      {(close) => sums ? <Sum writer={writer} close={close} /> : (
        <div className="ed-adds">
          <TableGrid onPick={(cols, rows) => {
            close();
            const id = addTable(session, emptyTable(session, cols, rows), undefined, true);
            if (id) choose(session, { row: -1, col: 0 });
          }} />
          <hr />
          <button type="button" className="bm-menu-item" onClick={() => { const place = under(); close(); void pickImage(session, place); }}><Icon name="image" /><span className="bm-menu-label">{t("Image")}</span></button>
          <button type="button" className="bm-menu-item" onClick={() => setSums(true)}><Icon name="formula" /><span className="bm-menu-label">{t("Calculation")}</span></button>
        </div>
      )}
    </Pop>
  );
}

const [COLS, ROWS] = [7, 6];
/** Point at the size, and click. With the keys, the arrows change it and Enter takes it. */
function TableGrid({ onPick }: { onPick: (cols: number, rows: number) => void }) {
  const { t } = useSession();
  const [[cols, rows], setSize] = useState([3, 3]);
  const at = (event: PointerEvent<HTMLElement>): [number, number] => {
    const { left, top, width, height } = event.currentTarget.getBoundingClientRect();
    const place = (from: number, size: number, count: number) => Math.max(1, Math.min(count, Math.ceil((from / size) * count)));
    return [place(event.clientX - left, width, COLS), place(event.clientY - top, height, ROWS)];
  };
  return (
    <>
      <p className="ed-adds-head"><Icon name="table" />{t("Table")}<output>{cols} × {rows}</output></p>
      <button
        type="button" className="ed-grid" style={{ "--cols": COLS } as CSSProperties} aria-label={`${t("Table")}: ${cols} ${t("columns")}, ${rows} ${t("rows")}`}
        onPointerMove={(e) => setSize(at(e))} onClick={(e) => { if (!e.detail) onPick(cols, rows); }} onPointerUp={(e) => onPick(...at(e))}
        onKeyDown={(e) => {
          const [x, y] = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key] ?? [0, 0];
          if (!x && !y) return;
          e.preventDefault();
          setSize([Math.max(1, Math.min(COLS, cols + x)), Math.max(1, Math.min(ROWS, rows + y))]);
        }}
      >{Array.from({ length: COLS * ROWS }, (_, i) => <i key={i} data-on={(i % COLS < cols && Math.floor(i / COLS) < rows) || undefined} />)}</button>
    </>
  );
}

/** Words that are a sum already, such as "1200 * 1.18". */
const isSum = (words: string) => /^[\d\s.,+\-−*/×÷()%₹$€£]+$/.test(words) && /\d\s*[-+−*/×÷]\s*[\d(₹$€£]/.test(words);
function Sum({ writer, close }: { writer: Writer; close: () => void }) {
  const { t } = useSession();
  const [replaces] = useState(() => isSum(writer.chosen));
  const [typed, setTyped] = useState(replaces ? writer.chosen.trim() : "");
  const { text, wrong } = calculate(typed);
  const done = () => { if (wrong || !text) return; writer.insert(text, replaces); close(); };
  return (
    <form className="ed-sum" onSubmit={(e) => { e.preventDefault(); done(); }}>
      <label><span>{t("Calculation")}</span><input className="bm-format-address" autoFocus autoComplete="off" spellCheck={false} placeholder="1,200 * 1.18" value={typed} onChange={(e) => setTyped(e.target.value)} /></label>
      <p role="status" data-wrong={(typed.trim() && wrong) || undefined}>{!typed.trim() ? t("+ - * / and brackets, 18%, round(...)") : wrong ? t(wrong) : <>= <b>{text}</b></>}</p>
      <Button size="s" kind="primary" type="submit" disabled={Boolean(wrong) || !text}>{t(replaces ? "Replace with the result" : "Put the result in the text")}</Button>
    </form>
  );
}
