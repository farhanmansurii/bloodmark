/** Texts: the words to begin with, in the look of the document. */

import type { Element, Json } from "@bloodmark/editor";
import type { Block, Box, Look } from "../blocks.ts";
import { mix, wordsOn } from "./look.ts";

const fix = (value: number) => Math.round(value * 10) / 10;
/** Sizes that look chosen: whole points, and halves for small letters. */
export const step = (size: number) => (size < 12 ? Math.round(size * 2) / 2 : Math.round(size));

export const text = (words: string, look: Look, more: Partial<Element> = {}): Element => ({ type: "text", x: 0, y: 0, text: words, font: look.font, font_size: step(look.size), color: look.ink, line_height: 1.4, ...more });

/** The picture of a text is as wide as its words. */
const words = (id: string, name: string, w: number, more: (box: Box) => Partial<Element>, search = "", sample = "Aa", said = name): Block => ({
  id, name, group: "text", words: search, size: { w }, data: { text: said }, picture: { w: 0, data: { text: sample } },
  make: ({ text: words }: { text: string }, box) => text(words, box.look, { ...(box.w ? { max_width: box.w } : {}), ...more(box) }),
});
const list = (id: string, name: string, kind: string, said: string, search: string): Block => {
  const block = words(id, name, 220, () => ({ line_height: 1.5 }), search, "One\nTwo\nThree", said);
  return {
    ...block,
    make: (data, box) => ({
      ...(block.make(data, box) as Element),
      paragraphs: String(data.text).split("\n").map((line, i, all) => ({ list: kind, ...(kind === "check" && !i && all.length > 1 ? { checked: true } : {}), runs: [{ text: line }] })) as unknown as Json,
    }),
  };
};

export const TEXTS: Block[] = [
  words("title", "Title", 480, ({ look }) => ({ font: look.bold, font_size: step(look.size * 2.4), line_height: 1.15 }), "heading headline h1 large big words"),
  words("heading", "Heading", 480, ({ look }) => ({ font: look.bold, font_size: step(look.size * 1.4), line_height: 1.25 }), "subtitle headline h2 h3 title words"),
  words("text", "Text", 260, () => ({}), "paragraph body words write"),
  words("small", "Small text", 260, ({ look }) => ({ font_size: step(look.size * 0.8), color: mix(look.ink, "#ffffff", 0.32) }), "caption foot note fine print words"),
  list("list", "List", "bullet", "First point\nSecond point\nThird point", "bullets points items dots"),
  list("numbers", "Numbers", "number", "First step\nSecond step\nThird step", "numbered list order steps"),
  list("check-list", "Check list", "check", "Done\nNext\nLater", "todo tick boxes tasks"),
  words("label", "Label", 0, ({ look }) => ({ font: look.bold, font_size: step(look.size * 0.9), color: wordsOn(look.accent), fill: look.accent, radius: fix(look.size * 0.36), padding: [fix(look.size * 0.36), fix(look.size * 0.8), fix(look.size * 0.36), fix(look.size * 0.8)], line_height: 1.2 }), "badge button pill tag box"),
  words("note", "Note", 240, ({ look }) => ({ fill: look.soft, radius: fix(look.size * 0.5), padding: fix(look.size * 1.1) }), "box hint tip callout info"),
];
