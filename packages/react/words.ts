/** The words that people type, as paragraphs of runs. A line break counts as one letter, everywhere. */

import { elementParagraphs, isMention, isWords, linkTo, plainText, runLabel, type Element, type Json, type Paragraph, type TextRun } from "@bloodmark/editor";
import { number } from "./geometry.ts";

const BOLD = "Helvetica-Bold";
/** The bold Helvetica is a font of its own in a document. For people it is Helvetica. */
export const familyOf = (font: unknown) => (!font || font === BOLD ? "Helvetica" : String(font));
export const sizeOf = (el: Element) => number(el.font_size, number(el.size, 12));
/** How wide the lines can be. It is 0 for a text that breaks only where people press Enter. */
export const widthOf = (el: Element) => number(el.max_width, number(el.width));
/** A line height up to 4 counts in lines, a larger one in points. */
export const lineIn = (line: number, size: number) => (line > 4 ? line : line * size);

/** Counts what the engine prints for sure. The spaces at the end of a line are gone on paper. */
const isGap = (char: string) => char === " " || char === "\n" || char === "\t" || char === "\r";
export const lettersIn = (text: string) => [...text].filter((char) => !isGap(char)).length;

/** One letter and the run it belongs to. A line break has the look of the paragraph that it begins, and the look of the first letter there. */
export type Letter = { char: string; run?: TextRun; look?: Omit<Paragraph, "runs">; next?: TextRun };

export const lettersOf = (paragraphs: Paragraph[]): Letter[] => paragraphs.flatMap(({ runs, ...look }): Letter[] => [
  { char: "\n", look, next: runs.find(isWords) },
  ...runs.flatMap((run) => runLabel(run).split("").map((char) => ({ char, run }))),
]);

export function build(letters: Letter[]): Paragraph[] {
  const paragraphs: Paragraph[] = [];
  const first: (TextRun | undefined)[] = [];
  let source: TextRun | undefined;
  for (const { char, run, look, next } of letters) {
    const last = paragraphs.at(-1);
    if (!run) first[paragraphs.push({ ...look, runs: [] }) - 1] = next;
    else if (run !== source || !last!.runs.length) last!.runs.push(isWords(run) ? { ...run, text: char } : { ...run });
    else if (isWords(run)) last!.runs.at(-1)!.text += char;
    source = run;
  }
  // A line that lost its words keeps their look for the next ones.
  return paragraphs.map((paragraph, i) => (paragraph.runs.length ? paragraph : { ...paragraph, runs: [{ ...first[i], text: "" }] }));
}

/** What a text says for all its words. A run says it only when it looks different. */
const BASE = [["size", "font_size"], ["font", "font"], ["color", "color"]];
/** These stand in every run while people work on it, also when the text says them for all. */
const MARKS = ["bold", "italic", "underline", "strike", "highlight", "position", "letter_spacing"];

/** The full look of a run. It can have the longer names of an element. */
function ownLook(run: TextRun & { font_size?: number; href?: string }, el: Element): TextRun {
  const { font_size, href, ...own } = run;
  const font = familyOf(own.font ?? el.font);
  const all = {
    ...own, size: own.size ?? font_size, link: own.link ?? href, font: font === familyOf(el.font) ? undefined : font,
    ...Object.fromEntries(MARKS.map((key) => [key, own[key] ?? el[key]])),
  };
  all.bold ||= (own.font ?? el.font) === BOLD;
  return Object.fromEntries(Object.entries(all).filter(([key, value]) => key === "text" || (value && value !== "none")));
}

/**
 * In a plain text every line is a paragraph, so both kinds can be typed in the same way.
 * The words of a text in the bold Helvetica are bold here, so some of them can lose it.
 */
export function paragraphsOf(el: Element): Paragraph[] {
  let look: Letter["look"];
  // A line break in a run starts a line of its own too. Only a point of a list keeps its lines together.
  const paragraphs = build(lettersOf(elementParagraphs(el)).map((letter) => {
    look = letter.look ?? look;
    return letter.run && letter.char === "\n" && isWords(letter.run) && (look!.list ?? "none") === "none" ? { char: "\n", look, next: letter.run } : letter;
  }));
  return paragraphs.map((paragraph) => ({ ...paragraph, runs: paragraph.runs.map((run) => (isMention(run) ? run : ownLook(run, el))) }));
}

/** What all of them say. `undefined` when none of them says something, `null` when they differ. */
export function common(list: Record<string, unknown>[], key: string): unknown {
  const [first, ...others] = list.map((one) => one[key] || undefined);
  return others.every((value) => value === first) ? first : null;
}

/** The change that puts these paragraphs into a text. What all words share goes to the text itself, so a plain text stays plain and its lines follow its letters. */
export function patchOf(el: Element, paragraphs: Paragraph[]): Record<string, Json> {
  const next: Record<string, unknown> = { ...el };
  const lines = paragraphs.map((one) => ({ ...one, runs: one.runs.map((run) => ({ ...run })) }));
  const runs = lines.flatMap((one) => one.runs).filter((run) => !isMention(run));
  const share = (list: object[], key: string, name = key) => {
    const all = common(list as Record<string, unknown>[], key);
    if (all) next[name] = all;
    for (const one of list) if (one[key] === next[name]) delete one[key];
  };
  for (const [key, name] of BASE) share(runs, key, name);
  for (const key of ["align", "line_height"]) share(lines, key);
  for (const key of runs.length ? MARKS : []) {
    delete next[key];
    // shortcut: the engine reads bold, italic and underline only in runs, share them too when it knows them for a whole text.
    if (!["bold", "italic", "underline"].includes(key)) share(runs, key);
  }
  const own = runs.filter((run) => !run.font);
  if (own.length && familyOf(next.font) === "Helvetica") {
    const bold = own.every((run) => run.bold);
    if (bold) for (const run of own) delete run.bold;
    if (bold || next.font) next.font = bold ? BOLD : "Helvetica";
  }
  const special = (one: object) => Object.entries(one).some(([key, value]) => key !== "runs" && key !== "text" && value);
  const rich = el.paragraphs || lines.some((one) => special(one) || one.runs.some(special));
  if (!rich || el.text !== undefined) next.text = plainText(paragraphs);
  if (rich) next.paragraphs = lines;
  return Object.fromEntries(Object.keys({ ...el, ...next }).filter((key) => JSON.stringify(next[key]) !== JSON.stringify(el[key])).map((key) => [key, (next[key] ?? null) as Json]));
}

/**
 * Changes the words and keeps the look of every letter that stays. `caret` is where people type, behind the new letters.
 * A mention that loses a letter goes as a whole, and a line that Enter makes looks like the one before it.
 */
export function retype(before: Paragraph[], words: string, caret: number): Paragraph[] {
  const old = plainText(before);
  let tail = 0;
  while (tail < words.length - caret && tail < old.length && old[old.length - 1 - tail] === words[words.length - 1 - tail]) tail += 1;
  let same = 0;
  while (same < Math.min(old.length, words.length) - tail && old[same] === words[same]) same += 1;
  // The paragraphs before and behind the change stay the same ones, and only the others are made again.
  let [from, start, to, end] = [0, 0, before.length, old.length];
  const longOf = (index: number) => before[index].runs.reduce((sum, run) => sum + runLabel(run).length, 0) + 1;
  for (let next = longOf(0); from < before.length - 1 && start + next <= same; next = longOf(from)) { start += next; from += 1; }
  for (let last = longOf(to - 1); to - 1 > from && end - last >= old.length - tail; last = longOf(to - 1)) { end -= last; to -= 1; }
  return [...before.slice(0, from), ...retypeAll(before.slice(from, to), words.slice(start, words.length - (old.length - end)), caret - start), ...before.slice(to)];
}
function retypeAll(before: Paragraph[], words: string, caret: number): Paragraph[] {
  // The first line break stands for the start of the first paragraph.
  const [start, ...old] = lettersOf(before);
  let tail = 0;
  while (tail < words.length - caret && tail < old.length && old[old.length - 1 - tail].char === words[words.length - 1 - tail]) tail += 1;
  let same = 0;
  while (same < Math.min(old.length, words.length) - tail && old[same].char === words[same]) same += 1;
  const head = [start, ...old.slice(0, same)];
  const { look } = head.findLast((letter) => !letter.run)!;
  const [left, right] = [head.at(-1)!, old[same]];
  // New letters look like the ones they replace, or like the one before them.
  const near = old.length - tail > same ? [right, left] : [left, right];
  let run = near.find((letter) => letter?.run && isWords(letter.run))?.run ?? left.next ?? { text: "" };
  // Letters behind a link do not belong to it.
  if (run.link && right?.run?.link !== run.link) run = { ...run, ...linkTo(undefined) };
  const typed = words.slice(same, words.length - tail).split("").map((char): Letter => (char === "\n" ? { char, look, next: run } : { char, run }));
  const next = [...head, ...typed, ...old.slice(old.length - tail)];
  const count = new Map<TextRun, number>();
  for (const letter of next) if (letter.run) count.set(letter.run, (count.get(letter.run) ?? 0) + 1);
  return build(next.filter((letter) => !letter.run || isWords(letter.run) || count.get(letter.run) === runLabel(letter.run).length));
}

/** Raised and lowered letters are smaller. `LIFT` counts in the normal size of the run. */
export const SMALL = 0.65;
export const LIFT: Record<string, number> = { super: 0.35, sub: -0.15 };
/** How far the words of a list stand from the edge, and the room at both ends of a mention, in font sizes. */
const INDENT = 1.2;
export const PAD = 0.35;

/** A piece of a line that the engine printed. `x` and `low` say where its letters begin, from the top left corner of the text. */
export type Printed = { x: number; low: number; letters: number };
/** A line on paper, with the letters from `from` to `to` of its paragraph. They begin at `x` and stand on `low`. The line itself begins at `top`. */
export type Row = { from: number; to: number; x: number; /** Null while nothing is printed there. */ low: number | null; top: number; high: number };

/** Finds the lines of the paragraphs in what the engine printed. Only the engine knows where they end and how low they stand. */
export function layOut(el: Element, paragraphs: Paragraph[], printed: Printed[]): Row[][] {
  const size = sizeOf(el);
  const width = widthOf(el);
  let [piece, used, top] = [0, 0, 0];
  return paragraphs.map((paragraph) => {
    const { runs, list = "none", level = 0, quote, align = el.align } = paragraph;
    const line = lineIn(paragraph.line_height || number(el.line_height) || 1.2, size);
    /** Large letters need more room. */
    const highOf = ({ size: own = size }: TextRun) => Math.max(line, (line * own) / size);
    const indent = INDENT * size * ((list === "none" ? 0 : 1 + level) + (quote ? 1 : 0));
    const free = align === "center" ? 0.5 : align === "right" ? 1 : 0;
    // The sign of a list is printed first.
    const sign = /^(?:bullet|number)$/.test(list) && printed[piece]?.x < indent - 0.01 ? printed[piece++] : null;
    const rows: Row[] = [];
    let [at, from, open] = [0, 0, false];
    let first = printed[piece];
    /** The spaces since the last letter. They count for a line when another letter follows there. */
    let gap = line;
    const edge = (it: Printed, run: TextRun) => (free ? it.x - (isMention(run) ? PAD * (run.size ?? size) * (run.position ? SMALL : 1) : 0) : indent);
    const empty = () => rows.push({ from, to: at, x: indent + Math.max(0, width - indent) * free, low: rows.length ? null : sign?.low ?? null, top, high: highOf(runs[0] ?? {}) });
    for (const run of runs) {
      const high = highOf(run);
      const lift = (run.size ?? size) * (LIFT[run.position!] ?? 0);
      for (const char of runLabel(run)) {
        while (printed[piece]?.letters === 0) piece += 1;
        const it = printed[piece];
        if (char === "\n") {
          if (!open) empty();
          [from, open, first, gap] = [at + 1, false, it, line];
        } else if (isGap(char)) gap = Math.max(gap, high);
        else if (it) {
          const low = it.low + lift;
          if (!open) rows.push({ from, to: at, x: edge(first, runs[0]), low, top, high: gap });
          else if (Math.abs(low - rows.at(-1)!.low!) > 0.01) rows.push({ from: at, to: at, x: edge(it, run), low, top, high: line });
          else rows.at(-1)!.high = Math.max(rows.at(-1)!.high, gap);
          rows.at(-1)!.high = Math.max(rows.at(-1)!.high, high);
          [open, gap, used] = [true, line, used + 1];
          if (used >= it.letters) [piece, used] = [piece + 1, 0];
        }
        at += char.length;
      }
    }
    if (!open) empty();
    rows.forEach((row, i) => {
      row.to = rows[i + 1]?.from ?? at;
      row.top = top;
      top += row.high;
    });
    return rows;
  });
}
export const heightOf = (laid: Row[][]) => { const { top, high } = laid.at(-1)!.at(-1)!; return top + high; };

/** A part of a line that looks the same. The spaces at the end of the line stand alone, because it breaks behind them. */
export type Part = { run: TextRun; text: string; ends: boolean };
export function partsOf({ runs }: Paragraph, rows: Row[]): Part[][] {
  const words = runs.map(runLabel).join("");
  return rows.map(({ from, to }, i) => {
    const end = i === rows.length - 1 ? to : from + words.slice(from, to).trimEnd().length;
    let at = 0;
    return runs.flatMap((run) => {
      const text = runLabel(run);
      const cut = (low: number, high: number, ends: boolean): Part => ({ run, text: text.slice(Math.max(0, low - at), Math.max(0, high - at)), ends });
      const parts = [cut(from, end, false), cut(end, to, true)].filter((part) => part.text);
      at += text.length;
      return parts;
    });
  });
}

/** The word around a place. An amount such as 1,250.00 is one word. */
export function wordAt(words: string, at: number): [number, number] {
  let from = at;
  let to = at;
  while (from > 0 && /\S/.test(words[from - 1])) from -= 1;
  while (to < words.length && /\S/.test(words[to])) to += 1;
  while (to > from + 1 && /[.,;:!?)\]"”’]/.test(words[to - 1])) to -= 1;
  while (from < to - 1 && /[(["“‘]/.test(words[from])) from += 1;
  return [from, to];
}
