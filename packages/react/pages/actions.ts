/** What people can do with pages, files and versions. */

import type { Json } from "@bloodmark/editor";
import type { Action } from "../actions.ts";
import { FULL, type Desk } from "../desk.ts";
import { openJson, saveJson } from "../save.ts";
import type { Session } from "../session.ts";
import { begin, beginnings } from "../start/begin.ts";
import { copyImage, exportAs, printPdf } from "./export.ts";
import { pagesIn } from "./order.ts";

const several = ({ now }: Session) => now.doc.pages.length > 1;
const ONE = "There is only one page";
/** Another size of the pages also leads out of the rows with all pages. */
const onDesk = (run: (desk: Desk, input?: Json) => void) => ({ pages, desk }: Session, input?: Json) => { pages.spread(false); run(desk, input); };

/** The commands for pages work on all pages that are chosen. */
export const PAGE_ACTIONS: Action[] = [
  { id: "page", label: "Go to page", group: "page", icon: "file", words: "jump open", needs: ONE, when: several, input: ({ now }) => ({ type: "number", min: 1, max: now.doc.pages.length }), value: (session) => session.front + 1, run: ({ pages }, page) => pages.go(Number(page) - 1) },
  { id: "next-page", label: "Next page", group: "page", icon: "down", keys: "pagedown", words: "go after forward", needs: "It is the last page", when: (session) => session.front < session.now.doc.pages.length - 1, run: (session) => session.pages.go(session.front + 1) },
  { id: "previous-page", label: "Previous page", group: "page", icon: "up", keys: "pageup", words: "go before back", needs: "It is the first page", when: (session) => session.front > 0, run: (session) => session.pages.go(session.front - 1) },
  { id: "all-pages", label: "All pages at a glance", group: "page", icon: "grid", words: "overview sorter thumbnails order grid light table", needs: ONE, when: several, on: ({ pages }) => pages.state.now.spread, run: ({ pages }) => pages.spread() },
  { id: "add-page", label: "New page", group: "page", icon: "file-plus", words: "add insert empty blank sheet", run: ({ pages }) => pages.add() },
  { id: "duplicate-page", label: "Duplicate the page", group: "page", icon: "copy", words: "copy twin like this", run: ({ pages }) => pages.duplicate() },
  { id: "delete-page", label: "Delete the page", group: "page", icon: "trash", words: "remove", needs: ONE, when: several, run: ({ pages }) => pages.remove() },
  { id: "page-up", label: "Move the page up", group: "page", icon: "up", keys: "mod+alt+arrowup", words: "order earlier before", needs: "It is the first page", when: ({ pages }) => pages.step(-1) !== null, run: ({ pages }) => pages.shift(-1) },
  { id: "page-down", label: "Move the page down", group: "page", icon: "down", keys: "mod+alt+arrowdown", words: "order later after", needs: "It is the last page", when: ({ pages }) => pages.step(1) !== null, run: ({ pages }) => pages.shift(1) },
  { id: "name-page", label: "Name the page", group: "page", icon: "pencil", words: "rename title", input: { type: "text" }, value: ({ now, front }) => now.doc.pages[front].name ?? "", run: ({ pages }, name) => pages.rename(pages.chosen[0], String(name).trim()) },

  { id: "zoom-in", label: "Zoom in", group: "view", icon: "plus", keys: ["mod+=", "mod++"], keysIn: "anywhere", words: "larger closer bigger", run: ({ pages, desk }) => (pages.state.now.spread ? pages.enter() : desk.zoomStep(1)) },
  { id: "zoom-out", label: "Zoom out", group: "view", icon: "minus", keys: "mod+-", keysIn: "anywhere", words: "smaller away", when: ({ pages }) => !pages.state.now.spread, run: ({ desk }) => desk.zoomStep(-1) },
  { id: "zoom-100", label: "Zoom to 100%", group: "view", icon: "search", keys: "mod+0", keysIn: "anywhere", words: "actual real size", run: onDesk((desk) => desk.zoomTo(1)) },
  { id: "zoom-page", label: "Show the whole page", group: "view", icon: "fit", keys: "shift+1", words: "fit zoom", run: onDesk((desk) => desk.zoomTo("page")) },
  { id: "zoom-width", label: "Fit the width", group: "view", icon: "fit", keys: "shift+2", words: "zoom page window", run: onDesk((desk) => desk.zoomTo("width")) },
  { id: "zoom", label: "Zoom", group: "view", icon: "search", words: "scale percent view", input: { type: "number", unit: "%", min: 25, max: 400 }, value: ({ desk }) => Math.round((desk.view.now.scale / FULL) * 100), run: onDesk((desk, share) => desk.zoomTo(Number(share) / 100)) },

  { id: "export", label: "Export PDF", group: "file", icon: "download", keys: "mod+s", keysIn: "anywhere", words: "save download file", run: (session) => exportAs(session, { format: "pdf" }) },
  { id: "export-pages", label: "Export some pages as a PDF", group: "file", icon: "download", words: "save download part range file", needs: ONE, when: several, input: { type: "text", placeholder: "1-3, 5" }, run: (session, some) => { const pages = pagesIn(String(some), session.now.doc.pages.length); return pages && exportAs(session, { format: "pdf", pages }); } },
  { id: "export-image", label: "Export as an image", group: "file", icon: "image", words: "png jpeg jpg svg picture save download screenshot", input: { type: "choice", options: [{ value: "png", label: "PNG" }, { value: "jpeg", label: "JPEG" }, { value: "svg", label: "SVG" }] }, run: (session, format) => exportAs(session, { format: format as "png" | "jpeg" | "svg", times: 2, selected: session.now.selection.length > 0 }) },
  { id: "copy-image", label: "Copy as an image", group: "file", icon: "copy", keys: "mod+shift+c", words: "png picture clipboard screenshot", run: copyImage },
  { id: "print", label: "Print", group: "file", icon: "print", keys: "mod+p", keysIn: "anywhere", words: "paper printer", run: printPdf },
  { id: "new", label: "New document", group: "file", icon: "file-plus", words: "empty blank start documents recent designs templates home", run: ({ store }) => store.set({ window: "start" }) },
  { id: "new-from", label: "New document from", group: "file", icon: "file-plus", words: "design template size empty blank start", input: (session) => ({ type: "choice", options: beginnings(session) }), run: (session, what) => begin(session, String(what)) },
  { id: "open", label: "Open a document", group: "file", icon: "upload", words: "load json pdf file", run: openJson },
  { id: "save-json", label: "Save a copy as JSON", group: "file", icon: "file", words: "download backup file", run: saveJson },
  { id: "rename", label: "Rename the document", group: "file", icon: "pencil", words: "name title file", input: { type: "text" }, value: ({ now }) => now.name, run: (session, name) => session.rename(String(name)) },
  { id: "versions", label: "Versions", group: "file", icon: "clock", words: "history before earlier old back restore time", when: ({ versions }) => versions.on, on: ({ versions }) => versions.state.now.open, run: ({ versions }) => versions.open() },
  { id: "keep-version", label: "Keep this version", group: "file", icon: "bookmark", keys: "mod+alt+s", keysIn: "anywhere", words: "save name snapshot backup history", when: ({ versions }) => versions.on, run: ({ versions }, name) => versions.keepOwn(name === undefined ? undefined : String(name)) },
];
