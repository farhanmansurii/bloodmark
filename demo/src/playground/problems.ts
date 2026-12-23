import type { Problem } from "@bloodmark/core";
import { get, set } from "./store";

/** `pages[0].elements[7].text` belongs to the element `pages[0].elements[7]`. Empty when the problem is not in an element. */
export const elementOf = (path: string) => /^(?:every_page|pages\[\d+\](?:\.pages\[\d+\])*)(?:\.elements\[\d+\])+/.exec(path)?.[0] ?? "";

export const errorsIn = (problems: Problem[]) => problems.filter((problem) => problem.level === "error");
export const inWords = ({ message, hint }: Problem) => (hint ? `${message} ${hint}` : message);

/** Opens the place of a problem in the template or in the data. */
export function goToProblem({ in: pane, path }: Problem) {
  set({ pane, selected: (pane === "template" && elementOf(path)) || null, field: (pane === "data" && path) || null, jump: get().jump + 1 });
}
