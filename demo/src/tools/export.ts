/** What a PDF says, as plain text or Markdown, and photos as pages. */

export type Block = { x: number; y: number; w: number; h: number; text: string; size: number; bold: boolean };

const n = (value: number) => Math.round(value * 100) / 100;
const boldFont = (font: unknown) => /bold/i.test(String(font ?? ""));

function textOf(el: any): string {
  if (typeof el.text === "string") return el.text.replace(/\r\n?/g, "\n");
  if (Array.isArray(el.paragraphs)) return el.paragraphs.map((one: any) => (one?.runs ?? []).map((run: any) => typeof run?.text === "string" ? run.text : typeof run?.label === "string" ? run.label : "").join("")).join("\n");
  return "";
}

function sizeOf(el: any): number {
  const base = typeof el.font_size === "number" ? el.font_size : 12;
  if (!Array.isArray(el.paragraphs)) return base;
  const sizes = el.paragraphs.flatMap((one: any) => (one?.runs ?? []).map((run: any) => typeof run?.size === "number" ? run.size : base));
  return sizes.length ? Math.max(...sizes) : base;
}

function boldOf(el: any): boolean {
  if (el.bold === true || boldFont(el.font)) return true;
  if (!Array.isArray(el.paragraphs)) return false;
  const runs = el.paragraphs.flatMap((one: any) => one?.runs ?? []).filter((run: any) => run?.text || run?.label);
  return runs.length > 0 && runs.every((run: any) => run.bold === true || boldFont(run.font));
}

/** The texts of a document from `Engine.importPdf`, also inside groups, placed by the boxes of their ids. */
export function blocksOf(document: any, boxes: { id: string; x: number; y: number; w: number; h: number }[][]): Block[][] {
  const pages = Array.isArray(document?.pages) ? document.pages : [];
  return pages.map((page: any, i: number) => {
    const at = new Map((boxes?.[i] ?? []).map((box) => [box.id, box])), out: Block[] = [];
    const walk = (elements: any[]): void => {
      for (const el of elements ?? []) {
        if (!el || typeof el !== "object") continue;
        if (el.type === "group") { walk(el.elements); continue; }
        if (el.type !== "text") continue;
        const text = textOf(el);
        if (!text.trim()) continue;
        const box = el.id != null ? at.get(el.id) : undefined, size = sizeOf(el);
        out.push({
          x: box?.x ?? (typeof el.x === "number" ? el.x : 0), y: box?.y ?? (typeof el.y === "number" ? el.y : 0),
          w: box?.w ?? (typeof el.w === "number" ? el.w : 0), h: box?.h ?? (typeof el.h === "number" ? el.h : size),
          text, size, bold: boldOf(el),
        });
      }
    };
    walk(page?.elements);
    return out;
  });
}

type Line = Block;
type Row = { top: number; bottom: number; cells: Line[] };
const high = (block: Block) => block.h || block.size || 12;

// One text can hold several lines. Each line stands on its own row.
function linesOf(page: Block[]): Line[] {
  const out: Line[] = [];
  for (const block of page ?? []) {
    const parts = block.text.split("\n"), step = (block.h || (block.size || 12) * 1.2) / parts.length;
    parts.forEach((text, i) => { const trimmed = text.trim(); if (trimmed) out.push({ ...block, text: trimmed, y: block.y + i * step, h: step }); });
  }
  return out;
}

function rowsOf(page: Block[]): Row[] {
  const rows: Row[] = [];
  for (const line of linesOf(page).sort((a, b) => a.y - b.y || a.x - b.x)) {
    const row = rows.at(-1), overlap = row ? Math.min(line.y + high(line), row.bottom) - Math.max(line.y, row.top) : 0;
    if (row && overlap >= 0.4 * Math.min(high(line), row.bottom - row.top || high(line))) {
      row.cells.push(line);
      row.top = Math.min(row.top, line.y);
      row.bottom = Math.max(row.bottom, line.y + high(line));
    } else rows.push({ top: line.y, bottom: line.y + high(line), cells: [line] });
  }
  for (const row of rows) row.cells.sort((a, b) => a.x - b.x);
  return rows;
}

// Blocks far apart on one line keep a tab between them; near ones were split by the PDF, so a space joins them.
const far = (a: Block, b: Block) => b.x - (a.x + a.w) > Math.max(16, 2 * Math.max(a.size, b.size));
const apart = (prev: { top: number; bottom: number }, next: { top: number; bottom: number }) => next.top - prev.bottom > 1.4 * (prev.bottom - prev.top);

function rowText(row: Row, escape?: (text: string) => string): string {
  return row.cells.map((cell, i) => `${i && far(row.cells[i - 1], cell) ? "\t" : i ? " " : ""}${escape ? escape(cell.text) : cell.text}`).join("");
}

/** The texts in reading order: rows top to bottom, left to right in a row, a tab between far blocks, an empty line after a large gap, a form feed between pages. */
export function plainText(pages: Block[][]): string {
  return (pages ?? []).map((page) => {
    const rows = rowsOf(page ?? []), lines: string[] = [];
    rows.forEach((row, i) => { if (i && apart(rows[i - 1], row)) lines.push(""); lines.push(rowText(row)); });
    return lines.join("\n");
  }).join("\f");
}

const esc = (text: string) => text.replace(/[\\`*_[\]#|<>]/g, "\\$&").replace(/^(\d+)([.)])(?=\s)/, "$1\\$2").replace(/^([-+>])/, "\\$1");

// How many rows from `i` stand in columns under the first one: the same count, starting within a few points.
function tableRows(rows: Row[], i: number): number {
  const head = rows[i], edges = head.cells.map((cell) => cell.x), reach = Math.max(6, ...head.cells.map((cell) => cell.size)) * 0.8;
  if (edges.length < 3) return 0;
  let count = 1;
  while (i + count < rows.length && rows[i + count].cells.length === edges.length
    && rows[i + count].cells.every((cell, j) => Math.abs(cell.x - edges[j]) <= reach)) count += 1;
  return count >= 2 ? count : 0;
}

/** The texts as Markdown, with a line between pages: large lines are headings, a short bold line stays bold, aligned columns become a table, and Markdown signs are escaped. */
export function markdown(pages: Block[][]): string {
  const sizes = (pages ?? []).flatMap((page) => linesOf(page ?? []).map((line) => line.size || 12)).sort((a, b) => a - b);
  const usual = sizes.length ? sizes[Math.floor(sizes.length / 2)] : 12;
  return (pages ?? []).map((page) => {
    const rows = rowsOf(page ?? []), items: { top: number; bottom: number; text: string }[] = [];
    for (let i = 0; i < rows.length; i++) {
      const count = tableRows(rows, i);
      if (count) {
        const cells = (row: Row) => `| ${row.cells.map((cell) => esc(cell.text)).join(" | ")} |`;
        const table = [cells(rows[i]), `| ${" --- |".repeat(rows[i].cells.length).trim()}`, ...rows.slice(i + 1, i + count).map(cells)].join("\n");
        items.push({ top: rows[i].top, bottom: rows[i + count - 1].bottom, text: table });
        i += count - 1;
        continue;
      }
      const row = rows[i], ratio = Math.max(...row.cells.map((cell) => cell.size || 12)) / usual, text = rowText(row, esc);
      const marks = ratio >= 1.75 ? "# " : ratio >= 1.4 ? "## " : ratio >= 1.2 ? "### " : "";
      const bold = !marks && row.cells.every((cell) => cell.bold) && text.length <= 80;
      items.push({ top: row.top, bottom: row.bottom, text: `${marks}${bold ? `**${text}**` : text}` });
    }
    return items.map((item, i) => `${i && apart(items[i - 1], item) ? "\n" : ""}${i ? "\n" : ""}${item.text}`).join("");
  }).join("\n\n---\n\n");
}

/** A page for one photo: A4, lying when the photo lies, the photo as large as it fits with no margin. A photo smaller than the page at 96 dpi keeps its size, in the middle. */
export function picturePage(name: string, w: number, h: number): object {
  const pageW = 595.28, pageH = 841.89, lying = w > h;
  const wide = lying ? pageH : pageW, tall = lying ? pageW : pageH;
  const at96 = [Math.max(w, 1) * 0.75, Math.max(h, 1) * 0.75], scale = Math.min(wide / at96[0], tall / at96[1], 1);
  const pw = at96[0] * scale, ph = at96[1] * scale;
  return {
    size: "A4", ...(lying ? { landscape: true } : {}),
    elements: [{ type: "image", x: n((wide - pw) / 2), y: n((tall - ph) / 2), w: n(pw), h: n(ph), src: name, fit: "fill" }],
  };
}
