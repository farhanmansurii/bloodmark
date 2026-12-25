/** Rich text on the clipboard, as other programs write and read it. */

import { linkTo, runLabel, type Block, type TextRun } from "@bloodmark/editor";

const BLOCKS = /^(?:ADDRESS|ARTICLE|BLOCKQUOTE|DD|DIV|DL|DT|FIGURE|FOOTER|H[1-6]|HEADER|LI|MAIN|OL|P|PRE|SECTION|TABLE|TBODY|TD|TH|TR|UL)$/;
/** An address that opens a page, a mail or a call. Everything else, such as a script, is no link. */
export const isAddress = (address: string) => /^(?:https?:|mailto:|tel:)\S+$/i.test(address);
/** Reads an address as people type it: `x.org` and `asha@x.org` are enough. `null` when it is none. */
export function readAddress(typed: string): string | null {
  const text = typed.trim();
  if (isAddress(text)) return text;
  if (/^[^\s@/:]+@[^\s@/]+\.[^\s@/]+$/.test(text)) return `mailto:${text}`;
  return /^[^\s/:@]+\.[^\s/:@.]+(?::\d+)?(?:[/?#]\S*)?$/.test(text) ? `https://${text}` : null;
}

/** What has no place in a text of words. The words of a table stay, one cell in each line. */
const LOST: Record<string, string> = { IMG: "picture", SVG: "picture", PICTURE: "picture", CANVAS: "picture", VIDEO: "video", AUDIO: "sound", IFRAME: "page", OBJECT: "page", TABLE: "table", INPUT: "field", SELECT: "field", TEXTAREA: "field" };

/** Reads what a web page, Google Docs, Word or a mail put on the clipboard. `null` when there are no words. `lost` hears what is left out. */
export function fromHtml(html: string, lost?: (what: string) => void): Block[] | null {
  if (!html) return null;
  const { body } = new DOMParser().parseFromString(html, "text/html");
  const blocks: Block[] = [];
  let line: Block | null = null;
  const start = (look: Partial<Block> = {}) => { line = { ...look, runs: [] }; blocks.push(line); };

  function walk(node: Node, look: Partial<TextRun>, block: Partial<Block>, keep: boolean) {
    if (node instanceof Text) {
      let text = keep ? node.data : node.data.replace(/[ \t\r\n]+/g, " ");
      const parts = keep ? text.split("\n") : [text];
      parts.forEach((part, index) => {
        if (index) start(block);
        text = part.replace(/\u00a0/g, " ");
        // Between two blocks, spaces are only the way the page was written.
        if (!keep && (!line?.runs.length || /\s$/.test(runLabel(line.runs.at(-1)!)))) text = text.trimStart();
        if (!text) return;
        if (!line) start(block);
        line!.runs.push({ text, ...look });
      });
      return;
    }
    const gone = LOST[node.nodeName.toUpperCase()];
    if (gone) lost?.(gone);
    if (!(node instanceof HTMLElement) || /^(?:STYLE|SCRIPT|META|TITLE|LINK)$/.test(node.tagName)) return;
    const { tagName: tag, style } = node;
    if (tag === "BR") { start(block); return; }
    // Word writes the sign of a list as text.
    const word = node.getAttribute("style") ?? "";
    if (/mso-list:\s*ignore/i.test(word)) return;
    const weight = style.fontWeight;
    const next = { ...look };
    if (weight ? weight === "bold" || Number(weight) >= 600 : /^(?:B|STRONG)$/.test(tag)) next.bold = true;
    else if (weight) delete next.bold;
    if (style.fontStyle ? style.fontStyle !== "normal" : /^(?:I|EM)$/.test(tag)) next.italic = true;
    if (/underline/.test(style.textDecoration) || tag === "U") next.underline = true;
    if (tag === "A" && isAddress(node.getAttribute("href") ?? "")) Object.assign(next, linkTo(node.getAttribute("href")!));
    const heading = /^H([1-6])$/.exec(tag);
    const list = tag === "LI" ? (node.closest("ol, ul")?.tagName === "OL" ? "number" : "bullet")
      : /mso-list:/i.test(word) ? (/^\W*\d/.test(node.textContent!) ? "number" : "bullet") : undefined;
    const own = heading ? { heading: Math.min(3, Number(heading[1])) } : list ? { list } : block;
    const isBlock = BLOCKS.test(tag);
    // The weight of a heading is part of the heading.
    if (heading) delete next.bold;
    if (isBlock) line = null;
    for (const child of node.childNodes) walk(child, next, own, keep || tag === "PRE" || /^pre/.test(style.whiteSpace));
    if (isBlock) line = null;
  }
  walk(body, {}, {}, false);
  for (const { runs } of blocks) if (runs.length) runs.at(-1)!.text = runs.at(-1)!.text!.trimEnd();
  const lines = blocks.map((one) => (one.runs.length ? one : { ...one, runs: [{ text: "" }] }));
  while (lines.length && !lines.at(-1)!.runs.some(runLabel)) lines.pop();
  return lines.length ? lines : null;
}

const letters = (text: string) => text.replace(/[&<>"]/g, (sign) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[sign]!);
function runHtml(run: TextRun): string {
  let html = letters(runLabel(run));
  if (run.bold) html = `<b>${html}</b>`;
  if (run.italic) html = `<i>${html}</i>`;
  const linked = run.link && isAddress(run.link);
  if (run.underline && !run.link) html = `<u>${html}</u>`;
  return linked ? `<a href="${letters(run.link)}">${html}</a>` : html;
}
/** HTML that is safe to put into a page: every letter is a letter, and a link opens a page, a mail or a call. */
export function toHtml(blocks: Block[]): string {
  let list = "";
  let html = "";
  for (const block of [...blocks, null]) {
    const next = block?.list === "bullet" ? "ul" : block?.list === "number" ? "ol" : "";
    if (list && list !== next) html += `</${list}>`;
    if (next && list !== next) html += `<${next}>`;
    list = next;
    if (!block) break;
    const tag = next ? "li" : block.heading ? `h${block.heading}` : "p";
    html += `<${tag}>${block.runs.map(runHtml).join("") || "<br>"}</${tag}>`;
  }
  return html;
}
