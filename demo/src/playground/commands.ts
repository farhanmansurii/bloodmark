/** Everything that people can do from the keyboard. The command menu lists it, and the shortcuts run it. */

import { formatJson, type Problem } from "@bloodmark/core";
import { mod, toast, type IconName } from "@bloodmark/react/ui";
import { goToPage, zoomStep, zoomTo } from "./desk";
import { EXAMPLES } from "./examples";
import { downloadDocument, downloadWork, editByHand, exportPdf } from "./export";
import { chooseSheet } from "./files";
import { insert, insertFile } from "./Insert";
import { goBack, openFiles, startEmpty, tryExample } from "./open";
import { goToProblem } from "./problems";
import { get, selectElement, set, setData, setTemplate, type Pane } from "./store";
import { setTheme, THEMES } from "./theme";
import { look, show } from "./view";

export type Command = {
  label: string;
  /** Other words that people may type for it. */
  words?: string;
  icon: IconName;
  shortcut?: string;
  /** Only a search shows it. */
  hidden?: boolean;
  run: () => unknown;
};

function goTo(pane: Pane) {
  set({ pane });
  show({ stop: "half" });
}

function showInTemplate(path: string) {
  goTo("template");
  selectElement(path);
}

/** The same lines as `bloodmark check` prints, so an agent knows them. */
const inLines = (problems: Problem[]) => problems
  .map(({ in: side, line, column, level, message, hint, path }) => `${side}.json${line ? `:${line}:${column}` : ""}  ${level}  ${message}${hint ? ` ${hint}` : ""}${path ? `\n  ${path}` : ""}`)
  .join("\n");

async function copyProblems() {
  try {
    await navigator.clipboard.writeText(inLines(get().problems));
    toast("Copied the problems", { note: "Give them to your agent." });
  } catch {
    toast("Copying is not allowed here", { tone: "problem" });
  }
}

function tidyUp(pane: "template" | "data") {
  try {
    (pane === "template" ? setTemplate : setData)(formatJson(JSON.parse(get()[pane])));
  } catch {
    toast("Fix the JSON first", { note: "A text with a mistake cannot be tidied up.", tone: "problem" });
    const problem = get().problems.find((one) => one.in === pane);
    if (problem) goToProblem(problem);
  }
}

export function commands(): Command[] {
  const { pane, picture, problems, stale, document } = get();
  const { theme, before, pick } = look();
  const pages = picture?.pages.length ?? 1;
  const old = stale || !document;
  const list: (Command | false)[] = [
    pick !== null && { label: "Show in template", words: "find element code source", icon: "code", run: () => showInTemplate(pick) },
    { label: "Export PDF", words: "save download print", icon: "download", shortcut: `${mod}S`, run: exportPdf },
    problems.length > 0 && { label: "Copy the problems for an agent", words: "errors warnings mistakes", icon: "problem", run: copyProblems },

    pane !== "data" && { label: "Go to Data", words: "tab form values rows", icon: "table", run: () => goTo("data") },
    pane !== "template" && { label: "Go to Template", words: "tab code json source", icon: "code", run: () => goTo("template") },
    pane !== "document" && { label: "Go to Document", words: "tab filled json", icon: "file", run: () => goTo("document") },
    pane !== "document" && { label: "Tidy up the JSON", words: "format indent pretty clean", icon: "align-left", run: () => tidyUp(pane) },

    { label: "Insert a text", words: "add words paragraph", icon: "text", run: () => insert("text") },
    { label: "Insert a table", words: "add rows list columns", icon: "table", run: () => insert("table") },
    { label: "Insert a bar graph", words: "add chart diagram", icon: "graph", run: () => insert("bar") },
    { label: "Insert a graph with lying bars", words: "add chart diagram", icon: "graph-across", run: () => insert("hbar") },
    { label: "Insert a line graph", words: "add chart diagram", icon: "graph-line", run: () => insert("line") },
    { label: "Insert an image or a font", words: "add photo picture logo file", icon: "image", run: insertFile },

    ...EXAMPLES.map(({ id, name, note }): Command => ({ label: `Open ${name}`, words: `example ${note}`, icon: "file", run: () => tryExample(id) })),
    ...before.toReversed().map((one): Command => ({ label: `Go back to ${one.name}`, words: "undo before earlier", icon: "undo", run: () => goBack(one) })),
    { label: "Open files...", words: "upload import json html web page image photo font", icon: "upload", run: openFiles },
    { label: "Start empty", words: "new blank clear", icon: "file-plus", run: startEmpty },

    { label: "Build with an agent", words: "ai prompt claude chatgpt codex", icon: "agent", run: () => show({ window: "agent" }) },
    !old && { label: "Edit by hand", words: "editor move draw change", icon: "pencil", run: editByHand },
    !old && { label: "Download the document as JSON", words: "save export", icon: "download", run: downloadDocument },
    { label: "Download template and data", words: "save export json files", icon: "download", run: downloadWork },
    { label: "One PDF for each line of a spreadsheet...", words: "excel csv xlsx bulk many batch mail merge rows certificates", icon: "table", run: chooseSheet },
    { label: "Read the guide", words: "help docs documentation format", icon: "open", run: () => location.assign("docs.html") },

    { label: "Zoom in", words: "larger bigger", icon: "plus", shortcut: `${mod}+`, run: () => zoomStep(1) },
    { label: "Zoom out", words: "smaller", icon: "minus", shortcut: `${mod}−`, run: () => zoomStep(-1) },
    { label: "Zoom to 100%", words: "actual real size", icon: "search", shortcut: `${mod}0`, run: () => zoomTo(1) },
    { label: "Zoom to 200%", icon: "search", hidden: true, run: () => zoomTo(2) },
    { label: "Zoom to 50%", icon: "search", hidden: true, run: () => zoomTo(0.5) },
    { label: "Fit width", words: "zoom size", icon: "fit", run: () => zoomTo("width") },
    { label: "Whole page", words: "zoom fit size", icon: "fit", run: () => zoomTo("page") },

    ...THEMES.filter((one) => one.theme !== theme).map(({ theme: next, label, icon }): Command => ({ label: `${label} colours`, words: "theme mode colors night day", icon, run: () => setTheme(next) })),
    ...(pages > 1 ? Array.from({ length: pages }, (_, i): Command => ({ label: `Go to page ${i + 1}`, icon: "file", hidden: true, run: () => goToPage(i) })) : []),
  ];
  return list.filter((one) => one !== false);
}

const SHORTCUTS: Record<string, () => unknown> = {
  k: () => show({ window: look().window === "commands" ? null : "commands" }),
  s: exportPdf,
  "+": () => zoomStep(1),
  "=": () => zoomStep(1),
  "-": () => zoomStep(-1),
  "0": () => zoomTo(1),
};
export function onShortcut(event: KeyboardEvent) {
  const held = mod === "⌘" ? event.metaKey && !event.ctrlKey : event.ctrlKey && !event.metaKey;
  const run = SHORTCUTS[event.key.toLowerCase()];
  if (!held || event.altKey || !run) return;
  // In a text with bold words and links, these keys make a link.
  if (event.key.toLowerCase() === "k" && (event.target as Element).closest?.(".bm-rich-field")) return;
  event.preventDefault();
  if (!event.repeat || "+=-".includes(event.key)) run();
}
