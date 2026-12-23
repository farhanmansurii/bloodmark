/** The menu of a right-click and of a long press, which is also "More" in the bar. It names commands of `actions.ts`, and leaves out what cannot act now. */

import { useMemo } from "react";
import type { Action } from "../actions.ts";
import { shortcutOf } from "../actions.ts";
import { Sign } from "../Elements";
import { meets } from "../geometry.ts";
import { nameOf } from "../names.ts";
import { boxAround, useNow, useSession, type Session, type State } from "../session.ts";
import { Icon, Menu, MenuAt, type MenuItem } from "../ui";
import { take } from "./controls";

/** For what is selected. The commands of its own kind stand above them, such as the rows of a table: they have `menu: true`. */
const ABOUT = [
  ["cut", "copy", "paste", "duplicate", "delete"],
  ["to-front", "bring-forward", "send-backward", "to-back"],
  ["tidy", "group", "ungroup", "lock", "hide"],
];
/** Something locked or hidden stays as it is. */
const STILL = [["copy", "duplicate"], ["unlock", "unhide"]];
/** For an empty place. */
const PAGE = [["paste", "select-all"], ["add-page", "duplicate-page", "delete-page"], ["unhide-all"]];

/** So many of the things that lie at one point have room. */
const DEEP = 8;

let pointing = 0;
/** The page shows what a command would do, but not while the pointer only passes by. */
const show = (session: Session, action?: Action, ...ids: string[]) => () => {
  clearTimeout(pointing);
  session.hover(...ids);
  pointing = window.setTimeout(() => (action?.live ? session.try(action) : session.cancel()), 90);
};
function leave(session: Session) {
  clearTimeout(pointing);
  session.hover();
  session.cancel();
}

function itemsOf(session: Session, at?: NonNullable<State["menu"]>): MenuItem[] {
  const { t, actions, now: { selection } } = session;
  const still = session.isLocked() || session.isHidden();
  const groups = !selection.length ? PAGE : still ? STILL : [actions.flatMap((one) => (one.menu ? [one.id] : [])), ...ABOUT];
  // Steps that would change nothing on the page only make the menu longer.
  const { above, below } = session.stack();
  const idle = new Set([...(above.length ? [] : ["to-front"]), ...(above.length > 1 ? [] : ["bring-forward"]), ...(below.length ? [] : ["to-back"]), ...(below.length > 1 ? [] : ["send-backward"])]);
  const list: MenuItem[][] = groups.map((ids) => ids.flatMap((id): MenuItem[] => {
    const action = actions.find((one) => one.id === id);
    if (!action || idle.has(id) || (action.when && !action.when(session))) return [];
    return [{ label: t(action.label), shortcut: shortcutOf(action), onPoint: show(session, action), onSelect: () => { leave(session); take(session, action, id === "paste" ? at?.spot : undefined); } }];
  }));
  if (at && at.under.length > 1) {
    list.push([{ title: t("Select below") }, ...at.under.slice(0, DEEP).flatMap((id): MenuItem[] => {
      const [el] = session.elements([id]);
      return el ? [{ label: nameOf(el, t), face: <Sign els={[el]} />, checked: selection.includes(id), onPoint: show(session, undefined, id), onSelect: () => { leave(session); session.select([id]); } }] : [];
    })]);
  }
  return list.filter((items) => items.length).flatMap((items, i) => (i ? ["-" as const, ...items] : items));
}

/** Opens the menu at a point of the window, for what lies there. */
export function openMenu(session: Session, x: number, y: number, finger = false) {
  if (!session.now.ready || session.now.tool !== "select") return;
  session.endTyping();
  session.settle();
  const spot = session.desk.spot(x, y);
  const under = session.under(spot.page, spot.x, spot.y, (finger ? 12 : 4) / session.desk.view.now.scale);
  // What is selected keeps the menu for itself: also when something else lies on top of it, in a gap between several, and in the frame of something hidden.
  const { selection } = session.now;
  const mine = under.some((id) => selection.includes(id)) || (selection.length > 0 && session.pageOf(selection[0]) === spot.page
    && meets({ x: spot.x, y: spot.y, w: 0.01, h: 0.01 }, boxAround(session.framesOf(selection))) && (!under.length || session.isHidden()));
  if (!mine) session.select(under.slice(0, 1));
  // The menu opens clear of the finger.
  session.store.set({ hover: [], menu: { x, y: finger ? y + 16 : y, spot, under } });
}

export function PageMenu() {
  const session = useSession();
  const menu = useNow((s) => s.menu);
  const items = useMemo(() => (menu ? itemsOf(session, menu) : []), [menu]);
  if (!menu) return null;
  return <MenuAt key={`${menu.x} ${menu.y}`} x={menu.x} y={menu.y} label={session.t("What you can do here")} items={items} onClose={() => { leave(session); session.store.set({ menu: null }); }} />;
}

/** The last button of the bar. */
export function More() {
  const session = useSession();
  return <Menu square size="s" side="right" label={session.t("More")} items={() => itemsOf(session)} onLeave={() => leave(session)}><Icon name="more" /></Menu>;
}
