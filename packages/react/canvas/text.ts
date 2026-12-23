/** The look of whole texts, while nobody types in them. */

import { applyStyle, isMention, type Command, type Element, type Json } from "@bloodmark/editor";
import { paragraphsOf, patchOf } from "../words.ts";

const runsOf = (el: Element) => paragraphsOf(el).flatMap((one) => one.runs).filter((run) => run.text && !isMention(run));

/** The colour of all words, `null` when they differ. */
export function colourOf(el: Element): Json {
  const own = el.color ?? "#000000";
  const [first = own, ...others] = new Set(runsOf(el).map((run) => run.color ?? own));
  return others.length ? null : first;
}
/** One colour for all words, also for the ones that had their own. */
export const colourTo = (el: Element, color: Json): Command => ({
  op: "patch", id: el.id!, patch: { ...(runsOf(el).some((run) => run.color) ? patchOf(el, applyStyle(paragraphsOf(el), 0, Infinity, { color: undefined })) : {}), color },
});
