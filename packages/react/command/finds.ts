/** What the search can find in an open document: commands with their values, blocks, and what stands on the pages. */

import { runLabel, type Element, type Json, type TextRun } from "@bloodmark/editor";
import { shortcutOf, type Action, type ActionGroup, type Input } from "../actions.ts";
import type { Block, BlockGroup } from "../blocks.ts";
import { callOf, coloursIn, PALETTE, readHex } from "../color.ts";
import { kidsOf } from "../draw.ts";
import { faceOf } from "../faces.ts";
import { remember } from "../insert/lately.ts";
import { insertBlock } from "../insert/put.ts";
import { kindOf, nameOf, ownName, wordsOf } from "../names.ts";
import type { Session } from "../session.ts";
import type { IconName } from "../ui";
import { closest, fitOf, search, wordsIn, type Findable } from "./match.ts";
import { inUnit, numberIn, within, written } from "./values.ts";

/** What someone used, to have it at hand next time. */
type Kept = { id: string; input?: Json } | { block: string };
export type Find = Findable & {
  key: string;
  /** What the command gets, such as `16 pt`. Stands behind the label. */
  value?: string;
  /** What it is now, or where it is. Stands at the right end. */
  note?: string;
  keys?: string;
  icon?: IconName;
  /** A colour, or a blend, in place of the icon. */
  swatch?: string;
  /** The label is written in this font. */
  font?: string;
  /** An element of the pages, with its own sign. */
  el?: Element;
  block?: Block;
  /** It is on, or it is the choice of now. */
  on?: boolean;
  /** It fits the words but cannot act now. */
  off?: boolean;
  /** It has to know more first. */
  asks?: Action;
  /** Shows on the page what it would do. */
  show?: () => void;
  run: () => unknown;
  kept?: Kept;
};

/** The groups of commands with their names, in the order of the list: what belongs to the selection comes first. */
export const GROUPS: [group: ActionGroup, title: string, icon: IconName][] = [
  ["table", "Table", "table"], ["graph", "Graph", "graph"], ["image", "Image", "image"], ["text", "Words", "letter"], ["look", "Look", "brush"], ["arrange", "Place and order", "ruler"],
  ["edit", "Edit", "pencil"], ["insert", "Add", "plus"], ["page", "Pages", "page"], ["view", "View", "eye"], ["file", "Document", "file"],
];
/** Commands in the order of their groups, so that of two that fit the same the one for the selection comes first. */
const inOrder = (actions: Action[]) => GROUPS.flatMap(([group]) => actions.filter((action) => action.group === group));
/** What people do with an element that they selected. */
const isOfElement = ({ group, id }: Action) => ["table", "graph", "image", "text", "look", "arrange"].includes(group) || ["duplicate", "delete", "inside"].includes(id);

export const inputOf = (session: Session, { input }: Action): Input | undefined => (typeof input === "function" ? input(session) : input);
const can = (session: Session, { when }: Action) => !when || when(session);
/** The arrow keys give these commands what they need. Nobody can say it in the search. */
const isOnlyKeys = ({ keys }: Action) => typeof keys === "object" && !Array.isArray(keys);
const same = (a: Json | undefined, b: Json | undefined) => JSON.stringify(a) === JSON.stringify(b);

/** A value in words: `16 pt`, `Dark blue`, `Times`. */
function say(session: Session, input: Input, value: Json | undefined): string {
  if (value === undefined || value === null) return "";
  if (input.type === "number") return written(Number(value), input.unit);
  if (input.type === "choice") return session.t(input.options.find((option) => option.value === value)?.label ?? String(value));
  if (input.type === "color") return session.t(value === "none" ? input.none ?? "None" : typeof value === "string" && readHex(value) ? callOf(readHex(value)!).label : "Blend");
  if (input.type === "switch") return session.t(value ? "On" : "Off");
  return String(value);
}

const namesOf = (session: Session, { label, words, icon, group }: Action) => ({ label: session.t(label), words, icon: icon ?? GROUPS.find(([one]) => one === group)![2] });

function commandOf(session: Session, action: Action, value?: Json): Find {
  const input = inputOf(session, action);
  const asks = input && value === undefined;
  return {
    key: JSON.stringify([action.id, value]), ...namesOf(session, action),
    value: input && !asks ? say(session, input, value) : undefined,
    note: asks ? say(session, input, action.value?.(session)) : undefined,
    keys: value === undefined ? shortcutOf(action) : undefined,
    on: !input && action.on?.(session),
    asks: asks ? action : undefined,
    show: action.live && !asks ? () => session.try(action, value) : undefined,
    run: () => action.run(session, value),
    kept: { id: action.id, input: value },
  };
}

/** The value of a block that people can type behind its name: "title Harbour days", "qr code https://example.org". */
const wordsKey = ({ data, form }: Block): string | undefined => (typeof data?.text === "string" ? "text" : form?.find(({ type }) => ["text", "long", "address"].includes(type))?.key);

function blockOf(session: Session, block: Block, words?: string): Find {
  return {
    key: JSON.stringify(["block", block.id, words]), label: session.t(block.name), words: `${block.words ?? ""} add insert new`, value: words, block, kept: { block: block.id },
    run: () => {
      if (words === undefined) return insertBlock(session, block, undefined, {}, true);
      remember(block.id);
      return insertBlock(session, block, { [wordsKey(block)!]: words });
    },
  };
}
/** The blocks whose whole name stands in front of other words. */
function withWords(session: Session, query: string): { item: Find; score: number }[] {
  return session.blocks.flatMap((block) => {
    const name = session.t(block.name).toLowerCase();
    const words = query.trim().slice(name.length).trim();
    return wordsKey(block) && words && query.trim().toLowerCase().startsWith(`${name} `) ? [{ item: blockOf(session, block, words), score: 8 }] : [];
  });
}

type Option = { label: string; value: Json; words?: string; note?: string };
/** Everything that people can choose for a command. The colours of the document come first. */
function optionsOf(session: Session, input: Input): Option[] {
  if (input.type === "choice") return input.options;
  if (input.type === "switch") return [{ label: "On", value: true, words: "yes" }, { label: "Off", value: false, words: "no" }];
  if (input.type !== "color") return [];
  const used = coloursIn(session.editor.doc).slice(0, 24).map((value) => ({ ...callOf(value), value, note: value.toUpperCase() }));
  return [
    ...(input.none ? [{ label: input.none, value: "none", words: "no clear nothing without" }] : []),
    ...used, ...PALETTE.filter(({ value }) => !used.some((one) => one.value === value)),
  ];
}
function look(session: Session, action: Action, input: Input, value: Json): Partial<Find> {
  if (input.type === "color") return { swatch: String(value) };
  return action.id === "font" ? { font: faceOf(value, false, session.now.doc, session.now.files).fontFamily } : {};
}

/** A part of the list. With `guess`, its finds do not have all the words, so nothing is chosen until people walk there. */
export type Section = { title?: string; finds: Find[]; guess?: boolean };

/** The choices of one command, for its second step. */
export function choicesOf(session: Session, action: Action, query: string): Section[] {
  const input = inputOf(session, action)!;
  const now = action.value?.(session);
  const one = ({ label, value, words, note }: Option): Find => ({
    ...commandOf(session, action, value), label: session.t(label), words, note, value: undefined, icon: undefined, on: same(value, now), ...look(session, action, input, value),
  });
  const hex = input.type === "color" && /^#?[\da-f]{3}(?:[\da-f]{3})?$/i.test(query.trim()) ? readHex(query) : null;
  if (hex) return [{ finds: [one({ label: hex.toUpperCase(), value: hex })] }];
  const all = optionsOf(session, input).map(one);
  if (query.trim() || input.type !== "color") return [{ finds: search(all, query) }].filter(({ finds }) => finds.length);
  const used = all.filter(({ note }) => note);
  return [{ title: session.t("In this document"), finds: used }, { title: session.t("Other colours"), finds: all.filter(({ note }) => !note) }].filter(({ finds }) => finds.length);
}

/** The commands that fit a search with a value in it: "size 16", "dark blue", "font times", "rename harbour". */
function withValues(session: Session, actions: Action[], query: string): { item: Find; score: number }[] {
  const typed = numberIn(query);
  const hex = /(?:^|\s)(#[\da-f]{3}(?:[\da-f]{3})?|[\da-f]{6})(?=$|\s)/i.exec(query);
  const words = wordsIn(query);
  return actions.flatMap((action): { item: Find; score: number }[] => {
    const input = inputOf(session, action);
    if (!input || isOnlyKeys(action)) return [];
    const name = namesOf(session, action);
    /** How well the rest of the words fits the command. A value alone fits all. */
    const fitRest = (rest: string) => (rest.trim() ? fitOf(wordsIn(rest), name) : 8);
    const given = (value: Json, score: number, more?: Partial<Find>) => ({ item: { ...commandOf(session, action, value), ...look(session, action, input, value), ...more }, score });
    if (input.type === "number") {
      const wanted = typed && inUnit(typed, input.unit);
      const score = typed ? fitRest(typed.rest) : 0;
      if (wanted === null || !score) return [];
      const { number, limit } = within(wanted, input);
      if (limit && !typed!.rest) return [];
      return [given(number, score + 2, limit && { note: session.t(limit === "least" ? "This is the least" : "This is the most") })];
    }
    if (input.type === "text") {
      const [first, ...rest] = query.trim().split(/\s+/);
      const text = rest.join(" ").replace(/^(?:(?:the|document|it|to|as)\s+)+/i, "");
      return text && fitOf([first.toLowerCase()], { label: name.label.split(" ")[0] }) >= 10 ? [given(text, 12)] : [];
    }
    const seen = new Map<string, number>();
    const found = optionsOf(session, input).flatMap((option) => {
      const label = session.t(option.label);
      const score = words.some((word) => fitOf([word], { label, words: option.words }) >= 7) ? fitOf(words, { label, words: `${name.label} ${name.words ?? ""} ${option.words ?? ""}` }) : 0;
      // Two blues of the document are a choice, ten are a wall.
      const count = (seen.get(label) ?? 0) + 1;
      seen.set(label, count);
      return score && count < 3 ? [given(option.value, score + 1, { note: option.note && session.t("In this document") })] : [];
    });
    const code = hex && readHex(hex[1]);
    const score = code && input.type === "color" ? fitRest(query.replace(hex[1], "")) : 0;
    return score ? [given(code!, score + 2, { value: code!.toUpperCase() }), ...found] : found;
  });
}

/** All words in a table, cell by cell. */
function cellsOf(value: unknown): string[] {
  if (typeof value === "string") return [value];
  if (Array.isArray(value)) return value.flatMap(cellsOf);
  const { columns, rows, footer, label, text, runs, cells } = (value ?? {}) as Record<string, unknown>;
  return [columns, rows, footer, label, text, cells].flatMap((part) => (part === undefined ? [] : cellsOf(part))).concat(Array.isArray(runs) ? (runs as TextRun[]).map(runLabel).join("") : []);
}
/** The words around the ones that someone looks for. */
function around(text: string, query: string): string {
  const at = Math.max(0, text.toLowerCase().indexOf(query.trim().toLowerCase()));
  // From the start of the line, or from a word not far before.
  const line = text.lastIndexOf("\n", at) + 1;
  const from = at - line < 30 ? line : Math.min(at, text.indexOf(" ", at - 30) + 1);
  return `${from > line ? "…" : ""}${text.slice(from, from + 90).split("\n")[0]}`;
}

/** What stands on the pages and has a name or words. A plain line or box says nothing. */
function elementsOf(session: Session, query: string): Find[] {
  const { t, now: { doc } } = session;
  const visit = (el: Element, i: number): Find[] => {
    const table = el.type === "table";
    const text = table ? cellsOf(el).find((cell) => cell.toLowerCase().includes(query.trim().toLowerCase())) : el.type === "text" ? wordsOf(el) : undefined;
    const label = nameOf(el, t);
    const isFar = text && !label.toLowerCase().includes(query.trim().toLowerCase());
    const own: Find[] = ownName(el) || table || el.type === "image" ? [{
      key: el.id!, label: isFar ? around(text, query) : label, words: `${t(kindOf(el))} go to select`, text, weight: 0.85, el,
      note: [isFar && table && label, doc.pages.length > 1 && `${t("Page")} ${i + 1}`].filter(Boolean).join(", "),
      show: () => { session.cancel(); session.hover(el.id!); },
      run: () => { session.select([el.id!]); session.show(el.id!); },
    }] : [];
    return [...own, ...kidsOf(el).flatMap((kid) => visit(kid, i))];
  };
  return doc.pages.flatMap((page, i) => page.elements.flatMap((el) => visit(el, i)));
}

/** Everything that fits what someone typed, the best one first. */
export function findAll(session: Session, query: string): Section[] {
  const { t } = session;
  const actions = inOrder(session.actions.filter((action) => action.id !== "search" && !isOnlyKeys(action)));
  const ready = actions.filter((action) => can(session, action));
  const commands = ready.map((action) => commandOf(session, action));
  const elements = search(elementsOf(session, query), query).slice(0, 8);
  // "Bold" without a selection is no wrong word. The list says what is missing.
  const why = !session.now.selection.length ? "Select something first" : session.isLocked() ? "It is locked" : "Not for this element";
  // A tool that cannot be picked is in the hand already.
  const blocked = actions.filter((action) => !can(session, action) && action.group !== "insert");
  const laterOf = (action: Action): Find => ({ key: action.id, ...namesOf(session, action), note: t(action.needs ?? (isOfElement(action) ? why : "Not now")), off: true, run: () => {} });
  const asked = wordsIn(numberIn(query)?.rest || query);
  const rest = asked.filter((word) => !PALETTE.some((colour) => fitOf([word], { ...colour, label: t(colour.label) }) >= 7));
  const later = blocked.filter((action) => {
    // "Dark blue" is a wish for a colour, also when nothing can get one yet.
    const isColour = rest.length < asked.length && typeof action.input === "object" && action.input.type === "color";
    return isColour && !rest.length || fitOf(isColour ? rest : asked, namesOf(session, action)) >= 7;
  }).slice(0, 4).map(laterOf);
  const blocks = session.blocks.map((block) => blockOf(session, block));
  const found = search([...commands, ...blocks, ...elements], query, [...withValues(session, ready, query), ...withWords(session, query)], later.length > 0).slice(0, 24);
  const finds = found.some(({ el }) => !el) ? found : [...found, ...later];
  if (finds.length) return [{ finds }];
  const near = closest([...commands, ...blocks, ...blocked.map(laterOf)], query).slice(0, 5);
  return near.length ? [{ title: t("Closest to your words"), finds: near, guess: true }] : [];
}

const PLACE = "bloodmark:recent";
const recent = (): Kept[] => { try { return JSON.parse(localStorage.getItem(PLACE) ?? "[]"); } catch { return []; } };
export function keep(kept?: Kept) {
  if (!kept) return;
  // A private window may have no storage. Then the list only starts without them.
  try { localStorage.setItem(PLACE, JSON.stringify([kept, ...recent().filter((one) => !same(one as Json, kept as Json))].slice(0, 12))); } catch { /* */ }
}

/** The first blocks of each kind. The others show when people type. */
function firstBlocks(session: Session): Find[] {
  const kinds: BlockGroup[] = ["text", "data", "blocks", "images", "shapes", "lines"];
  return kinds.flatMap((kind) => session.blocks.filter(({ group }) => group === kind).slice(0, 2)).map((block) => blockOf(session, block));
}

/** What the search shows before someone types: what they used last, then all that they can do now. */
export function start(session: Session): Section[] {
  const { t } = session;
  const ready = session.actions.filter((action) => action.id !== "search" && !isOnlyKeys(action) && can(session, action));
  const last = recent().flatMap((kept): Find[] => {
    const block = "block" in kept && session.blocks.find(({ id }) => id === kept.block);
    if (block) return [blockOf(session, block)];
    const action = "id" in kept && ready.find(({ id }) => id === kept.id);
    // What it is already is no step.
    return action && (kept.input === undefined || !same(kept.input, action.value?.(session))) ? [{ ...commandOf(session, action, kept.input), ...(kept.input === undefined ? {} : look(session, action, inputOf(session, action)!, kept.input)) }] : [];
  }).slice(0, 4);
  // With nothing selected, people begin something.
  const groups = session.now.selection.length ? GROUPS : [...GROUPS].sort(([a], [b]) => Number(a === "edit") - Number(b === "edit"));
  return [
    { title: t("Used lately"), finds: last },
    ...groups.map(([group, title]) => ({ title: t(title), finds: [...(group === "insert" ? firstBlocks(session) : []), ...ready.filter((action) => action.group === group).map((action) => commandOf(session, action))] })),
  ].filter(({ finds }) => finds.length);
}
