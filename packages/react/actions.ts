/** Everything that people and agents can do, in one list. The search, the menus, the sheet of keys and `bloodmark.run()` all read it. */

import { applyStyle, type Element, type Json } from "@bloodmark/editor";
import type { Field } from "./blocks.ts";
import { CANVAS_ACTIONS } from "./canvas/actions.ts";
import { colourOf, colourTo } from "./canvas/text.ts";
import { copyNow, pasteNow, pickImage } from "./clipboard.ts";
import { isGroup, kidsOf } from "./draw.ts";
import { fontsOf } from "./faces.ts";
import { MM, number, round } from "./geometry.ts";
import { INK } from "./gestures.ts";
import { replaceImage } from "./groups";
import { INSERT_ACTIONS } from "./insert/actions.ts";
import { mainOf, recoloured } from "./insert/change.ts";
import { comesApart, keptOf, makesHeight, opens } from "./insert/make.ts";
import { canTurn, gripOf, lettersTo, moveBy, sizeTo, turnOf, turnTo } from "./moves.ts";
import { PAGE_ACTIONS } from "./pages/actions.ts";
import { boxAround, type Session, type Tool } from "./session.ts";
import { TABLE_ACTIONS } from "./table/actions.ts";
import { mod, type IconName } from "./ui";
import { familyOf, paragraphsOf, patchOf } from "./words.ts";

export type ActionGroup = "edit" | "text" | "look" | "arrange" | "insert" | "table" | "graph" | "image" | "page" | "view" | "file";

type Bare<F> = F extends unknown ? Omit<F, "key" | "label"> : never;
/** What a command has to know, written like a field of a block. A number comes in its `unit`. */
export type Input = Bare<Field>;

export type Action = {
  /** Also its name for agents: `bloodmark.run("align-left")`. */
  id: string;
  /** What it does, as a command: "Align left". */
  label: string;
  group: ActionGroup;
  /** More words that people may search for. */
  words?: string;
  icon?: IconName;
  /** Such as `mod+shift+l`, `delete` or `]`. `mod` is ⌘ on a Mac and Ctrl elsewhere. The first one shows in menus. Keys that differ only in their input: `{ arrowup: [0, -1], arrowdown: [0, 1] }`. */
  keys?: string | string[] | Record<string, Json>;
  /** Where its keys work: only on the pages, or also while someone types in a field. Without it: in the whole editor, but never in a field. The keys of the `browser` only show here, because it acts on them itself. */
  keysIn?: "pages" | "anywhere" | "browser";
  /** Can it do something now? Menus and the search leave it out when it cannot. */
  when?: (session: Session) => boolean;
  /** What is missing when it cannot, when "Select something first" is not it. The search and agents show it. */
  needs?: string;
  /** Is it on? Menus show a check mark. */
  on?: (session: Session) => boolean;
  /** What it has to know first. People type it in the search ("size 16") or walk through the choices, agents pass it to `run`. */
  input?: Input | ((session: Session) => Input);
  /** What the input is now, such as the size of the letters. Nothing when the selected elements differ. */
  value?: (session: Session) => Json | undefined;
  /** It only changes the document, and does so at once. Then the page shows it while people point at it, before they take it. */
  live?: boolean;
  /** Stands in the right-click menu, above the commands that every element has. For what only this kind of element can do, such as a new row. */
  menu?: boolean;
  run: (session: Session, input?: Json) => unknown;
};

const some = ({ now }: Session) => now.selection.length > 0;
const several = ({ now }: Session) => now.selection.length > 1;
const free = (session: Session) => some(session) && !session.isLocked();
const single = (session: Session) => free(session) && !several(session);
/** Two things have only one space between them. */
const spaced = (session: Session) => session.now.selection.length > 2 && free(session);
/** Only these types are selected, and they can change. */
const all = (...types: string[]) => (session: Session) => free(session) && session.elements().every((el) => types.includes(el.type));
const shapes = all("rect", "ellipse", "circle", "star", "path", "polygon");
const texts = all("text");
const words = all("text", "table");

/** What the selected elements have in common. */
const of = (read: (el: Element, session: Session) => Json | undefined) => (session: Session) => {
  const [first, ...others] = session.elements().map((el) => read(el, session));
  return others.every((value) => JSON.stringify(value) === JSON.stringify(first)) ? first : undefined;
};
const inMm = (points: number) => round(points / MM, 1);

const tool = (id: Tool, label: string, icon: IconName, keys?: string, words?: string): Action => ({
  id: `tool-${id}`, label, group: "insert", icon, keys, words, when: ({ now }) => now.tool !== id, on: ({ now }) => now.tool === id, run: (session) => session.pick(id),
});

/** The key that holds the colour of an element: of its letters, its line or its area. A group has many. */
const inks = (el: Element): [string, "color" | "stroke" | "fill"][] =>
  isGroup(el) ? kidsOf(el).flatMap(inks) : el.type === "image" ? [] : [[el.id!, ["text", "table", "qr", "barcode"].includes(el.type) ? "color" : el.type === "line" || (el.fill ?? "none") === "none" ? "stroke" : "fill"]];

const alignText = (to: string): Action => ({
  id: `text-${to}`, label: `Text to the ${to === "center" ? "centre" : to}`, group: "text", icon: `align-${to}` as IconName, words: "align paragraph lines", when: texts, live: true,
  on: (session) => of((el) => (el.paragraphs as { align?: string }[] | undefined)?.[0]?.align ?? el.align ?? "left")(session) === to,
  run: (session) => session.run(session.elements().map((el) => {
    const frame = session.frameOf(el.id!);
    // A text without a width has no edges to line up with.
    const width = !el.max_width && !el.width && frame ? { max_width: Math.ceil(frame.w) } : {};
    const paragraphs = el.paragraphs ? { paragraphs: (el.paragraphs as object[]).map((one) => ({ ...one, align: to })) as Json } : {};
    return { op: "patch", id: el.id!, patch: { align: to, ...width, ...paragraphs } };
  })),
});

const isBold = (el: Element) => paragraphsOf(el).every(({ runs }) => runs.every((run) => run.bold));

/** Moves the selection to a place, in mm from the edge of the page. */
const placeAt = (axis: "x" | "y") => (session: Session, mm: Json) => {
  const frames = session.savedFrames();
  const by = Number(mm) * MM - boxAround(frames)[axis];
  session.run(moveBy(frames, axis === "x" ? by : 0, axis === "y" ? by : 0));
};
const placeOf = (axis: "x" | "y") => (session: Session) => inMm(boxAround(session.framesOf(session.now.selection))[axis]);
const sizeAt = (side: "w" | "h") => (session: Session, mm: Json) => {
  const [frame] = session.savedFrames();
  session.run(sizeTo(frame, { ...gripOf(frame).box, [side]: Number(mm) * MM }));
};
const sizeOf = (side: "w" | "h") => (session: Session) => inMm(gripOf(session.framesOf(session.now.selection)[0]).box[side]);

export const ACTIONS: Action[] = [
  { id: "undo", label: "Undo", group: "edit", icon: "undo", keys: "mod+z", words: "back revert", needs: "There is nothing to undo", when: ({ now }) => now.canUndo, run: (session) => session.undo() },
  { id: "redo", label: "Redo", group: "edit", icon: "redo", keys: ["mod+shift+z", "mod+y"], words: "again forward", needs: "There is nothing to redo", when: ({ now }) => now.canRedo, run: (session) => session.redo() },
  { id: "cut", label: "Cut", group: "edit", keys: "mod+x", keysIn: "browser", words: "clipboard move", when: free, run: (session) => copyNow(session, true) },
  { id: "copy", label: "Copy", group: "edit", keys: "mod+c", keysIn: "browser", words: "clipboard", when: some, run: (session) => copyNow(session) },
  { id: "paste", label: "Paste", group: "edit", keys: "mod+v", keysIn: "browser", words: "clipboard insert here", when: ({ now }) => now.ready, run: (session, at) => pasteNow(session, at as { page: number; x: number; y: number } | undefined) },
  { id: "duplicate", label: "Duplicate", group: "edit", icon: "copy", keys: "mod+d", words: "copy twin again", when: some, run: (session) => session.duplicate() },
  { id: "delete", label: "Delete", group: "edit", icon: "trash", keys: ["backspace", "delete"], words: "remove erase", when: some, run: (session) => session.remove() },
  { id: "select-all", label: "Select all", group: "edit", icon: "cursor", keys: "mod+a", words: "everything page", when: (session) => !session.isEmpty, run: (session) => session.selectAll() },
  { id: "inside", label: "Change what is inside", group: "edit", icon: "pencil", keys: "enter", keysIn: "pages", words: "edit type words text open group enter", when: (session) => single(session) && opens(session, session.elements()[0]), run: (session) => session.inside() },
  { id: "out", label: "Step out", group: "edit", icon: "up", keys: "escape", words: "leave cancel nothing unselect deselect parent group", when: ({ now }) => now.selection.length > 0 || now.tool !== "select", run: (session) => session.out() },
  { id: "next", label: "Go to the next element", group: "edit", icon: "right", keys: "tab", keysIn: "pages", words: "select walk", when: (session) => session.beside(1) !== null, run: (session) => session.next(1) },
  { id: "previous", label: "Go to the element before", group: "edit", icon: "left", keys: "shift+tab", keysIn: "pages", words: "select walk previous", when: (session) => session.beside(-1) !== null, run: (session) => session.next(-1) },

  { id: "font", label: "Font", group: "text", icon: "text", words: "typeface family letters", when: words, live: true, input: ({ now }) => ({ type: "choice", options: fontsOf(now.doc) }), value: of((el) => familyOf(el.font)), run: (session, font) => session.patch({ font }) },
  { id: "size", label: "Size of the letters", group: "text", icon: "heading", words: "font text pt large small big", when: words, live: true, input: { type: "number", unit: "pt", min: 2, max: 400 }, value: of((el) => number(el.font_size, number(el.size, el.type === "table" ? 9 : 12))), run: (session, size) => session.run(session.elements().map((el) => lettersTo(el, Number(size)))) },
  {
    id: "bold", label: "Bold", group: "text", icon: "bold", words: "strong thick heavy weight", when: texts, live: true, on: (session) => session.elements().every(isBold),
    run: (session) => {
      const els = session.elements();
      const bold = els.every(isBold) ? undefined : true;
      session.run(els.map((el) => ({ op: "patch", id: el.id!, patch: patchOf(el, applyStyle(paragraphsOf(el), 0, Infinity, { bold })) })));
    },
  },
  alignText("left"), alignText("center"), alignText("right"),
  { id: "line-height", label: "Height of a line", group: "text", icon: "spacing", words: "spacing leading between lines paragraph", when: texts, live: true, input: { type: "number", min: 0.6, max: 4, step: 0.05 }, value: of((el) => { const line = number(el.line_height, 1.2); return round(line > 4 ? line / number(el.font_size, 12) : line); }), run: (session, line) => session.patch({ line_height: line }) },

  { id: "color", label: "Colour", group: "look", icon: "brush", words: "color paint ink letters text line", when: (session) => free(session) && !shapes(session) && session.elements().some((el) => inks(el).length > 0), live: true, input: { type: "color" }, value: of((el, session) => { const [ink] = inks(el); return isGroup(el) ? keptOf(el)?.look[mainOf(session, el)] : el.type === "text" ? colourOf(el) : ink ? el[ink[1]] ?? "#000000" : undefined; }), run: (session, color) => session.run(session.elements().flatMap((el) => (isGroup(el) && keptOf(el) ? recoloured(session, el, String(color)) : el.type === "text" ? [colourTo(el, color!)] : inks(el).map(([id, key]) => ({ op: "patch" as const, id, patch: { [key]: color! } }))))) },
  { id: "fill", label: "Fill", group: "look", icon: "drop", words: "color colour background paint inside area", when: shapes, live: true, input: { type: "color", none: "None" }, value: of((el) => el.fill ?? "none"), run: (session, fill) => session.patch({ fill }) },
  { id: "outline", label: "Outline", group: "look", icon: "pencil", words: "color colour border stroke line edge frame", when: shapes, live: true, input: { type: "color", none: "None" }, value: of((el) => el.stroke ?? "none"), run: (session, stroke) => session.patch({ stroke }) },
  { id: "thickness", label: "Thickness of the line", group: "look", icon: "line", words: "border stroke outline weight width thick thin", when: (session) => shapes(session) || all("line")(session), live: true, input: { type: "number", unit: "pt", min: 0, max: 100, step: 0.25 }, value: of((el) => number(el.stroke_width, 1)), run: (session, width) => session.run(session.elements().map((el) => ({ op: "patch", id: el.id!, patch: { stroke_width: width!, ...(el.type !== "line" && Number(width) > 0 && (el.stroke ?? "none") === "none" ? { stroke: INK } : {}) } }))) },
  { id: "corners", label: "Round corners", group: "look", icon: "corner", words: "radius soft edges", when: all("rect"), live: true, input: { type: "number", unit: "mm", min: 0, max: 500 }, value: of((el) => inMm(number(el.radius, number((el.radii as number[] | undefined)?.[0])))), run: (session, mm) => session.patch({ radius: round(Number(mm) * MM), radii: null }) },
  { id: "opacity", label: "Opacity", group: "look", icon: "opacity", words: "transparent transparency see through faint fade", when: free, live: true, input: { type: "number", unit: "%", min: 0, max: 100 }, value: of((el) => Math.round(number(el.opacity, 1) * 100)), run: (session, share) => session.patch({ opacity: share === 100 ? null : Number(share) / 100 }) },

  { id: "replace-image", label: "Replace the image", group: "image", icon: "image", words: "photo picture change swap other", when: (session) => single(session) && all("image")(session), run: replaceImage },
  { id: "image-fit", label: "Fit of the image", group: "image", icon: "crop", words: "photo crop cover contain stretch frame", when: all("image"), live: true, input: { type: "choice", options: [{ value: "cover", label: "Fill the frame" }, { value: "contain", label: "Show all of it" }, { value: "fill", label: "Stretch" }] }, value: of((el) => el.fit ?? "fill"), run: (session, fit) => session.patch({ fit }) },

  { id: "group", label: "Group", group: "arrange", icon: "group", keys: "mod+g", words: "together combine join", needs: "Select two or more elements", when: (session) => session.canGroup, run: (session) => session.group() },
  { id: "ungroup", label: "Ungroup", group: "arrange", icon: "ungroup", keys: "mod+shift+g", words: "take apart split separate block", needs: "Select a group", when: (session) => session.elements().some((el) => comesApart(session, el)), run: (session) => session.ungroup() },
  { id: "bring-forward", label: "Bring forward", group: "arrange", icon: "front", keys: "mod+]", words: "layer above order up", when: some, live: true, run: (session) => session.pass(1) },
  { id: "send-backward", label: "Send backward", group: "arrange", icon: "back", keys: "mod+[", words: "layer below order down", when: some, live: true, run: (session) => session.pass(-1) },
  { id: "to-front", label: "Bring to the front", group: "arrange", icon: "front", keys: "]", words: "layer top order above", when: some, live: true, run: (session) => session.order("front") },
  { id: "to-back", label: "Send to the back", group: "arrange", icon: "back", keys: "[", words: "layer bottom order behind", when: some, live: true, run: (session) => session.order("back") },
  { id: "align-left", label: "Align left", group: "arrange", icon: "edge-left", words: "edges line up", when: free, run: (session) => session.align("left") },
  { id: "align-center", label: "Align to the centre", group: "arrange", icon: "edge-center", words: "center middle line up horizontal", when: free, run: (session) => session.align("center") },
  { id: "align-right", label: "Align right", group: "arrange", icon: "edge-right", words: "edges line up", when: free, run: (session) => session.align("right") },
  { id: "align-top", label: "Align to the top", group: "arrange", icon: "edge-top", words: "edges line up", when: free, run: (session) => session.align("top") },
  { id: "align-middle", label: "Align to the middle", group: "arrange", icon: "edge-middle", words: "center centre line up vertical", when: free, run: (session) => session.align("middle") },
  { id: "align-bottom", label: "Align to the bottom", group: "arrange", icon: "edge-bottom", words: "edges line up", when: free, run: (session) => session.align("bottom") },
  { id: "space-across", label: "Same space from left to right", group: "arrange", icon: "space-across", words: "distribute spread even equal gap horizontal", needs: "Select three or more elements", when: spaced, run: (session) => session.spread("x") },
  { id: "space-down", label: "Same space from top to bottom", group: "arrange", icon: "space-down", words: "distribute spread even equal gap vertical", needs: "Select three or more elements", when: spaced, run: (session) => session.spread("y") },
  { id: "x", label: "From the left edge", group: "arrange", icon: "ruler", words: "x place position across horizontal move", when: free, live: true, input: { type: "number", unit: "mm" }, value: placeOf("x"), run: placeAt("x") },
  { id: "y", label: "From the top edge", group: "arrange", icon: "ruler", words: "y place position down vertical move", when: free, live: true, input: { type: "number", unit: "mm" }, value: placeOf("y"), run: placeAt("y") },
  { id: "width", label: "Width", group: "arrange", icon: "ruler", words: "w wide size", when: single, live: true, input: { type: "number", unit: "mm", min: 0 }, value: sizeOf("w"), run: sizeAt("w") },
  { id: "height", label: "Height", group: "arrange", icon: "ruler", words: "h high tall size", when: (session) => single(session) && !makesHeight(session, session.elements()[0]), live: true, input: { type: "number", unit: "mm", min: 0 }, value: sizeOf("h"), run: sizeAt("h") },
  { id: "turn", label: "Turn", group: "arrange", icon: "rotate", words: "rotate angle degrees tilt", when: (session) => single(session) && session.elements().every(canTurn), live: true, input: { type: "number", unit: "°" }, value: (session) => Math.round(turnOf(session.elements()[0])), run: (session, angle) => session.run(turnTo(session.savedFrames()[0], Number(angle))) },
  { id: "nudge", label: "Move by 1 point", group: "arrange", words: "nudge arrow left right up down", keys: { arrowleft: [-1, 0], arrowright: [1, 0], arrowup: [0, -1], arrowdown: [0, 1] }, keysIn: "pages", when: some, run: (session, by) => session.push(...(by as [number, number])) },
  { id: "nudge-far", label: "Move by 10 points", group: "arrange", words: "nudge arrow far", keys: { "shift+arrowleft": [-10, 0], "shift+arrowright": [10, 0], "shift+arrowup": [0, -10], "shift+arrowdown": [0, 10] }, keysIn: "pages", when: some, run: (session, by) => session.push(...(by as [number, number])) },
  { id: "lock", label: "Lock", group: "arrange", icon: "lock", words: "protect fix freeze", when: (session) => some(session) && !session.isLocked(), run: (session) => session.lock(true) },
  { id: "unlock", label: "Unlock", group: "arrange", icon: "unlock", words: "free release", when: (session) => some(session) && session.isLocked(), run: (session) => session.lock(false) },

  tool("select", "Select with the pointer", "cursor", "v", "arrow mouse"),
  tool("text", "Place a text", "text", "t", "write words type add"),
  tool("rect", "Draw a rectangle", "rect", "r", "box square add"),
  tool("ellipse", "Draw an ellipse", "ellipse", "o", "circle round oval add"),
  tool("line", "Draw a line", "line", "l", "rule stroke add"),
  tool("star", "Draw a star", "star", undefined, "shape add"),
  tool("triangle", "Draw a triangle", "triangle", undefined, "shape add"),
  tool("curve", "Draw a curve", "curve", undefined, "path wave line add"),
  { id: "add-image", label: "Add an image", group: "insert", icon: "image", words: "photo picture upload logo file", run: (session) => pickImage(session) },

  { id: "search", label: "Search", group: "view", icon: "search", keys: "mod+k", keysIn: "anywhere", words: "find command anything palette", run: ({ store }) => store.set({ window: "search" }) },
  { id: "keys", label: "Show all keys", group: "view", icon: "keyboard", keys: "?", words: "shortcuts hotkeys keyboard help sheet", run: ({ store }) => store.set({ window: "keys" }) },

  ...PAGE_ACTIONS,
  ...CANVAS_ACTIONS,
  ...INSERT_ACTIONS,
  ...TABLE_ACTIONS,
];

/** How a key press is written in `keys`. */
export function pressed({ key, metaKey, ctrlKey, shiftKey, altKey, code }: Pick<KeyboardEvent, "key" | "metaKey" | "ctrlKey" | "shiftKey" | "altKey" | "code">): string {
  // With Alt, a Mac types signs such as ¬. The place of the key says which letter is meant.
  const letter = altKey && /^(?:Key|Digit)/.test(code) ? code.slice(-1) : /^Digit\d$/.test(code) && shiftKey ? code.slice(-1) : key;
  const own = letter.length > 1 || /[a-z\d]/i.test(letter);
  const [held, other] = mod === "⌘" ? [metaKey, ctrlKey] : [ctrlKey, metaKey];
  return [other && "other", held && "mod", altKey && "alt", shiftKey && own && "shift", letter === " " ? "space" : letter.toLowerCase()].filter(Boolean).join("+");
}
export const keysOf = ({ keys }: Pick<Action, "keys">): string[] => (Array.isArray(keys) ? keys : typeof keys === "string" ? [keys] : Object.keys(keys ?? {}));

const SIGNS: Record<string, string> = {
  delete: "⌫", backspace: "⌫", enter: "↵", escape: "Esc", tab: "⇥", space: "Space", arrowleft: "←", arrowright: "→", arrowup: "↑", arrowdown: "↓",
  pageup: "Page up", pagedown: "Page down", home: "Home", end: "End",
  ...(mod === "⌘" ? { mod: "⌘", alt: "⌥", shift: "⇧" } : { mod: "Ctrl", alt: "Alt", shift: "Shift" }),
};
/** The order in which a system writes them. */
const HELD = mod === "⌘" ? ["alt", "shift", "mod"] : ["mod", "alt", "shift"];
/** Each key as it stands on the keyboard: `mod+shift+g` is ⇧, ⌘ and G. */
export function capsOf(keys: string): string[] {
  // A `+` can be the key itself.
  const parts = keys === "+" ? ["+"] : keys.split(/\+(?=.)/);
  return [...HELD.filter((key) => parts.includes(key)), ...parts.filter((key) => !HELD.includes(key))].map((key) => SIGNS[key] ?? key.toUpperCase());
}
/** The keys of a command for a menu: ⇧⌘G, or Ctrl Shift G. */
export function shortcutOf(action: Action): string | undefined {
  const [first] = keysOf(action);
  return first && capsOf(first).join(mod === "⌘" ? "" : " ");
}
