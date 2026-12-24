/** Tables on the clipboard, as spreadsheets and web pages write and read them. */

import { formulaOf } from "@bloodmark/editor/formulas";
import { clear, fillCells, isNumeric, makeTable, readCells, slotsOf, textOf, textsIn, toTableHtml, writeCells, type Cell, type Look, type Table } from "@bloodmark/editor/table";
import { withFooter } from "@bloodmark/editor/totals";
import type { Point } from "../geometry.ts";
import { contrast } from "../insert/look.ts";
import type { Session } from "../session.ts";
import { cellsIn, choose, edit, roomOf } from "./cells.ts";
import { addTable } from "./make.ts";

export type Pasted = { /** Cells that were copied here. */ cells?: string; html?: string; words?: string };
const CELLS = "application/x-bloodmark-cells";
export const pastedIn = (data: DataTransfer): Pasted => ({ cells: data.getData(CELLS), html: data.getData("text/html"), words: data.getData("text/plain") });

const brush = document.createElement("canvas").getContext("2d")!;
/** Any colour of a web page as `#aabbcc`. Nothing for white, black and what one can see through: those are the paper and the ink. */
function hexOf(css: string | null | undefined, plain: (hex: string) => boolean): string | undefined {
  if (!css) return undefined;
  brush.fillStyle = "#010203";
  brush.fillStyle = css;
  const hex = String(brush.fillStyle);
  return /^#[0-9a-f]{6}$/.test(hex) && hex !== "#010203" && !plain(hex) ? hex : undefined;
}
const isPaper = (hex: string) => contrast(hex, "#ffffff") < 1.03;
const isInk = (hex: string) => contrast(hex, "#ffffff") > 11;

/** The table that another program copied. `null` when there is none, or when there are words around it that would get lost. */
export function readTable(html: string): Cell[][] | null {
  if (!/<table/i.test(html)) return null;
  const page = new DOMParser().parseFromString(html, "text/html");
  const tables = [...page.querySelectorAll("table")];
  const [table] = tables;
  if (tables.length !== 1) return null;
  // Excel writes the looks of its cells as classes.
  const classes = new Map<string, CSSStyleDeclaration>();
  for (const { textContent } of page.querySelectorAll("style")) {
    const sheet = new CSSStyleSheet();
    try { sheet.replaceSync(textContent!.replace(/<!--|-->/g, "")); } catch { continue; }
    for (const rule of sheet.cssRules) if (rule instanceof CSSStyleRule && /^\.[\w-]+$/.test(rule.selectorText)) classes.set(rule.selectorText.slice(1), rule.style);
  }
  const stylesOf = (el: HTMLElement) => [el.style, ...[...el.classList].flatMap((name) => classes.get(name) ?? [])];
  const first = (el: HTMLElement, key: "backgroundColor" | "textAlign") => stylesOf(el).map((style) => style[key]).find(Boolean);

  const cellOf = (cell: HTMLTableCellElement): Cell => {
    let text = "";
    const looks: Look[] = [];
    const walk = (node: Node) => {
      if (node instanceof Text) {
        const part = node.data.replace(/[ \t\r\n]+/g, " ");
        text += /(?:^|[ \n])$/.test(text) ? part.trimStart() : part;
        if (!part.trim()) return;
        const look: Look = {};
        for (let el = node.parentElement!; ; el = el.parentElement!) {
          for (const { fontWeight, fontStyle, color } of stylesOf(el)) {
            if (fontWeight) look.bold ??= fontWeight === "bold" || Number(fontWeight) >= 600;
            if (fontStyle) look.italic ??= fontStyle !== "normal";
            look.color ??= color || undefined;
          }
          if (/^(?:B|STRONG|TH)$/.test(el.tagName)) look.bold ??= true;
          if (/^(?:I|EM)$/.test(el.tagName)) look.italic ??= true;
          if (el.tagName === "FONT") look.color ??= el.getAttribute("color") ?? undefined;
          if (el === cell) break;
        }
        looks.push(look);
      } else if (node instanceof HTMLElement) {
        if (/^(?:STYLE|SCRIPT)$/.test(node.tagName)) return;
        const isLine = /^(?:P|DIV|LI)$/.test(node.tagName) && text.trim() && !text.endsWith("\n");
        if (node.tagName === "BR" || isLine) text = `${text.trimEnd()}\n`;
        node.childNodes.forEach(walk);
      }
    };
    walk(cell);
    const all = <K extends keyof Look>(key: K) => (looks.length && looks.every((look) => look[key] === looks[0][key]) ? looks[0][key] : undefined);
    const fill = hexOf(first(cell, "backgroundColor") || cell.getAttribute("bgcolor") || first(cell.parentElement!, "backgroundColor"), isPaper);
    const color = hexOf(all("color") as string, isInk) ?? (fill && all("color") ? hexOf(all("color") as string, () => false) : undefined);
    const align = first(cell, "textAlign") || cell.getAttribute("align");
    const look: Look = {
      ...(all("bold") ? { bold: true } : {}), ...(all("italic") ? { italic: true } : {}),
      // White words on a colour that did not come along would be gone.
      ...(color && contrast(color, fill ?? "#ffffff") >= 2 ? { color } : {}), ...(fill ? { fill } : {}), ...(align === "center" || align === "right" ? { align } : {}),
    };
    const words = text.replace(/\u00a0/g, " ").trim();
    return Object.keys(look).length ? { text: words, ...look } : words;
  };

  // A cell that goes over several rows leaves empty ones under it.
  const rows: Cell[][] = [];
  const open: number[] = [];
  for (const row of table.rows) {
    const cells: Cell[] = [];
    let col = 0;
    const skip = () => { while (open[col] > 0) { open[col] -= 1; cells.push(""); col += 1; } };
    for (const cell of row.cells) {
      skip();
      const made = cellOf(cell);
      const wide = Math.max(1, cell.colSpan);
      cells.push(wide > 1 ? { ...(typeof made === "string" ? { text: made } : made), span: wide } : made);
      for (let i = 0; i < wide; i++) open[col + i] = cell.rowSpan - 1;
      col += wide;
    }
    skip();
    rows.push(cells);
  }
  table.remove();
  page.querySelectorAll("style, script, title").forEach((el) => el.remove());
  return rows.length && !page.body.textContent!.trim() ? rows : null;
}

/** Text with tabs between its cells. Program code has them too, but only at the start of its lines. */
function readTabs(words: string): Cell[][] | null {
  if (!words.includes("\t")) return null;
  const rows = readCells(words);
  return rows.every((row) => row.length === rows[0].length) && rows[0].length > 1 && !rows.every(([first]) => !first) ? rows : null;
}
const several = (cells: Cell[][] | null) => (cells && (cells.length > 1 || cells[0].length > 1) ? cells : null);

/** The table on the clipboard. `null` when it is something else. */
export const tableFrom = ({ cells, html = "", words = "" }: Pasted): Cell[][] | null =>
  several(cells ? (JSON.parse(cells) as Cell[][]) : null) ?? several(readTable(html)) ?? several(readTabs(words));

/** Pastes into the chosen cells, or a table as a new one onto the page. Returns false when it is not for a table. */
export function pasteTable(session: Session, pasted: Pasted, at?: Point & { page: number }): boolean {
  const cells = tableFrom(pasted);
  const now = cellsIn(session);
  if (!now) return cells ? Boolean(addTable(session, withFooter(makeTable(cells)), at)) : false;
  const words = (pasted.words ?? "").replace(/\r\n?/g, "\n").replace(/\n+$/, "");
  const own = cells ?? (pasted.cells ? (JSON.parse(pasted.cells) as Cell[][]) : words.split("\n").map((line) => [line]));
  if (!own.flat().some((cell) => textOf(cell)) && !cells) return false;
  const { area, table } = now;
  // Something small fills a larger area, as in every spreadsheet.
  const [tall, wide] = [own.length, Math.max(...own.map((row) => row.reduce((sum, cell) => sum + ((typeof cell === "object" && cell.span) || 1), 0)))];
  const times = (room: number, size: number) => (room % size ? 1 : room / size);
  const [down, across] = [times(area.bottom - area.top + 1, tall), times(area.right - area.left + 1, wide)];
  const all = Array.from({ length: tall * down }, (_, row) => Array.from({ length: across }, () => own[row % tall]).flat());
  if (!edit(session, () => withNumbers(table, fillCells(table, { row: area.top, col: area.left }, all, ...roomOf(session, table.id!))))) return true;
  choose(session, { row: area.top, col: area.left }, { row: area.top + all.length - 1, col: area.left + wide * across - 1 });
  return true;
}
/** In new columns, numbers stand at the right and words at the left, as in a new table. */
const withNumbers = (before: Table, after: Table): Table =>
  after.columns.length === before.columns.length ? after : { ...after, columns: after.columns.map((column, col) => (col < before.columns.length ? column : { ...column, align: isNumeric(after, col) ? "right" : "left" })) };

/** The chosen cells for the clipboard, in three ways: for us, for spreadsheets, and as text. */
export function takeCells(session: Session, clipboard: DataTransfer, cut: boolean): Required<Pasted> | null {
  const now = cellsIn(session);
  if (!now) return null;
  const { table, area } = now;
  const rows: Cell[][] = [];
  for (let row = area.top; row <= area.bottom; row++) rows.push(slotsOf(table, row).filter(({ col, span }) => col <= area.right && col + span > area.left)
    // The names in a formula mean cells of this place, so its result goes along and the formula stays.
    .map(({ cell }) => (formulaOf(cell) === undefined ? cell : { ...(cell as object), formula: undefined })));
  const copied = { cells: JSON.stringify(rows), html: toTableHtml(table, area), words: writeCells(textsIn(table, area)) };
  clipboard.setData(CELLS, copied.cells);
  clipboard.setData("text/html", copied.html);
  clipboard.setData("text/plain", copied.words);
  if (cut) edit(session, () => clear(table, area));
  return copied;
}
