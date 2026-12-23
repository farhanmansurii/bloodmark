/** Commands for moving, sizing and colouring. */

import type { Element } from "@bloodmark/editor";
import type { Action } from "../actions.ts";
import { kidsOf } from "../draw.ts";
import { between, MM, number, round } from "../geometry.ts";
import { lettersTo } from "../moves.ts";
import { gapOf, type Axis } from "./tidy.ts";
import { spaced, standOf, tidied, type Stand } from "./together.ts";
import type { Session } from "../session.ts";

const free = (session: Session) => session.now.selection.length > 0 && !session.isLocked();
const texts = (session: Session) => free(session) && session.elements().every((el) => el.type === "text");

/** What is hidden on the page in front, also in groups. */
const hiddenOn = (session: Session): string[] => {
  const within = (list: Element[]): string[] => list.flatMap((el) => (el.hidden ? [el.id!] : within(kidsOf(el))));
  return within(session.now.doc.pages[session.front].elements);
};
/** An element in a hidden group shows only when the group does. */
function show(session: Session, ids: string[]) {
  const all = new Set(ids);
  for (const id of ids) for (let up = session.frameOf(id)?.group; up; up = session.frameOf(up)?.group) all.add(up);
  session.run(session.elements([...all]).flatMap((el) => (el.hidden ? [{ op: "patch" as const, id: el.id!, patch: { hidden: null } }] : [])));
}
/** For keys. With something selected it is the menu of the bar. */
function openAnyMenu(session: Session) {
  const more = document.querySelector<HTMLElement>(".ed-bar button[aria-haspopup=menu]");
  if (more) return more.click();
  const { page, ...middle } = session.middle();
  const { x, y } = session.desk.inWindow(page, { ...middle, w: 0, h: 0 });
  session.store.set({ menu: { x, y, spot: { page, ...middle }, under: [] } });
}

/** From 10.5 the next sizes are 10 and 11. Each text goes on from its own size. */
const grow = (way: 1 | -1) => (session: Session) => session.run(session.elements().map((el) => {
  const size = round(number(el.font_size, number(el.size, 12)));
  return lettersTo(el, between(way > 0 ? Math.floor(size) + 1 : Math.ceil(size) - 1, 2, 400));
}));

/** How the selected elements stand together, when they can change. In the saved document: the button of a command must stay while the page shows what it would do. */
const stand = (session: Session, frames = session.savedFrames()): Stand | null => (frames.length > 1 && !session.isLocked() ? standOf(frames) : null);
/** The space of a row, a column or a grid. */
const gap = (now: Stand | null, axis: Axis) => (now?.isTidy ? gapOf(now.order[axis]) : null);
const spaceBy = (id: string, axis: Axis, label: string, way: string): Action => ({
  id, label, group: "arrange", icon: axis === "x" ? "space-across" : "space-down", words: `gap distance between spacing ${way}`, needs: "Select a row, a column or a grid", live: true, input: { type: "number", unit: "mm", min: 0 },
  when: (session) => gap(stand(session), axis) !== null, value: (session) => round((gap(stand(session, session.framesOf(session.now.selection)), axis) ?? 0) / MM, 1), run: (session, mm) => session.run(spaced(stand(session)!, axis, Number(mm) * MM)),
});

/** Only `actions.ts` imports this list. */
export const CANVAS_ACTIONS: Action[] = [
  { id: "larger", label: "Larger letters", group: "text", icon: "plus", keys: ["mod+>", "mod+."], words: "size font bigger grow up", when: texts, live: true, run: grow(1) },
  { id: "smaller", label: "Smaller letters", group: "text", icon: "minus", keys: ["mod+<", "mod+,"], words: "size font shrink down", when: texts, live: true, run: grow(-1) },
  { id: "tidy", label: "Tidy up", group: "arrange", icon: "grid", keys: "alt+shift+t", words: "row column grid arrange order straighten clean same space distribute line up", needs: "Select elements that nearly stand in a row, a column or a grid", when: (session) => stand(session)?.isTidy === false, live: true, run: (session) => session.run(tidied(stand(session)!)) },
  spaceBy("gap-across", "x", "Space across", "horizontal columns"),
  spaceBy("gap-down", "y", "Space down", "vertical rows"),
  { id: "hide", label: "Hide", group: "arrange", icon: "eye-off", keys: "mod+shift+h", words: "invisible away off leave out print layer", when: (session) => free(session) && !session.isHidden(), run: (session) => session.patch({ hidden: true }) },
  { id: "unhide", label: "Show", group: "arrange", icon: "eye", keys: "mod+shift+h", words: "unhide hidden visible back layer", when: (session) => session.isHidden(), run: (session) => show(session, session.now.selection) },
  { id: "unhide-all", label: "Show what is hidden", group: "arrange", icon: "eye", words: "unhide all visible back everything", when: (session) => hiddenOn(session).length > 0, run: (session) => show(session, hiddenOn(session)) },
  { id: "menu", label: "Open the menu", group: "view", icon: "more", keys: "shift+f10", keysIn: "pages", words: "right click context more", when: ({ now, versions }) => now.ready && versions.state.now.shown === null, run: openAnyMenu },
  { id: "go-to-bar", label: "Go to the bar of the selection", group: "view", keys: "alt+f10", keysIn: "pages", words: "toolbar buttons keyboard", when: ({ now }) => now.selection.length > 0, run: () => document.querySelector<HTMLElement>(".ed-bar button:not(:disabled)")?.focus() },
];
