/**
 * Markdown for the words of a text: `**bold**`, `*italic*`, `[words](https://...)`, `# ` to `### `, `- ` and `1. `.
 * Every line of it is a line of the text. Filling a template reads the same marks, see `engine/markdown.blood`.
 */

import { mergeRuns, runLabel, type Paragraph, type TextRun } from "./richtext.ts";

/** A paragraph that can be a heading, from 1 to 3. */
export type Block = Paragraph & { heading?: number };

const TOKENS = /\\([!-/:-@[-`{-~])|(\{\{.*?\}\})|\[((?:\\.|\{\{.*?\}\}|[^\\\]])+)\]\(((?:\{\{.*?\}\}|\([^\s()]*\)|[^\s()])+)\)|(\*+)|[^\\{[*]+|[^]/g;
const isGap = (letter: string | undefined) => letter === undefined || letter === " " || letter === "\t";
/** A link looks like one on paper too. */
export const linkTo = (link: string | undefined): Partial<TextRun> => ({ link, underline: link ? true : undefined });

type Part = { text: string; runs?: TextRun[]; mark?: "bold" | "italic"; used?: boolean };

function readWords(line: string): TextRun[] {
  const parts: Part[] = [];
  /** The marks that still wait for their partner. One that never gets it is a letter. */
  let open: Part[] = [];
  const put = (mark: "bold" | "italic") => parts[parts.push({ text: mark === "bold" ? "**" : "*", mark }) - 1];
  const waiting = (mark: string) => open.findLastIndex((part) => part.mark === mark);
  for (const { 0: all, 1: escaped, 3: words, 4: address, 5: stars, index } of line.matchAll(TOKENS)) {
    if (words) parts.push({ text: all, runs: readWords(words).map((run) => ({ ...run, ...linkTo(address) })) });
    else if (!stars) parts.push({ text: escaped ?? all });
    else {
      let left = stars.length;
      // A mark closes behind a word and opens in front of one.
      while (left && !isGap(line[index - 1])) {
        const at = left === 1 ? waiting("italic") : left === 2 ? waiting("bold") : open.length - 1;
        if (at < 0) break;
        put(open[at].mark!).used = open[at].used = true;
        left -= open[at].text.length;
        open = open.slice(0, at);
      }
      if (left <= 3 && !isGap(line[index + stars.length])) {
        if (left > 1 && waiting("bold") < 0) { open.push(put("bold")); left -= 2; }
        if (left && waiting("italic") < 0) { open.push(put("italic")); left -= 1; }
      }
      if (left) parts.push({ text: "*".repeat(left) });
    }
  }
  const look: Partial<TextRun> = {};
  const runs: TextRun[] = [];
  for (const { text, runs: own = [{ text }], mark, used } of parts) {
    if (!mark || !used) runs.push(...own.map((run) => ({ ...run, ...look })));
    else if (look[mark]) delete look[mark];
    else look[mark] = true;
  }
  return runs;
}

export function fromMarkdown(text: string): Block[] {
  let counting = false;
  return mergeRuns(text.replace(/\r\n?/g, "\n").split("\n").map((line): Block => {
    const [, signs, title] = /^(#{1,6})[ \t]+(.*)$/.exec(line) ?? [];
    const [, item] = /^[ \t]*[-*+•][ \t]+(.*)$/.exec(line) ?? [];
    const [, digits, step] = /^[ \t]*(\d{1,9})[.)][ \t]+(.*)$/.exec(line) ?? [];
    // "3. May" is a date and no list. A list starts at 1.
    counting = step !== undefined && (counting || Number(digits) === 1);
    if (signs) return { heading: Math.min(3, signs.length), runs: readWords(title) };
    if (item !== undefined) return { list: "bullet", runs: readWords(item) };
    if (counting) return { list: "number", runs: readWords(step) };
    return { runs: readWords(line) };
  }));
}

/** Puts a mark around the runs that have a look. The spaces at the ends stay outside, because a mark must touch a word. */
function mark(runs: TextRun[], has: (run: TextRun) => unknown, around: (words: string, value: unknown) => string, inside: (runs: TextRun[]) => string): string {
  let out = "";
  for (let from = 0, to = 0; from < runs.length; from = to) {
    const value = has(runs[from]);
    while (to < runs.length && has(runs[to]) === value) to += 1;
    const words = inside(runs.slice(from, to));
    const [, before, middle, after] = /^([ \t]*)(.*?)([ \t]*)$/s.exec(words)!;
    out += value && middle ? before + around(middle, value) + after : words;
  }
  return out;
}
/** Letters that would be read as a mark get a backslash. A formula stays as it is, because it is not read. */
const escape = (text: string, { bold, italic, link }: TextRun) =>
  text.replace(/\{\{.*?\}\}|\\(?=[!-/:-@[-`{-~]|[ \t]*$)|\[(?=[^\]]*\]\()|\]|\*/g, (sign, at: number) =>
    sign.length > 1 || (sign === "]" && !link) || (!bold && !italic && / \* /.test(text.slice(at - 1, at + 2))) ? sign : `\\${sign}`);
/** A space or a single bracket would end the address too early. */
const writeAddress = (link: string) => link.replace(/\{\{.*?\}\}|\([^\s()]*\)|[\s()]/g, (part) =>
  part.length > 1 ? part : part === "(" ? "%28" : part === ")" ? "%29" : encodeURIComponent(part));
const writeWords = (runs: TextRun[]) =>
  mark(runs, (run) => run.link, (words, link) => `[${words}](${writeAddress(String(link))})`, (same) =>
    mark(same, (run) => !!run.bold, (words) => `**${words}**`, (same) =>
      mark(same, (run) => !!run.italic, (words) => `*${words}*`, (same) => escape(same.map(runLabel).join(""), same[0]))));

export function toMarkdown(blocks: Block[]): string {
  let count = 0;
  return blocks.map(({ heading, list, runs }) => {
    const words = writeWords(runs);
    const counted = count;
    count = list === "number" ? count + 1 : 0;
    if (heading) return `${"#".repeat(heading)} ${words}`;
    if (list === "bullet") return `- ${words}`;
    if (count) return `${count}. ${words}`;
    // Words that only look like a heading or a list.
    return words.replace(/^([ \t]*)([-+*]|#{1,6})(?=[ \t])/, "$1\\$2").replace(/^([ \t]*\d{1,9})(?=[.)][ \t])/, (sign) => (counted || Number(sign) === 1 ? `${sign}\\` : sign));
  }).join("\n");
}
