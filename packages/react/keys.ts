/** The keys of the editor, as they are written next to each command in `actions.ts`. They act only while the editor has the focus, and take nothing from a field. */

import type { KeyboardEvent } from "react";
import { keysOf, pressed, type Action } from "./actions.ts";
import type { Session } from "./session.ts";
import { typeLetter } from "./table/cells.ts";

export function onKeyDown(session: Session, event: KeyboardEvent<HTMLElement>) {
  if (event.defaultPrevented || event.nativeEvent.isComposing) return;
  // Esc closes an open menu or panel first. The browser does that itself.
  if (event.key === "Escape" && document.querySelector("[popover=auto]:popover-open")) return;
  const target = event.target as HTMLElement;
  const typing = target.isContentEditable || target.matches("input, textarea, select");
  // A menu or a window that is open has its own keys. The left panel is one too when there is little room, but its list belongs to the pages.
  const apart = Boolean(target.closest("[popover]:not(.ed-side), dialog"));
  // Nothing in particular has the focus after a click beside a button. Then the keys belong to the pages.
  const pages = Boolean(target.closest(".ed-scroll")) || (target === event.currentTarget && event.key !== "Tab");
  const works = ({ keysIn }: Action) => keysIn === "anywhere" || (keysIn !== "browser" && !typing && !apart && (keysIn !== "pages" || pages));

  // On a chosen cell a letter is a word that begins, not a command.
  if (pages && !typing && !apart && typeLetter(session, event.nativeEvent)) return;
  const name = pressed(event.nativeEvent);
  // Another key ends what the arrow keys did.
  if (!/^(?:Arrow|Shift)/.test(event.key)) session.settle();
  if (name === "escape") session.leaves = true;
  const own = session.actions.filter((one) => keysOf(one).includes(name) && works(one));
  // "Hide" and "Show" share their keys. Only one of them can act.
  const action = own.find((one) => !one.when || one.when(session)) ?? own[0];
  if (!action) return;
  const can = !action.when || action.when(session);
  // Cmd+D without a selection must not make a bookmark. A plain key, such as an arrow, then belongs to the browser and scrolls.
  if (can || name.includes("mod+")) event.preventDefault();
  if (can) void action.run(session, typeof action.keys === "object" && !Array.isArray(action.keys) ? action.keys[name] : undefined);
}
