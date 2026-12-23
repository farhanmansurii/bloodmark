/**
 * A block is something ready-made that people put on a page: a heading, an arrow, a QR code, a month.
 * It is made of ordinary elements, so a page with it prints everywhere, also without the code of the block.
 */

import type { Element, Json } from "@bloodmark/editor";
import type { Session } from "./session.ts";
import type { IconName } from "./ui";

export type BlockGroup = "text" | "shapes" | "lines" | "images" | "data" | "blocks" | "icons";

/** One thing that people can change about a block, in the right panel. */
export type Field = { key: string; label: string } & (
  | { type: "text" | "long" | "address" | "date" | "switch"; placeholder?: string }
  /** `none` is what "no colour" is called. Without it, a colour is needed. */
  | { type: "color"; none?: string }
  | { type: "number"; min?: number; max?: number; step?: number; unit?: string }
  | { type: "choice"; options: { value: string; label: string; icon?: IconName }[] }
  | { type: "list"; of: Field[]; add: string }
);

/**
 * The look of the document around a block, so that a new block fits in: `ink` for words and lines, `accent` for what stands out, `soft` for a ground.
 * A block with a form keeps its look, and people can change the parts of it that `make` uses. No field is needed for that.
 */
export type Look = { ink: string; accent: string; soft: string; font: string; bold: string; size: number };

export type Data = Record<string, Json>;

/** What a block has when it draws itself. */
export type Box = {
  w: number;
  /** 0 when the block makes its own height. */
  h: number;
  look: Look;
  /** The printed size of an element, for what stands below or beside it. */
  measure: (el: Element) => { w: number; h: number };
  session: Session;
};

export type Block<D extends Data = any> = {
  /** Also its name for agents: `bloodmark.add("qr", { text: "https://example.org" })`. */
  id: string;
  name: string;
  group: BlockGroup;
  /** More words that people may search for. */
  words?: string;
  /** Its size in points when someone clicks it. Without `h` its height comes from what is in it, as in a text. */
  size: { w: number; h?: number };
  /** A new size keeps the sides in proportion. */
  keepRatio?: boolean;
  /** What it starts with. */
  data?: D;
  /**
   * Draws it into the box from 0, 0 to `w`, `h`. An empty list puts nothing on the page.
   * A text with `meta: { field: "name" }` shows the value `name` of the data, and people can type in it on the page. In a list: `"steps.0.name"`.
   */
  make: (data: D, box: Box) => Element | Element[] | Promise<Element | Element[]>;
  /** With a form it stays a block: a new value or a new size draws it again. Without one it becomes plain elements. */
  form?: Field[];
  /** For its small picture in the panel, when its own size or data would be too small to read there. */
  picture?: { w: number; h?: number; data?: Partial<D> };
};
