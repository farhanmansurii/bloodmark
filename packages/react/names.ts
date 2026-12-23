/** What people call an element. */

import { elementParagraphs, plainText, type Element } from "@bloodmark/editor";
import { kidsOf } from "./draw.ts";

/** One of a kind, and many. */
const KINDS: Record<string, [string, string]> = {
  text: ["Text", "texts"], image: ["Image", "images"], rect: ["Rectangle", "rectangles"], ellipse: ["Ellipse", "ellipses"], circle: ["Ellipse", "ellipses"], line: ["Line", "lines"],
  star: ["Star", "stars"], path: ["Curve", "curves"], polygon: ["Shape", "shapes"], table: ["Table", "tables"], group: ["Group", "groups"], g: ["Group", "groups"],
  qr: ["QR code", "QR codes"], barcode: ["Bar code", "bar codes"],
};
/** The name that it got with its block, or from a person. */
const called = (el: Element) => (typeof el.name === "string" ? el.name.trim() : "");
export const kindOf = (el: Element) => called(el) || (KINDS[el.type]?.[0] ?? "Element");
export const manyOf = (el: Element) => KINDS[el.type]?.[1] ?? "elements";

export const wordsOf = (el: Element) => plainText(elementParagraphs(el));

/** The id, when a person chose it. `rect_4f8k2m1x`, `rect-12` and `a7` say nothing. */
function givenName({ id = "", type }: Element): string {
  const words = id.replace(/[-_\s]+/g, " ").trim();
  const isMade = /^[a-z]+_[a-z0-9]{7,8}$/.test(id) || /^[a-z]{0,2} ?\d+$/i.test(words) || [type, "el", "element", ""].includes(words.replace(/ ?\d+$/, "").toLowerCase());
  return isMade ? "" : words;
}

/** What only this element is called: its words, its id or its file. Empty when nothing sets it apart. */
export function ownName(el: Element): string {
  if (el.type === "text") return wordsOf(el).trim().replace(/\s+/g, " ").slice(0, 80);
  const file = el.type === "image" ? String(el.src ?? "").replace(/^.*\/|\.\w+$|^image(-\d+)?\.\w+$/g, "") : "";
  const words = kidsOf(el).find((kid) => kid.type === "text");
  return givenName(el) || file || (words ? ownName(words) : "");
}

/** The name in the list: its own one, the words of a text, `Table: items`, `Image: logo`. `t` translates the kind. */
export function nameOf(el: Element, t: (words: string) => string): string {
  if (called(el)) return called(el);
  const own = ownName(el);
  if (el.type === "text") return own || t("Empty text");
  const kind = t(kindOf(el));
  if (own) return `${kind}: ${own}`;
  const count = el.type === "table" ? ((el.rows ?? el.computed_rows ?? []) as unknown[]).length : 0;
  return count ? `${kind}, ${count === 1 ? t("1 row") : `${count} ${t("rows")}`}` : kind;
}
