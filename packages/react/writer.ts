/** Rich text in one field: typing, the look of the words, lists, links, undo and the clipboard. */

import { applyStyle, isMention, linkTo, MENTION_CLIPBOARD, parseMentionClipboard, plainText, runLabel, type Block, type TextRun } from "@bloodmark/editor";
import { fromHtml, toHtml } from "./clip.ts";
import { placeOf, selectedIn, selectIn, wordsIn } from "./field.ts";
import { build, lettersOf, retype, wordAt } from "./words.ts";

export type Mark = "bold" | "italic" | "underline" | "strike";
/**
 * How the selected words look, or the place where people type.
 * An empty colour or font and the size 0 are those of the whole text. `null` means that the words differ.
 */
export type Look = Record<Mark, boolean> & { link: string; color: string | null; font: string | null; size: number | null; highlight: string | null; align: string; list: string; heading: number; /** Words are selected. */ chosen: boolean };
export const PLAIN: Look = { bold: false, italic: false, underline: false, strike: false, link: "", color: "", highlight: "", align: "", font: "", size: 0, list: "", heading: 0, chosen: false };

type Step = { blocks: Block[]; from: number; to: number };
type Options = {
  /** The marks that this text can keep. */
  marks: Mark[];
  headings?: boolean;
  /** False where a line cannot be a point of a list, such as in a cell. "1. " stays as people type it there. */
  lists?: false;
  draw: (blocks: Block[]) => void;
  onChange: (blocks: Block[]) => void;
  /** The words with a letter that is not finished yet, such as a Japanese one. The field belongs to the browser meanwhile. */
  onCompose?: (blocks: Block[]) => void;
  onLook: (look: Look) => void;
  /** Shows what is selected. Without it the browser does that. */
  onSelect?: (from: number, to: number) => void;
  /** People pressed the keys for a link. */
  onLink?: () => void;
  /** People want to undo, and nothing is left to undo here. */
  onUndone?: () => void;
  /** Reads pasted words that have no look of their own. Without it they look like the words around them. */
  read?: (text: string) => Block[];
  /** Takes out of pasted words what this text cannot keep. */
  keep?: (blocks: Block[]) => Block[];
};

/** Letters that follow each other faster than this go back as one step. */
const TOGETHER = 600;
const KEYS: Record<string, Mark> = { b: "bold", i: "italic", u: "underline" };

export class Writer {
  #now: Step;
  #past: Step[] = [];
  #future: Step[] = [];
  /** When people typed the last letter. */
  #last = -Infinity;
  /** The look of the next letter, chosen while no words are selected. */
  #next: Partial<TextRun> | null = null;
  #composing = false;
  /** People pull at a value, such as a colour. */
  #pulls = false;
  #marks = false;
  #told = "";
  #off = new AbortController();

  constructor(readonly field: HTMLElement, blocks: Block[], readonly own: Options) {
    this.#now = { blocks, from: 0, to: 0 };
    own.draw(blocks);
    const on = { signal: this.#off.signal };
    field.addEventListener("beforeinput", (event) => this.#before(event), on);
    field.addEventListener("input", () => this.#read(), on);
    field.addEventListener("keydown", (event) => this.#key(event), on);
    field.addEventListener("compositionstart", () => { this.#composing = true; own.onSelect?.(0, 0); }, on);
    field.addEventListener("compositionend", () => {
      this.#composing = false;
      // Nothing came of it.
      if (wordsIn(field) === plainText(this.blocks)) this.#show(this.#now);
      this.#read();
    }, on);
    field.addEventListener("copy", (event) => this.#copy(event), on);
    field.addEventListener("cut", (event) => { if (this.#copy(event)) this.put([{ runs: [{ text: "" }] }]); }, on);
    field.addEventListener("paste", (event) => this.#paste(event), on);
    field.addEventListener("focus", () => this.mark(false), on);
    this.resume();
  }
  #wakes: AbortController | null = null;
  /** Listens to the page again. */
  resume() {
    this.pause();
    this.#wakes = new AbortController();
    document.addEventListener("selectionchange", () => this.#moved(), { signal: this.#wakes.signal });
  }
  /** Nothing outside the field holds it any more. The text and its undo stay, for a field that comes back. */
  pause() {
    this.#wakes?.abort();
    this.#wakes = null;
  }
  stop() {
    this.pause();
    if (this.#marks) CSS.highlights?.delete("bm-linked");
    this.#off.abort();
  }

  get blocks(): Block[] { return this.#now.blocks; }
  /** Someone else changed the text. */
  set(blocks: Block[]) {
    this.#past = [];
    this.#future = [];
    this.#now = { blocks, from: 0, to: 0 };
    this.own.draw(blocks);
  }

  #inside() { return this.field.contains(getSelection()!.anchorNode); }
  #moved() {
    if (this.#composing || !this.#inside()) return;
    const [from, to] = selectedIn(this.field);
    if (from !== this.#now.from || to !== this.#now.to) this.#next = null;
    [this.#now.from, this.#now.to] = [from, to];
    this.own.onSelect?.(from, to);
    this.#tell();
  }
  #tell() {
    const { look } = this;
    const told = JSON.stringify(look);
    if (told === this.#told) return;
    this.#told = told;
    this.own.onLook(look);
  }

  get look(): Look {
    const { from, to } = this.#now;
    const lines = this.#lines();
    const [first] = lines;
    const [low, high] = [from - first.start, to - first.start];
    /** The run of the letter before the caret, or of the first one. */
    const atCaret = () => { let end = 0; return first.block.runs.find((run) => (end += runLabel(run).length) >= Math.max(1, low)); };
    const near = from < to ? lettersOf(lines.map(({ block }) => block)).slice(1).slice(low, high).flatMap((letter) => letter.run ?? []) : [atCaret() ?? []].flat();
    // A line without words knows how its next letter looks.
    const part = near.length ? near.filter((run) => !isMention(run)) : first.block.runs;
    const all = <K extends keyof TextRun>(key: K) => (this.#next && key in this.#next ? this.#next[key] : part.every((run) => run[key] === part[0][key]) ? part[0]?.[key] : null);
    const same = lines.every(({ block }) => block.list === first.block.list && block.heading === first.block.heading);
    return {
      bold: !!all("bold"), italic: !!all("italic"), underline: !!all("underline"), strike: !!all("strike"), link: all("link") ?? "",
      color: all("color") === null ? null : all("color") ?? "", font: all("font") === null ? null : all("font") ?? "", size: all("size") === null ? null : all("size") ?? 0, highlight: all("highlight") === null ? null : all("highlight") ?? "",
      align: lines.every(({ block }) => block.align === first.block.align) ? first.block.align ?? "" : "mixed",
      list: same ? first.block.list ?? "" : "", heading: same ? first.block.heading ?? 0 : 0, chosen: from < to,
    };
  }

  /** The lines that the selection touches, with the place where each one starts. */
  #lines() {
    const { blocks, from, to } = this.#now;
    let end = -1;
    return blocks.map((block, index) => {
      const start = end + 1;
      const words = block.runs.map(runLabel).join("");
      end = start + words.length;
      return { block, index, start, end, words };
    }).filter((line) => line.end >= from && (line.start <= from || line.start < to));
  }

  #show(step: Step) {
    this.#now = step;
    this.own.draw(step.blocks);
    // Selecting would take the focus from the field that people are in.
    if (this.#marks) this.#paint();
    else {
      selectIn(this.field, step.from, step.to);
      this.own.onSelect?.(step.from, step.to);
    }
    this.#tell();
  }
  /** Every change goes through here, so the field, its owner and undo hold the same words. `joins` makes it a part of the last step. */
  #change(blocks: Block[], from: number, to = from, joins = false) {
    if (!joins) this.#past.push(this.#now);
    this.#last = -Infinity;
    this.#pulls = false;
    this.#future = [];
    this.#next = null;
    this.#show({ blocks, from, to });
    this.own.onChange(blocks);
  }
  #step(from: Step[], to: Step[]): boolean {
    const next = from.pop();
    if (!next) return false;
    to.push(this.#now);
    this.#last = -Infinity;
    this.#pulls = false;
    this.#show(next);
    this.own.onChange(next.blocks);
    return true;
  }
  undo = () => { if (!this.#step(this.#past, this.#future)) this.own.onUndone?.(); };
  redo = () => { this.#step(this.#future, this.#past); };
  get canUndo() { return this.#past.length > 0; }
  get canRedo() { return this.#future.length > 0; }
  /** Gives back the value that people pull at right now. */
  cancel() {
    if (this.#pulls && this.#step(this.#past, this.#future)) this.#future = [];
  }

  /** Puts lines in the place of the selected words, or of other ones. An empty line takes the look of what comes in. */
  put(blocks: Block[], from = this.#now.from, to = this.#now.to) {
    const letters = lettersOf(this.blocks);
    const [first, ...rest] = lettersOf(this.#clean(blocks));
    const head = letters.slice(0, from + 1);
    const tail = letters.slice(to + 1);
    const { list, heading } = first.look as Block;
    if (!head.at(-1)!.run && !tail[0]?.run && (list || heading)) head.splice(-1, 1, first);
    this.#change(build([...head, ...rest, ...tail]), from + rest.length);
  }
  #clean(blocks: Block[]): Block[] {
    const { marks, headings } = this.own;
    return blocks.map(({ heading, runs, ...block }) => ({
      ...block,
      ...(headings && heading ? { heading } : {}),
      runs: runs.map((run) => ({
        ...run,
        bold: (marks.includes("bold") && (run.bold || (!headings && !!heading))) || undefined,
        italic: (marks.includes("italic") && run.italic) || undefined,
        underline: ((marks.includes("underline") || run.link) && run.underline) || undefined,
      })),
    }));
  }

  toggle(mark: Mark) { this.style({ [mark]: this.look[mark] ? undefined : true }); }
  /** Changes the look of the selected words, or of the next letter. Until people are `done` with a value, all that they try is one step. */
  style(change: Partial<TextRun>, done = true) {
    const { from, to } = this.#now;
    if (from < to) {
      this.#change(applyStyle(this.blocks, from, to, change), from, to, this.#pulls);
      this.#pulls = !done;
      return;
    }
    this.#next = { ...this.#next, ...change };
    this.#tell();
  }
  toggleList(list: "bullet" | "number") { if (this.own.lists !== false) this.#shape({ list: this.look.list === list ? undefined : list, heading: undefined }); }
  align(align: string) { this.#shape({ align }); }
  /** One look for the whole lines that the selection touches, such as the one of a title. */
  styleLines(change: Partial<TextRun>) {
    const lines = this.#lines();
    const { from, to } = this.#now;
    this.#change(applyStyle(this.blocks, lines[0].start, lines.at(-1)!.end, change), from, to);
    this.#next = change;
  }
  /** One look for the selected words, or for the whole text when none are selected: people pick a font for a box, not for its next letter. */
  styleAll(change: Partial<TextRun>) {
    const { from, to } = this.#now;
    if (from < to) return this.style(change);
    const { length } = plainText(this.blocks);
    if (length) this.#change(applyStyle(this.blocks, 0, length, change), from, to);
    this.#next = { ...this.#next, ...change };
    this.#tell();
  }
  /** The selected words. */
  get chosen(): string { return plainText(this.blocks).slice(this.#now.from, this.#now.to); }
  /** Puts words behind the selected ones, or in their place. They look like what is there. */
  insert(words: string, replaces = false) {
    if (!replaces) this.#now = { ...this.#now, from: this.#now.to };
    if (/[\p{L}\p{N}.,;:%]$/u.test(plainText(this.blocks).slice(0, this.#now.from)) && !replaces) words = ` ${words}`;
    this.#change(this.#with(words), this.#now.from + words.length);
  }
  /** 0 makes an ordinary line. */
  setHeading(heading: number) { this.#shape({ heading: heading || undefined, list: undefined }); }
  toggleHeading(heading: number) { this.#shape({ heading: this.look.heading ? undefined : heading, list: undefined }); }
  #shape(change: Partial<Block>) {
    const { from, to } = this.#now;
    const next = this.#next;
    const lines = new Set(this.#lines().map(({ index }) => index));
    this.#change(this.blocks.map((block, index) => (lines.has(index) ? { ...block, ...change } : block)), from, to);
    // The look of the next letter has nothing to do with the line.
    this.#next = next;
    this.#tell();
  }

  /** The words that a link is for: the selected ones, the link at the caret, or the word there. */
  #forLink(): [number, number] {
    const { from, to } = this.#now;
    if (from < to) return [from, to];
    const letters = lettersOf(this.blocks).slice(1);
    const linkAt = (at: number) => letters[at]?.run?.link;
    const link = linkAt(from - 1) ?? linkAt(from);
    if (!link) return wordAt(plainText(this.blocks), from);
    let [start, end] = [from, from];
    while (linkAt(start - 1) === link) start -= 1;
    while (linkAt(end) === link) end += 1;
    return [start, end];
  }
  /** Shows the words that a change is for, while another field has the focus. */
  mark(on: boolean) {
    const { from, to } = this.#now;
    const was = this.#marks;
    this.#marks = on;
    if (on) {
      // The browser would lose its own selection with the next change.
      if (this.#inside()) getSelection()!.removeAllRanges();
      this.#paint();
    } else if (was) {
      CSS.highlights?.delete("bm-linked");
      selectIn(this.field, from, to);
      this.own.onSelect?.(from, to);
    }
  }
  #paint() {
    const [from, to] = this.#forLink();
    if (this.own.onSelect) return this.own.onSelect(from, to);
    const range = document.createRange();
    range.setStart(...placeOf(this.field, from));
    range.setEnd(...placeOf(this.field, to));
    CSS.highlights?.set("bm-linked", new Highlight(range));
  }
  /** Goes back to the text, with the same words selected. */
  focus() {
    const { from, to } = this.#now;
    this.field.focus({ preventScroll: true });
    selectIn(this.field, from, to);
  }
  select(from: number, to: number) {
    [this.#now.from, this.#now.to] = [from, to];
    this.focus();
    this.#tell();
  }
  /** Links the words to an address. Without words, the address is what people read. An empty address takes the link away. */
  link(address: string) {
    const [from, to] = this.#forLink();
    if (from === to && address) return this.put([{ runs: [{ text: address.replace(/^(?:https?:\/\/|mailto:)/, ""), ...linkTo(address) }] }]);
    this.#change(applyStyle(this.blocks, from, to, linkTo(address || undefined)), from, to);
  }

  /** The text with other words in the place of the selected ones. They look like what was there. */
  #with(text: string): Block[] {
    const { from, to } = this.#now;
    const words = plainText(this.blocks);
    return retype(this.blocks, words.slice(0, from) + text + words.slice(to), from + text.length) as Block[];
  }
  #enter() {
    const { from, to } = this.#now;
    const [line] = this.#lines();
    // Enter on an empty line of a list ends the list.
    if (line.block.list && !line.words) return this.#shape({ list: undefined });
    const next = this.#with("\n");
    // The line after a heading is no heading.
    if (line.block.heading && to >= line.end) next[line.index + 1] = { ...next[line.index + 1], heading: undefined };
    this.#change(next, from + 1);
  }
  #before(event: InputEvent) {
    const { inputType } = event;
    const stop = (run?: () => void) => { event.preventDefault(); run?.(); };
    if (this.#inside()) [this.#now.from, this.#now.to] = selectedIn(this.field);
    const { from, to } = this.#now;
    if (inputType === "insertParagraph" || inputType === "insertLineBreak") return stop(() => this.#enter());
    if (inputType === "historyUndo") return stop(this.undo);
    if (inputType === "historyRedo") return stop(this.redo);
    if (inputType.startsWith("format") || inputType === "insertFromDrop") return stop();
    // Backspace at the start of a list line takes the line out of the list.
    const [line] = this.#lines();
    if (inputType === "deleteContentBackward" && from === to && line.start === from && (line.block.list || line.block.heading)) return stop(() => this.#shape({ list: undefined, heading: undefined }));
    // Each browser joins lines in its own way, so that is done here.
    const words = plainText(this.blocks);
    if (words.slice(from, to).includes("\n")) {
      if (inputType.startsWith("delete")) stop(() => this.#replace(from, to, ""));
      else if (inputType === "insertText" && event.data) stop(() => this.#replace(from, to, event.data!));
    } else if (from === to && inputType === "deleteContentBackward" && words[from - 1] === "\n") stop(() => this.#replace(from - 1, from, ""));
    else if (from === to && inputType === "deleteContentForward" && words[to] === "\n") stop(() => this.#replace(to, to + 1, ""));
  }
  #replace(from: number, to: number, text: string) {
    const words = plainText(this.blocks);
    const typed = words.slice(0, from) + text + words.slice(to);
    const blocks = retype(this.blocks, typed, from + text.length) as Block[];
    // A mention that lost a letter goes as a whole.
    this.#change(blocks, Math.max(0, plainText(blocks).length - typed.length + from + text.length));
  }
  /** Takes over what the browser did to the field. */
  #read() {
    const typed = wordsIn(this.field);
    this.field.toggleAttribute("data-empty", !typed);
    const [, caret] = selectedIn(this.field);
    const { from } = this.#now;
    let blocks = retype(this.blocks, typed, caret) as Block[];
    if (this.#composing) return this.own.onCompose?.(blocks);
    if (typed === plainText(this.blocks)) return;
    const at = Math.max(0, plainText(blocks).length - typed.length + caret);
    if (this.#next && at > from) blocks = applyStyle(blocks, from, at, this.#next);
    const time = performance.now();
    this.#change(blocks, at, at, time - this.#last < TOGETHER);
    this.#last = time;
    if (typed[at - 1] === " " && at > from) this.#sign(at);
  }
  /** "- ", "1. " and "# " at the start of a line begin a list or a heading. Undo gives the letters back. */
  #sign(at: number) {
    const [{ block, index, start, words }] = this.#lines();
    const sign = /^(?:[-*•]|(1[.)])|(#{1,3})) $/.exec(words.slice(0, at - start));
    if (!sign || block.list || block.heading || (sign[2] ? !this.own.headings : this.own.lists === false)) return;
    const all = plainText(this.blocks);
    const blocks = retype(this.blocks, all.slice(0, start) + all.slice(at), start) as Block[];
    blocks[index] = { ...blocks[index], ...(sign[2] ? { heading: sign[2].length } : { list: sign[1] ? "number" : "bullet" }) };
    this.#change(blocks, start);
  }

  #key(event: KeyboardEvent) {
    if (event.isComposing || event.defaultPrevented || event.altKey || !(event.metaKey || event.ctrlKey)) return;
    const key = event.key.toLowerCase();
    const mark = KEYS[key];
    const run = key === "z" ? (event.shiftKey ? this.redo : this.undo)
      : key === "y" ? this.redo
      : key === "k" && this.own.onLink ? this.own.onLink
      : mark ? () => { if (this.own.marks.includes(mark)) this.toggle(mark); }
      : event.shiftKey && event.code === "Digit7" ? () => this.toggleList("number")
      : event.shiftKey && event.code === "Digit8" ? () => this.toggleList("bullet")
      : null;
    if (!run) return;
    event.preventDefault();
    // The browser tells about a new selection a moment later than fast keys come.
    this.#moved();
    run();
  }

  #copy(event: ClipboardEvent): boolean {
    const { from, to } = this.#now;
    if (from === to) return false;
    event.preventDefault();
    const [first, ...letters] = lettersOf(this.blocks);
    const { look } = [first, ...letters.slice(0, from)].findLast((letter) => !letter.run)!;
    const part = build([{ char: "\n", look }, ...letters.slice(from, to)]) as Block[];
    event.clipboardData!.setData("text/plain", plainText(part));
    event.clipboardData!.setData("text/html", toHtml(part));
    event.clipboardData!.setData(MENTION_CLIPBOARD, JSON.stringify({ paragraphs: part }));
    return true;
  }
  #paste(event: ClipboardEvent) {
    event.preventDefault();
    const data = event.clipboardData!;
    const text = data.getData("text/plain").replace(/\r\n?/g, "\n");
    const blocks = parseMentionClipboard(data.getData(MENTION_CLIPBOARD)) ?? fromHtml(data.getData("text/html")) ?? this.own.read?.(text);
    if (blocks && plainText(blocks)) this.put(this.own.keep?.(blocks) ?? blocks);
    else if (!blocks && text) this.#change(this.#with(text), this.#now.from + text.length);
  }
}
