/** Commands of the tab Insert and of what it puts on a page. */

import type { Action } from "../actions.ts";
import { reshaped, shapeOf } from "./change.ts";
import { isShape } from "./shapes.ts";

/** Only `actions.ts` imports this list. */
export const INSERT_ACTIONS: Action[] = [
  {
    id: "change-shape", label: "Change the shape", group: "look", icon: "replace", words: "other form into circle star arrow swap", live: true,
    when: (session) => session.now.selection.length > 0 && !session.isLocked() && session.elements().every(isShape),
    input: ({ blocks }) => ({ type: "choice", options: blocks.filter(({ group }) => group === "shapes").map(({ id, name }) => ({ value: id, label: name })) }),
    value: (session) => { const [first, ...others] = session.elements().map((el) => shapeOf(session, el)?.id); return others.every((id) => id === first) ? first : undefined; },
    run: (session, id) => {
      const block = session.blocks.find((one) => one.id === id);
      if (block) session.run(session.now.selection.flatMap((own) => reshaped(session, own, block)));
    },
  },
];
