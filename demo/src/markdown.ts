/** Reads the part of Markdown that the documents in this repository use. */

export type Block =
  | { kind: "heading"; level: number; text: string; id: string }
  | { kind: "text" | "quote"; text: string }
  | { kind: "code"; language: string; text: string }
  | { kind: "list"; ordered: boolean; items: Block[][] }
  | { kind: "table"; head: string[]; rows: string[][] };

const FENCE = /^```(\S*)/;
const ITEM = /^(-|\d+\.) +/;
const STARTS = [/^#{1,4} /, FENCE, ITEM, /^\|/, /^> /];

/** A bar inside `code` belongs to the cell. */
const cells = (row: string) => row.trim().slice(1, -1).split(/\|(?=(?:[^`]*`[^`]*`)*[^`]*$)/).map((cell) => cell.trim());
export const slug = (text: string) => text.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");

export function readMarkdown(source: string): Block[] {
  const lines = source.split("\n");
  const blocks: Block[] = [];
  let at = 0;
  const take = (while_: (line: string) => boolean) => {
    const from = at;
    while (at < lines.length && while_(lines[at])) at += 1;
    return lines.slice(from, at);
  };

  while (at < lines.length) {
    const line = lines[at];
    const heading = /^(#{1,4}) (.+)/.exec(line);
    const item = ITEM.exec(line);
    if (!line.trim()) {
      at += 1;
    } else if (heading) {
      blocks.push({ kind: "heading", level: heading[1].length, text: heading[2], id: slug(heading[2]) });
      at += 1;
    } else if (FENCE.test(line)) {
      at += 1;
      blocks.push({ kind: "code", language: FENCE.exec(line)![1], text: take((l) => !l.startsWith("```")).join("\n") });
      at += 1;
    } else if (line.startsWith("|")) {
      const [head, , ...rows] = take((l) => l.startsWith("|")).map(cells);
      blocks.push({ kind: "table", head, rows });
    } else if (line.startsWith("> ")) {
      blocks.push({ kind: "quote", text: take((l) => l.startsWith("> ")).map((l) => l.slice(2)).join(" ") });
    } else if (item) {
      const ordered = item[1] !== "-";
      const items: Block[][] = [];
      while (at < lines.length && ITEM.test(lines[at])) {
        const first = lines[at].replace(ITEM, "");
        at += 1;
        const rest = take((l) => /^ {2,}\S/.test(l) || (!l.trim() && /^ {2,}\S/.test(lines[at + 1] ?? "")));
        const indent = Math.min(...rest.filter((l) => l.trim()).map((l) => l.search(/\S/)));
        items.push(readMarkdown([first, ...rest.map((l) => l.slice(indent))].join("\n")));
      }
      blocks.push({ kind: "list", ordered, items });
    } else {
      const text = [lines[at]];
      at += 1;
      text.push(...take((l) => Boolean(l.trim()) && !STARTS.some((start) => start.test(l))));
      blocks.push({ kind: "text", text: text.join(" ") });
    }
  }
  return blocks;
}

export type Piece = { kind: "text" | "code" | "strong"; text: string } | { kind: "link"; text: string; href: string };

export function readInline(text: string): Piece[] {
  return text.split(/(`[^`]+`|\*\*[^*]+\*\*|\[[^\]]+\]\([^)]+\))/).filter(Boolean).map((part): Piece => {
    if (part.startsWith("`")) return { kind: "code", text: part.slice(1, -1) };
    if (part.startsWith("**")) return { kind: "strong", text: part.slice(2, -2) };
    const link = /^\[([^\]]+)\]\(([^)]+)\)$/.exec(part);
    return link ? { kind: "link", text: link[1], href: link[2] } : { kind: "text", text: part };
  });
}
