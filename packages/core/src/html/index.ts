/** Turns HTML into a Template. It takes the simple part of HTML that paper needs, and names everything that it leaves out. */

import { decode, isTag, parseHtml, type Node, type Tag } from "./parse.ts";
import { drawingOf } from "./svg.ts";
import { ownStyle, readSheet, split, type Sheet, type Style } from "./style.ts";
import { colorOf, lengthOf, round, sides } from "./values.ts";

export { pictureSize } from "./values.ts";
/** Something in the page that does not print, or prints in another way. */
export type HtmlNote = { line?: number; message: string };
export type HtmlOptions = {
  /** `{{name}}` in the page takes a value of the data. Without it, such words print as they are. */
  placeholders?: boolean;
  /** The size of a picture in pixels, for an `<img>` without one. */
  sizeOf?: (src: string) => { w: number; h: number } | undefined;
};
type El = Record<string, unknown> & { type: string };
/** An element with the space above and below it. `wide` is how much room its words want on one line. */
type Item = { el: El; before: number; after: number; wide: number; breaks?: boolean; /** The empty part of a high line, above and below its letters. Other than the space around it, it never melts into another one. */ lead?: number };
type Run = Record<string, unknown> & { text: string };
type Look = {
  size: number; color: string; font: string; bold: boolean; italic: boolean; high: number; align: string; spacing: number; letters: string; space: string; bullet: string;
  underline: boolean; strike: boolean; highlight: string; position: string; link: string; paper: string; vars: Style;
};

const SILENT = /^(?:-webkit-|-moz-|-ms-|--)|^(?:cursor|transition|animation|box-sizing|outline|user-select|pointer-events|z-index|overflow|resize|content|appearance|will-change|scroll|orphans|widows|print-color-adjust|color-adjust|color-scheme|text-rendering|font-feature-settings|font-variant|font-smooth|font-display|font-stretch|font-optical-sizing|font-synthesis|hyphens|word-break|word-wrap|overflow-wrap|text-overflow|table-layout|border-collapse|border-spacing|empty-cells|caption-side|min-width|min-height|max-height|clear|visibility|direction|unicode-bidi|tab-size|text-decoration-|text-underline|text-size-adjust|text-wrap|white-space-collapse|quotes|page$|size$|accent-color|caret-color|touch-action|object-position|flex-shrink|flex-flow|align-self|align-content|justify-items|justify-self|place-|isolation|contain|aspect-ratio|text-indent$|list-style-position|background-(?:repeat|size|position|clip|origin|attachment))/;
const KNOWN = new Set("color font font-size font-family font-weight font-style line-height text-align letter-spacing text-transform white-space list-style list-style-type text-decoration background background-color border border-top border-right border-bottom border-left border-width border-style border-color border-radius padding padding-top padding-right padding-bottom padding-left margin margin-top margin-right margin-bottom margin-left width max-width height display flex flex-grow flex-basis flex-direction flex-wrap gap column-gap row-gap grid-gap justify-content align-items grid-template-columns vertical-align object-fit break-before break-after break-inside page-break-before page-break-after page-break-inside border-top-width border-right-width border-bottom-width border-left-width border-top-color border-right-color border-bottom-color border-left-color border-top-style border-right-style border-bottom-style border-left-style padding-inline padding-block margin-inline margin-block".split(" "));
const INLINE = new Set("a abbr acronym b bdi bdo big br cite code data del dfn em font i ins kbd label mark output q s samp small span strike strong sub sup time tt u var wbr".split(" "));
const LEFT_OUT: Record<string, string> = { video: "A video", audio: "A sound", canvas: "A canvas", iframe: "A page inside the page", object: "An embedded file", embed: "An embedded file", input: "A form field", select: "A form field", textarea: "A form field", button: "A button", progress: "A progress bar", meter: "A meter", map: "An image map", math: "A MathML formula" };
const QUIET = new Set(["script", "noscript", "template", "title", "meta", "link", "base", "source", "track", "col", "colgroup", "param", "area", "datalist", "dialog"]);
/** What browsers do without a style. Lengths are in the size of the letters. */
const BASIC: Record<string, Style> = {
  p: { margin: "1em 0" }, blockquote: { margin: "1em 30pt" }, figure: { margin: "1em 30pt" }, ul: { margin: "1em 0", "padding-left": "30pt" }, ol: { margin: "1em 0", "padding-left": "30pt", "list-style-type": "decimal" }, dl: { margin: "1em 0" }, dd: { "margin-left": "30pt" },
  pre: { margin: "1em 0", "white-space": "pre", "font-family": "monospace", "font-size": "mono" }, code: { "font-family": "monospace", "font-size": "mono" }, kbd: { "font-family": "monospace", "font-size": "mono" }, samp: { "font-family": "monospace", "font-size": "mono" }, tt: { "font-family": "monospace", "font-size": "mono" },
  small: { "font-size": ".83em" }, big: { "font-size": "1.2em" }, sup: { "vertical-align": "super" }, sub: { "vertical-align": "sub" }, mark: { "background-color": "#ffff00" }, center: { "text-align": "center" }, caption: { "text-align": "center" }, a: { color: "#0000ee", "text-decoration": "underline" },
  u: { "text-decoration": "underline" }, ins: { "text-decoration": "underline" }, s: { "text-decoration": "line-through" }, strike: { "text-decoration": "line-through" }, del: { "text-decoration": "line-through" }, hr: { margin: ".5em 0" }, fieldset: { margin: "0", padding: "8pt", border: "1px solid #c0c0c0" },
  ...Object.fromEntries("b strong h1 h2 h3 h4 h5 h6 th".split(" ").map((tag) => [tag, { "font-weight": "bold" }])), ...Object.fromEntries("i em cite dfn var address".split(" ").map((tag) => [tag, { "font-style": "italic" }])),
};
for (const [tag, more] of Object.entries({ h1: { "font-size": "2em", margin: ".67em 0" }, h2: { "font-size": "1.5em", margin: ".83em 0" }, h3: { "font-size": "1.17em", margin: "1em 0" }, h4: { margin: "1.33em 0" }, h5: { "font-size": ".83em", margin: "1.67em 0" }, h6: { "font-size": ".67em", margin: "2.33em 0" } })) BASIC[tag] = { ...BASIC[tag], ...more };
const SIDES = ["top", "right", "bottom", "left"] as const;
const WIDTHS: Record<string, string> = { thin: "1px", medium: "3px", thick: "5px" };
/** How high the letters of the built-in fonts are. The engine counts from their top to their foot, and CSS counts the whole line. */
const HIGH: Record<string, number> = { Helvetica: 0.93, "Times-Roman": 0.9, Courier: 0.79 };
const GOOD_LINK = /^(?:https?:|mailto:|tel:|upi:)\S+$|^\S*\{\{.+\}\}\S*$/i;

/** About how wide words are. The engine measures again, so this only shares out the room. */
function wideOf(text: string, size: number, bold: boolean, font: string): number {
  if (font === "Courier") return text.length * size * 0.6;
  let sum = 0;
  for (const c of text) sum += /[ijlIt.,:;'|!() ]/.test(c) ? 0.3 : /[mwMW@%—]/.test(c) ? 0.88 : /[A-Z]/.test(c) ? 0.7 : 0.55;
  return sum * size * (bold ? 1.08 : 1);
}

export function htmlToTemplate(html: string, { placeholders = false, sizeOf }: HtmlOptions = {}): { template: Record<string, unknown>; notes: HtmlNote[] } {
  const { root, styles } = parseHtml(html);
  const told = new Map<string, HtmlNote>();
  const tell = (message: string, line?: number) => { if (!told.has(message)) told.set(message, { line, message }); };
  const sheet: Sheet = { rules: [], page: {}, corners: {}, faces: [], root: {} };
  for (const { text, line } of styles) readSheet(text, line, sheet, (what, at) => tell(`This part of the styles is left out: ${what}.`, at));
  const literal = (text: string) => (placeholders ? text : text.replaceAll("{{", `{{"{{"}}`));

  for (const all = [root]; all.length;) {
    const { tag, attributes, children, line } = all.pop()!;
    if (tag === "link" && /stylesheet/i.test(attributes.rel ?? "") && !/screen/.test(attributes.media ?? "")) tell(`The style sheet "${attributes.href}" is not read. Put its rules into a <style> of this file.`, line);
    for (const child of children) if (isTag(child)) all.push(child);
  }

  /* The paper */

  const faces = new Map<string, string>(), fontFiles: { name: string; src: string }[] = [];
  for (const face of sheet.faces) {
    const family = face["font-family"]?.replace(/["']/g, "").trim(), src = /url\(\s*["']?([^"')]+)/.exec(face.src ?? "")?.[1];
    if (!family || !src || /italic|oblique/.test(face["font-style"] ?? "")) continue;
    const name = /^(?:bold|[6-9]00)$/.test(face["font-weight"] ?? "") ? `${family} Bold` : family;
    if (/^https?:/i.test(src)) { tell(`The font "${name}" is on the internet. Save it next to the page and write its name in url().`); continue; }
    if (fontFiles.some((one) => one.name === name)) continue;
    fontFiles.push({ name, src });
    faces.set(family.toLowerCase(), family);
  }
  const NAMES: Record<string, [number, number]> = { a3: [841.89, 1190.55], a4: [595.28, 841.89], a5: [419.53, 595.28], a6: [297.64, 419.53], letter: [612, 792], legal: [612, 1008] };
  const asked = (sheet.page.size ?? "a4").toLowerCase().split(/\s+/), lengths = asked.map((one) => lengthOf(one, 12, 12)).filter((one) => one !== undefined);
  let [w, h] = lengths.length ? [lengths[0], lengths[1] ?? lengths[0]] : NAMES[asked.find((one) => one in NAMES) ?? "a4"];
  if (asked.includes("landscape") && w < h) [w, h] = [h, w];
  if (Math.min(w, h) < 36 || Math.max(w, h) > 5000) { tell("A page is 36 to 5000 points on each side, so this one is A4."); [w, h] = NAMES.a4; }
  const margins: Record<string, number> = {};
  const given = sides(sheet.page.margin ?? "48pt", (one) => lengthOf(one, 12, 12, w) ?? 48);
  SIDES.forEach((side, i) => { margins[side] = round(lengthOf(sheet.page[`margin-${side}`], 12, 12, w) ?? given[i]); });
  if (margins.left + margins.right > w - 20 || margins.top + margins.bottom > h - 20) { tell("The margins leave no room on the page, so they are 48 points."); for (const side of SIDES) margins[side] = Math.min(48, w / 4, h / 4); }
  const inside = round(w - margins.left - margins.right);

  /* Looks */

  let rootSize = 12;
  const value = (text: string, vars: Style, deep = 0): string => (deep > 8 || !text.includes("var(") ? text : value(text.replace(/var\(\s*(--[\w-]+)\s*(?:,\s*((?:[^()]|\([^()]*\))*))?\)/g, (_, name, other) => vars[name] ?? other ?? ""), vars, deep + 1));
  function styleOf(tag: Tag, look: Look): Style {
    const { attributes, tag: name } = tag, old: Style = {};
    // Before CSS, and in mails until today, pages said it with attributes.
    if (attributes.align) { if (/^(?:table|img)$/.test(name)) { if (attributes.align === "center") old.margin = "0 auto"; } else old["text-align"] = attributes.align; }
    if (attributes.bgcolor) old["background-color"] = attributes.bgcolor;
    if (name === "font") { if (attributes.color) old.color = attributes.color; if (attributes.face) old["font-family"] = attributes.face; if (attributes.size) old["font-size"] = `${[10, 10, 13, 16, 18, 24, 32, 48][Math.min(7, Math.max(1, Number(attributes.size) || 3))]}px`; }
    for (const key of ["width", "height"]) if (attributes[key] && /^(?:table|td|th|img|svg|hr|col)$/.test(name)) old[key] = /^\d+(?:\.\d+)?$/.test(attributes[key]) ? `${attributes[key]}px` : attributes[key];
    const own = ownStyle(tag, sheet), vars = { ...look.vars };
    for (const key of Object.keys(own)) if (key.startsWith("--")) vars[key] = own[key];
    const all: Style = { ...BASIC[name] };
    if (/^(?:ul|ol)$/.test(name) && /^(?:li|ul|ol)$/.test(tag.parent?.tag ?? "")) delete all.margin;
    for (const [key, raw] of [...Object.entries(old), ...Object.entries(own)]) {
      const text = value(raw, vars).trim();
      if (/^(?:unset|revert|initial)$/i.test(text)) { delete all[key]; continue; }
      if (/^inherit$/i.test(text)) { delete all[key]; continue; }
      // A short name comes apart, so that a later rule can change one side.
      if (key === "margin" || key === "padding") { delete all[key]; sides(text, (one) => one).forEach((one, i) => { all[`${key}-${SIDES[i]}`] = one; }); }
      else if (/^(?:margin|padding)-(?:inline|block)$/.test(key)) { const [kind, way] = key.split("-"), [one, two = one] = text.split(/\s+/); all[`${kind}-${way === "inline" ? "left" : "top"}`] = one; all[`${kind}-${way === "inline" ? "right" : "bottom"}`] = two; }
      else if (key === "border") for (const side of SIDES) all[`border-${side}`] = text;
      else if (/^border-(?:width|style|color)$/.test(key)) sides(text, (one) => one).forEach((one, i) => { all[`border-${SIDES[i]}-${key.slice(7)}`] = one; });
      else if (/^border-(?:top|right|bottom|left)$/.test(key)) { for (const part of ["width", "style", "color"]) delete all[`${key}-${part}`]; all[key] = text; }
      else if (key === "font") {
        const found = /^(.*?)\s*([\d.]+(?:px|pt|em|rem|%|mm))(?:\s*\/\s*(\S+))?\s+(.+)$/.exec(text);
        if (found) { all["font-size"] = found[2]; all["font-family"] = found[4]; all["line-height"] = found[3] ?? "normal"; all["font-weight"] = /bold|[6-9]00/.test(found[1]) ? "bold" : "normal"; all["font-style"] = /italic|oblique/.test(found[1]) ? "italic" : "normal"; }
      } else if (key === "background") {
        const color = split(text, /\s/).map((one) => colorOf(one, look.color, look.paper)).find((one) => one !== undefined);
        all["background-color"] = color === undefined ? "transparent" : color || "transparent";
        if (/url\(|gradient\(/.test(text)) tell("A picture or a gradient as a background is left out. Use an <img>, or one colour.", tag.line);
      } else {
        all[key] = text;
        const unit = /(?:^|[\s(])-?[\d.]+(v(?:w|h|min|max)|[sld]v[wh]|cq\w+)\b/.exec(text)?.[1];
        if (unit) tell(`A length in "${unit}" has no effect, because a page has no window. Use pt, mm or %.`, tag.line);
        if (key === "float" && text !== "none") tell(`"float" has no effect: the parts stand below each other. Use "display: flex" to put them beside each other.`, tag.line);
        else if (key === "position" && /absolute|fixed|sticky/.test(text)) tell(`"position: ${text}" has no effect: the part stands where it is in the file. For the top or the foot of every page use "@page { @bottom-center { content: ... } }".`, tag.line);
        else if (key === "background-image" && text !== "none") tell("A picture or a gradient as a background is left out. Use an <img>, or one colour.", tag.line);
        else if (key === "text-indent" && parseFloat(text)) tell(`The style "text-indent" has no effect.`, tag.line);
        else if (!KNOWN.has(key) && !SILENT.test(key) && !["float", "position", "background-image", "top", "left", "right", "bottom", "inset"].includes(key) && !/^(?:none|normal|auto|0|1)$/.test(text)) tell(`The style "${key}" has no effect.`, tag.line);
      }
    }
    for (const kind of ["margin", "padding"]) if (all[kind]) { const text = all[kind]; delete all[kind]; sides(text, (one) => one).forEach((one, i) => { all[`${kind}-${SIDES[i]}`] ??= one; }); }
    if (Object.keys(vars).length !== Object.keys(look.vars).length || Object.keys(own).some((key) => key.startsWith("--"))) all["--vars"] = JSON.stringify(vars);
    return all;
  }
  function lookOf(tag: Tag, style: Style, up: Look, block: boolean): Look {
    const look = { ...up };
    if (style["--vars"]) look.vars = JSON.parse(style["--vars"]);
    if (block) { look.highlight = ""; look.position = ""; }
    const size = style["font-size"], WORDS: Record<string, number> = { "xx-small": 6.75, "x-small": 7.5, small: 9.75, medium: 12, large: 13.5, "x-large": 18, "xx-large": 24, smaller: up.size / 1.2, larger: up.size * 1.2, /* Browsers print code smaller, but only where the page says no size. */ mono: up.size === 12 ? 9.75 : up.size };
    if (size) look.size = round(WORDS[size] ?? Math.max(0.5, lengthOf(size, up.size, rootSize, up.size) ?? up.size));
    if (style.color) look.color = colorOf(style.color, up.color, up.paper) || up.color;
    if (style["font-family"]) {
      const names = style["font-family"].split(",").map((one) => one.replace(/["']/g, "").trim().toLowerCase()), own = names.find((one) => faces.has(one));
      const kind = names.find((one) => /mono|courier|consolas|menlo|serif|sans|times|georgia|garamond|cambria|palatino|arial|helvetica|system-ui|verdana|roboto|inter|segoe/.test(one)) ?? "";
      look.font = own ? faces.get(own)! : /mono|courier|consolas|menlo/.test(kind) ? "Courier" : /^(?!.*sans).*serif|times|georgia|garamond|cambria|palatino/.test(kind) ? "Times-Roman" : "Helvetica";
    }
    if (style["font-weight"]) look.bold = /^(?:bold|bolder|[6-9]00)$/.test(style["font-weight"]);
    if (style["font-style"]) look.italic = /italic|oblique/.test(style["font-style"]);
    if (style["line-height"]) { const text = style["line-height"]; look.high = /^[\d.]+$/.test(text) ? Number(text) : text === "normal" ? 1.2 : round((lengthOf(text, look.size, rootSize, look.size) ?? look.size * 1.2) / look.size); }
    if (style["text-align"]) look.align = ({ start: "left", end: "right", "-webkit-center": "center" } as Style)[style["text-align"]] ?? (/^(?:left|center|right)$/.test(style["text-align"]) ? style["text-align"] : look.align);
    if (style["text-align"] === "justify") { look.align = "left"; tell(`"text-align: justify" prints as "left".`, tag.line); }
    if (style["letter-spacing"]) look.spacing = round(lengthOf(style["letter-spacing"], look.size, rootSize) ?? 0);
    if (style["text-transform"]) look.letters = style["text-transform"];
    if (style["white-space"]) look.space = style["white-space"];
    const bullet = style["list-style-type"] ?? style["list-style"]?.split(/\s+/).find((one) => /^(?:none|disc|circle|square|decimal|lower-\w+|upper-\w+)$/.test(one));
    if (bullet) look.bullet = bullet; else if (tag.tag === "ul") look.bullet = "disc";
    const line = style["text-decoration"] ?? style["text-decoration-line"];
    if (line) { look.underline = /underline/.test(line) || (up.underline && tag.tag !== "a"); look.strike = /line-through/.test(line) || up.strike; }
    const behind = colorOf(style["background-color"], look.color, up.paper);
    if (behind) { if (block) look.paper = behind; else look.highlight = behind; }
    if (/^(?:ul|ol)$/.test(tag.tag) && tag.parent && /^(?:li|ul|ol)$/.test(tag.parent.tag)) look.bullet = style["list-style-type"] ?? (tag.tag === "ul" ? "circle" : "decimal");
    if (style["vertical-align"] === "super" || style["vertical-align"] === "sub") look.position = style["vertical-align"];
    if (tag.tag === "a" && tag.attributes.href) {
      const href = tag.attributes.href.trim();
      if (GOOD_LINK.test(href)) look.link = literal(href); else if (!href.startsWith("#") && !/^javascript:/i.test(href)) tell(`The link to "${href}" cannot be clicked in a PDF. Write the whole address, with https://.`, tag.line);
    }
    return look;
  }
  function lineAt(style: Style, side: string, look: Look): { wide: number; color: string } | null {
    const parts = split(style[`border-${side}`] ?? "", /\s/), color = style[`border-${side}-color`] ?? parts.find((one) => colorOf(one) !== undefined);
    const kind = style[`border-${side}-style`] ?? parts.find((one) => /^(?:none|hidden|solid|dashed|dotted|double|groove|ridge|inset|outset)$/.test(one)) ?? "none";
    if (kind === "none" || kind === "hidden") return null;
    const text = style[`border-${side}-width`] ?? parts.find((one) => /^[\d.]/.test(one) || one in WIDTHS) ?? "medium", wide = lengthOf(WIDTHS[text] ?? text, look.size, rootSize) ?? 0;
    const drawn = colorOf(color ?? "currentcolor", look.color, look.paper);
    return wide && drawn ? { wide: round(wide), color: drawn } : null;
  }

  /* Words */

  type Piece = { text: string; look: Look } | "break";
  const isWords = (tag: Tag, style: Style) => { const { display } = style; return display ? /^inline/.test(display) && (INLINE.has(tag.tag) || display !== "inline-flex") : INLINE.has(tag.tag); };
  function lettersOf(text: string, { letters }: Look): string {
    if (!/^(?:upper|lower|capital)/.test(letters)) return text;
    return text.split(/(\{\{.*?\}\})/).map((part) => (part.startsWith("{{") ? part : letters === "uppercase" ? part.toUpperCase() : letters === "lowercase" ? part.toLowerCase() : part.replace(/(^|[^\p{L}\p{M}\p{N}'’])(\p{L})/gu, (_, before, letter) => before + letter.toUpperCase()))).join("");
  }
  /** The lines of some words, with the spaces as browsers print them. */
  function linesOf(pieces: Piece[]): { text: string; look: Look }[][] {
    const lines: { text: string; look: Look }[][] = [[]];
    for (const piece of pieces) {
      if (piece === "break") { lines.push([]); continue; }
      const { look } = piece, keeps = /^(?:pre|break-spaces)/.test(look.space);
      const text = lettersOf(piece.text.replace(/[\u00ad\u200b\ufeff]/g, ""), look);
      (keeps ? text.split("\n") : [text]).forEach((part, i) => {
        if (i) lines.push([]);
        const line = lines.at(-1)!;
        let words = keeps && look.space !== "pre-line" ? part.replaceAll("\t", "    ") : part.replace(/[ \t\n\f]+/g, " ");
        if (!keeps && (!line.length || line.at(-1)!.text.endsWith(" "))) words = words.replace(/^ /, "");
        if (words) line.push({ text: words, look });
      });
    }
    for (const line of lines) while (line.length && !/^pre/.test(line.at(-1)!.look.space)) {
      const last = line.at(-1)!;
      last.text = last.text.replace(/ +$/, "");
      if (last.text) break;
      line.pop();
    }
    return lines;
  }
  /** The look of a run, where it is not that of the whole text. */
  function runOf({ text, look }: { text: string; look: Look }, base: Look): Run {
    const run: Run = { text: literal(text) };
    if (look.size !== base.size) run.size = look.size;
    if (look.color !== base.color) run.color = look.color;
    if (look.font !== base.font) run.font = look.font;
    if (look.bold) run.bold = true;
    if (look.italic) run.italic = true;
    if (look.underline) run.underline = true;
    if (look.strike) run.strike = true;
    if (look.highlight) run.highlight = look.highlight;
    if (look.position) run.position = look.position;
    if (look.spacing) run.letter_spacing = look.spacing;
    if (look.link) run.link = look.link;
    return run;
  }
  function runsOf(line: { text: string; look: Look }[], base: Look): Run[] {
    const runs: Run[] = [];
    for (const part of line) {
      const { text, ...run } = runOf(part, base), last = runs.at(-1);
      if (last) { const { text: before, ...look } = last; if (JSON.stringify(look) === JSON.stringify(run)) { last.text = before + text; continue; } }
      runs.push({ text, ...run });
    }
    return runs.length ? runs : [{ text: "" }];
  }
  function textOf(pieces: Piece[], look: Look): Item | null {
    const lines = linesOf(pieces);
    // The last <br> of a block only ends its line.
    if (lines.length > 1 && !lines.at(-1)!.length) lines.pop();
    if (!lines.some((line) => line.length)) return pieces.includes("break") ? { el: { type: "text", text: " ", font_size: look.size, line_height: look.high }, before: 0, after: 0, wide: 0 } : null;
    const el: El = { type: "text", ...(look.font !== "Helvetica" && { font: look.font }), font_size: look.size, color: look.color, line_height: look.high, ...(look.align !== "left" && { align: look.align }), paragraphs: lines.map((line) => ({ runs: runsOf(line, look) })) };
    if (look.space === "nowrap") el.wrap = false;
    return { el, before: 0, after: 0, lead: Math.max(0, ((look.high - (HIGH[look.font] ?? 1.2)) * look.size) / 2), wide: Math.max(...lines.map((line) => line.reduce((sum, { text, look }) => sum + wideOf(text, look.size, look.bold, look.font), 0))) };
  }

  /* Blocks */

  /** Puts elements below each other. Of two spaces that meet, the larger one counts, as in a browser. */
  function place(items: Item[], first = true): El[] {
    let after = 0, foot = 0;
    return items.map(({ el, before, after: next, breaks, lead = 0 }, i) => {
      const y = round((i ? Math.max(after, before) : first ? before : 0) + foot + lead);
      [after, foot] = [next, lead];
      return { ...el, ...(y > 0 && { y }), ...(breaks && i > 0 && { new_page: true }) };
    });
  }
  const isPicture = (tag: Tag) => tag.tag === "img" || tag.tag === "svg" || tag.tag === "picture";

  function flow(nodes: Node[], look: Look, width: number): Item[] {
    const items: Item[] = [];
    let pieces: Piece[] = [], breaks = false;
    const push = (list: Item[]) => { if (breaks && list.length) { list[0].breaks = true; breaks = false; } items.push(...list); };
    const flush = () => { const item = textOf(pieces, look); pieces = []; if (item) push([item]); };
    const walk = (nodes: Node[], now: Look) => {
      for (const node of nodes) {
        if (!isTag(node)) { pieces.push({ text: node, look: now }); continue; }
        const { tag } = node;
        if (tag === "br") { pieces.push("break"); continue; }
        if (QUIET.has(tag)) continue;
        const style = styleOf(node, now);
        if (style.display === "none" || style.visibility === "hidden" || "hidden" in node.attributes) continue;
        if (LEFT_OUT[tag]) { tell(`${LEFT_OUT[tag]} (<${tag}>) does not print, so it is left out.`, node.line); continue; }
        if (isWords(node, style) && !isPicture(node)) {
          if (tag === "q") pieces.push({ text: "“", look: now });
          walk(node.children, lookOf(node, style, now, false));
          if (tag === "q") pieces.push({ text: "”", look: now });
          continue;
        }
        if (isPicture(node) && pieces.some((piece) => piece !== "break" && piece.text.trim())) tell("A picture between words stands on a line of its own.", node.line);
        flush();
        if (/^(?:page|always|left|right)$/.test(style["break-before"] ?? style["page-break-before"] ?? "")) breaks = true;
        push(block(node, style, now, width));
        if (/^(?:page|always|left|right)$/.test(style["break-after"] ?? style["page-break-after"] ?? "")) breaks = true;
      }
    };
    walk(nodes, look);
    flush();
    return items;
  }

  function block(tag: Tag, style: Style, up: Look, width: number, fixed?: number): Item[] {
    const look = lookOf(tag, style, up, true), name = tag.tag;
    const side = (kind: string) => SIDES.map((one) => Math.max(kind === "margin" ? -1e3 : 0, lengthOf(style[`${kind}-${one}`], look.size, rootSize, width) ?? 0));
    const [mt, mr, mb, ml] = side("margin").map((one) => Math.max(0, one)), pad = side("padding"), auto = [style["margin-left"], style["margin-right"]].map((one) => one === "auto");
    const lines = SIDES.map((one) => lineAt(style, one, look)), thick = lines.map((one) => one?.wide ?? 0), paint = colorOf(style["background-color"], look.color, up.paper) ?? "";
    const isRoot = !tag.parent, room = width - ml - mr;
    if (isRoot) pad.fill(0);
    if (name === "hr") {
      const line = lines[0] ?? lines[2] ?? { wide: 0.75, color: paint || "#808080" }, high = lengthOf(style.height, look.size, rootSize);
      const none = style["border-top"] !== undefined && !lines[0] && !lines[2] && !paint;
      return none ? [] : [{ el: { type: "line", stroke: line.color, stroke_width: high && paint ? round(high) : line.wide }, before: mt, after: mb, wide: 0 }];
    }
    if (isPicture(tag)) return picture(tag, style, look, room).map((item) => ({ ...item, before: mt, after: mb }));

    /* How wide it is */
    const most = lengthOf(style["max-width"], look.size, rootSize, width), wish = fixed ?? lengthOf(style.width, look.size, rootSize, width);
    const whole = style["box-sizing"] === "border-box" || fixed !== undefined || /%$/.test(style.width ?? "") ? 0 : pad[1] + pad[3] + thick[1] + thick[3];
    let own = Math.min(room, wish === undefined ? room : wish + whole, most === undefined ? room : most + whole);
    if (name === "table") {
      const items = table(tag, style, look, up.paper, wish === undefined ? null : own, own);
      if (!items.length) return [];
      const wide = items.at(-1)!.el.w as number | undefined, x = wide !== undefined && wide < width - 0.5 ? (auto[0] && auto[1] ? (width - wide) / 2 : auto[0] ? width - wide : ml) : ml;
      if (x > 0.5) for (const item of items) { item.el.x = round(x); item.el[item.el.type === "text" ? "max_width" : "w"] ??= round(wide!); }
      items[0].before = Math.max(items[0].before, mt); items.at(-1)!.after = mb;
      return items;
    }
    const edges = pad[1] + pad[3], left = own - thick[1] - thick[3] - 4;
    if (left < 0) { if (tag.children.length) tell("A part without any width is left out.", tag.line); return []; }
    if (edges > left) { pad[1] *= left / edges; pad[3] *= left / edges; }
    const deep = Math.max(1, own - pad[1] - pad[3] - thick[1] - thick[3]);

    /* What is in it */
    const display = style.display ?? "", gap = lengthOf(style["column-gap"] ?? (style.gap ?? style["grid-gap"])?.split(/\s+/).at(-1), look.size, rootSize, width) ?? 0, below = lengthOf(style["row-gap"] ?? (style.gap ?? style["grid-gap"])?.split(/\s+/)[0], look.size, rootSize, width) ?? 0;
    let kids: Item[];
    if (/flex$/.test(display) && !/^column/.test(style["flex-direction"] ?? "")) kids = flex(tag, style, look, deep, gap, below);
    else if (/grid$/.test(display) && style["grid-template-columns"]) kids = grid(tag, style, look, deep, gap, below);
    else if (name === "ul" || name === "ol" || name === "menu") kids = list(tag, look, deep, pad);
    else {
      kids = flow(tag.children, look, deep);
      if (/flex$|grid$/.test(display) && below) kids.forEach((item, i) => { if (i) item.before += below; });
    }
    if (/^h[1-6]$/.test(name) && kids.length) kids.at(-1)!.el.with_next = true;
    const high = lengthOf(style.height, look.size, rootSize) ?? 0;
    const hasBox = !!paint && !isRoot || lines.some(Boolean);
    if (!kids.length) {
      // An empty block with a height is a space, and one with a colour a bar.
      const tall = Math.max(high, pad[0] + pad[2]);
      if (!tall && !lines.some(Boolean)) return [];
      if (!hasBox) return [{ el: { type: "text", text: " ", font_size: 1, line_height: Math.max(tall, 4.01) }, before: mt, after: mb, wide: 0 }];
      if (!lines.some(Boolean) || tall) return [{ el: { type: "group", ...(ml && { x: round(ml) }), w: round(own), h: round(tall), elements: [{ type: "rect", x: 0, y: 0, w: round(own), h: round(tall), fill: paint || "none", ...(lines[0] && { stroke: lines[0].color, stroke_width: lines[0].wide }) }] }, before: mt, after: mb, wide: 0 }];
    }
    if (high && hasBox) tell(`The style "height" of a box with words has no effect: the box is as high as its words.`, tag.line);
    const keep = /avoid/.test(style["break-inside"] ?? style["page-break-inside"] ?? ""), wide = Math.max(0, ...kids.map((item) => item.wide)) + pad[1] + pad[3] + thick[1] + thick[3];
    const moved = own < width - 0.5 || ml > 0.5 || pad.some((one) => one > 0);
    if (!hasBox && !keep && !moved) {
      if (kids.length) { kids[0].before = Math.max(kids[0].before, mt); kids.at(-1)!.after = Math.max(kids.at(-1)!.after, mb); }
      return kids;
    }
    const spare = width - own, x = auto[0] && auto[1] ? spare / 2 : auto[0] ? spare - mr : ml;
    pad[2] += kids.at(-1)?.lead ?? 0;
    const at = { ...(x > 0.5 && { x: round(x) }), ...((x > 0.5 || own < width - 0.5) && { w: round(own) }) }, space = pad.map(round), radius = lengthOf(style["border-radius"]?.split(/[\s/]/)[0], look.size, rootSize, Math.min(own, 200));
    const even = lines.every((one) => one && one.color === lines[0]!.color && one.wide === lines[0]!.wide);
    // Without padding, the space of the first and last part goes outside, as in a browser.
    const [before, after] = !hasBox ? [pad[0] ? mt : Math.max(mt, kids[0]?.before ?? 0), pad[2] ? mb : Math.max(mb, kids.at(-1)?.after ?? 0)] : [mt, mb];
    const box: El = { type: "stack", ...at, ...(keep && { keep: true }), elements: place(kids, hasBox || pad[0] > 0) };
    if (space.some(Boolean)) box.padding = space;
    if (paint && !isRoot) box.fill = paint;
    if (radius && hasBox) box.radius = round(radius);
    if (even) { box.stroke = lines[0]!.color; box.stroke_width = lines[0]!.wide; box.padding = space.map((one, i) => round(one + thick[i])); }
    if (even || !lines.some(Boolean)) return [{ el: box, before, after, wide }];

    /* Lines on some sides only: above and below as lines, left and right as a box behind the box. */
    let inner: El = box;
    if (lines[1] || lines[3]) {
      const color = (lines[3] ?? lines[1])!.color, letters = textOfAll(tag).length;
      // Boxes beside each other are equally high, but stay on one page. A long text gets a box behind its box, which can go on.
      if (letters * look.size * look.size * look.high * 0.55 / deep < 300) {
        const bar = (line: typeof lines[number], w: number) => (line ? [{ type: "stack", w, fill: line.color, elements: [{ type: "text", text: "\u00a0", font_size: 1 }] }] : []);
        inner = { type: "row", ...at, elements: [...bar(lines[3], thick[3]), { ...box, x: undefined, w: undefined, keep: undefined }, ...bar(lines[1], thick[1])] };
      } else
      inner = { type: "stack", fill: color, padding: [0, thick[1], 0, thick[3]], ...at, ...(keep && { keep: true }), elements: [{ ...box, x: undefined, w: undefined, keep: undefined, fill: paint || up.paper }] };
    }
    if (!lines[0] && !lines[2]) return [{ el: inner, before, after, wide }];
    const line = (one: { wide: number; color: string }): El => ({ type: "line", stroke: one.color, stroke_width: one.wide });
    const parts = [...(lines[0] ? [line(lines[0])] : []), { ...inner, x: undefined, w: undefined, keep: undefined }, ...(lines[2] ? [line(lines[2])] : [])];
    return [{ el: { type: "stack", ...at, ...(keep && { keep: true }), elements: parts }, before, after, wide }];
  }

  const textOfAll = (tag: Tag): string => tag.children.map((one) => (isTag(one) ? textOfAll(one) : one)).join("");

  function picture(tag: Tag, style: Style, look: Look, room: number): Item[] {
    let src = tag.attributes.src ?? "", natural: { w: number; h: number } | undefined;
    if (tag.tag === "picture") { const img = tag.children.find((one) => isTag(one) && one.tag === "img") as Tag | undefined; return img ? picture(img, styleOf(img, look), look, room) : []; }
    if (tag.tag === "svg") {
      const drawing = drawingOf(tag.source!, look.color, (what) => tell(`A part of a drawing is left out: ${what}.`, tag.line));
      if (!drawing) return [];
      natural = drawing;
      src = `data:image/svg+xml;base64,${base64(drawing.text)}`;
    } else if (!src) return [];
    else if (/^(?:https?:)?\/\//i.test(src)) { tell(`The picture ${src} is on the internet, so it is left out. Save it next to the page and use its file name.`, tag.line); return []; }
    else { if (!src.startsWith("data:")) src = src.replace(/^\.\//, "").replace(/[?#].*$/, ""); natural = sizeOf?.(src); }
    const ratio = natural && natural.w > 0 ? natural.h / natural.w : undefined;
    const high = lengthOf(style.height, look.size, rootSize), most = lengthOf(style["max-width"], look.size, rootSize, room) ?? room, tallest = lengthOf(style["max-height"], look.size, rootSize);
    let w = lengthOf(style.width, look.size, rootSize, room), h = high;
    if (w === undefined) w = h !== undefined && ratio ? h / ratio : natural ? natural.w * 0.75 : undefined;
    if (w === undefined) { if (tag.attributes.src) tell(`The picture ${src.slice(0, 60)} has no width, so it is as wide as the text. Give it one, such as width="200".`, tag.line); w = room; }
    const limit = Math.min(most, room);
    if (w > limit) { if (h !== undefined && style["object-fit"] === undefined) h *= limit / w; w = limit; }
    h ??= ratio ? w * ratio : undefined;
    if (tallest !== undefined && h && h > tallest) { w *= tallest / h; h = tallest; }
    const auto = style["margin-left"] === "auto", x = (auto && style["margin-right"] === "auto") || look.align === "center" ? (room - w) / 2 : auto || look.align === "right" ? room - w : lengthOf(style["margin-left"], look.size, rootSize) ?? 0;
    const fit = /^(?:contain|cover)$/.test(style["object-fit"] ?? "") ? style["object-fit"] : "fill";
    return [{ el: { type: "image", src: placeholders || src.startsWith("data:") ? src : literal(src), ...(x > 0.5 && { x: round(x) }), w: round(w), ...(h && { h: round(h) }), fit }, before: 0, after: 0, wide: w }];
  }

  /* Lists */

  const letter = (n: number): string => (n > 26 ? letter(Math.floor((n - 1) / 26)) : "") + String.fromCharCode(97 + ((n - 1) % 26));
  function roman(n: number): string { let out = ""; for (const [value, sign] of [[1000, "m"], [900, "cm"], [500, "d"], [400, "cd"], [100, "c"], [90, "xc"], [50, "l"], [40, "xl"], [10, "x"], [9, "ix"], [5, "v"], [4, "iv"], [1, "i"]] as const) while (n >= value) { out += sign; n -= value; } return out; }
  function markOf(kind: string, n: number): string {
    if (/^(?:disc|circle|square)$/.test(kind)) return kind === "disc" ? "•" : kind === "circle" ? "–" : "·";
    const text = /alpha|latin/.test(kind) ? letter(n) : /roman/.test(kind) ? roman(n) : String(n);
    return `${/^upper/.test(kind) ? text.toUpperCase() : text}.`;
  }
  /** The marks stand in the space on the left of the list, so that space becomes a column of its own. */
  function list(tag: Tag, look: Look, width: number, pad: number[]): Item[] {
    const kind = { a: "lower-alpha", A: "upper-alpha", i: "lower-roman", I: "upper-roman" }[tag.attributes.type] ?? look.bullet, items: Item[] = [];
    const left = Math.min(pad[3], 24), away = kind === "none" ? 0 : left;
    pad[3] -= away;
    let n = Number(tag.attributes.start ?? 1) || 1;
    for (const node of tag.children) {
      if (!isTag(node)) { if (node.trim()) items.push(...flow([node], look, width)); continue; }
      const style = styleOf(node, look);
      if (node.tag !== "li") { items.push(...flow([node], look, width)); continue; }
      if (style.display === "none") continue;
      const own = lookOf(node, style, look, true), mark = own.bullet !== look.bullet ? own.bullet : kind;
      n = Number(node.attributes.value) || n;
      const inner = block(node, style, look, width);
      if (mark === "none" || !away) { items.push(...inner); n += 1; continue; }
      const [first] = inner, before = first?.before ?? 0, after = inner.at(-1)?.after ?? 0;
      if (first) first.before = 0;
      const sign = textOf([{ text: markOf(mark, n), look: { ...own, align: "left", bold: false, italic: false } }], own)!;
      items.push({ ...besides([{ items: [sign], w: away }, { items: inner, w: width }], 0, undefined), before, after, wide: away + Math.max(0, ...inner.map((item) => item.wide)) });
      n += 1;
    }
    return items;
  }

  /* Beside each other */

  type Cell = { items: Item[]; w: number; align?: string };
  const besides = (cells: Cell[], gap: number, align: string | undefined): Item => ({
    el: { type: "row", ...(gap && { gap: round(gap) }), ...(/center/.test(align ?? "") ? { align: "middle" } : /end/.test(align ?? "") ? { align: "bottom" } : {}), elements: cells.map(({ items, w }) => ({ type: "stack", w: Math.max(1, round(w)), ...(items.at(-1)?.lead && { padding: [0, 0, round(items.at(-1)!.lead!), 0] }), elements: items.length ? place(items) : [{ type: "text", text: " ", font_size: 1 }] })) },
    before: 0, after: 0, wide: cells.reduce((sum, one) => sum + one.w, 0),
  });
  const partsOf = (tag: Tag, look: Look) => tag.children.flatMap((node): { tag: Tag; style: Style }[] => {
    if (!isTag(node)) return node.trim() ? [{ tag: { tag: "div", attributes: {}, children: [node], parent: tag, line: tag.line, deep: 0 }, style: {} }] : [];
    if (QUIET.has(node.tag)) return [];
    const style = styleOf(node, look);
    return style.display === "none" ? [] : [{ tag: node, style: INLINE.has(node.tag) || /^inline/.test(style.display ?? "") ? { ...style, display: "block" } : style }];
  });
  const partIn = (one: { tag: Tag; style: Style }, look: Look, w: number) => (LEFT_OUT[one.tag.tag] ? flow([one.tag], look, w) : block(one.tag, one.style, look, w, w));

  function flex(tag: Tag, style: Style, look: Look, width: number, gap: number, below: number): Item[] {
    const parts = partsOf(tag, look), spread = style["justify-content"] ?? "";
    if (!parts.length) return [];
    const wishes = parts.map((one) => {
      const [, grown, , basis] = /^([\d.]+)(?:\s+([\d.]+))?(?:\s+(\S+))?$/.exec(one.style.flex ?? "") ?? [];
      const grow = Number(one.style["flex-grow"] ?? grown ?? (one.style.flex === "auto" ? 1 : 0)), size = one.style["flex-basis"] ?? basis;
      const wide = (size && size !== "auto" ? lengthOf(size, look.size, rootSize, width) : undefined) || lengthOf(one.style.width, look.size, rootSize, width);
      if (wide !== undefined) return { grow, wide };
      if (grow) return { grow, wide: 0 };
      const { wide: natural } = block(one.tag, { ...one.style }, look, width).reduce((most, item) => (item.wide > most.wide ? item : most), { wide: 0 });
      // The words are measured by rule of thumb here, so they get a little more.
      return { grow, wide: Math.min(width, natural * 1.06 + 2) };
    });
    // Parts that do not fit go into the next line, when the page wants that.
    const lines: number[][] = [[]];
    let used = 0;
    parts.forEach((_, i) => {
      const { wide } = wishes[i];
      if (/^wrap/.test(style["flex-wrap"] ?? "") && lines.at(-1)!.length && used + gap + wide > width + 1) { lines.push([]); used = 0; }
      used += wide + (lines.at(-1)!.length ? gap : 0);
      lines.at(-1)!.push(i);
    });
    return lines.map((line, n): Item => {
      const room = width - gap * (line.length - 1), sum = line.reduce((all, i) => all + wishes[i].wide, 0), grow = line.reduce((all, i) => all + wishes[i].grow, 0), spare = Math.max(0, room - sum), last = line.length - 1;
      const between = /space|between/.test(spread) && line.length > 1, cells = line.map((i, at): Cell => {
        const { wide, grow: own } = wishes[i];
        const w = sum > room ? (wide / sum) * room : grow ? wide + (own / grow) * spare : between ? wide + spare / line.length : wide;
        const align = between && !grow ? (at === last ? "right" : at ? "center" : look.align) : look.align;
        return { items: partIn(parts[i], { ...look, align }, w), w };
      });
      if (!grow && !between && spare > 1) {
        const empty = { items: [], w: /center/.test(spread) ? Math.max(1, spare / 2 - gap) : Math.max(1, spare - gap) };
        if (/center|end|right/.test(spread)) cells.unshift(empty);
      }
      return { ...besides(cells, gap, style["align-items"]), before: n ? below : 0 };
    });
  }
  function grid(tag: Tag, style: Style, look: Look, width: number, gap: number, below: number): Item[] {
    const text = style["grid-template-columns"].replace(/repeat\(\s*(\d+)\s*,\s*((?:[^()]|\([^()]*\))+)\)/g, (_, n, one) => `${one} `.repeat(Number(n))).replace(/minmax\([^,]+,\s*([^)]+)\)/g, "$1");
    const tracks = split(text, /\s/), room = width - gap * (tracks.length - 1);
    if (/repeat\(/.test(text)) { tell(`"grid-template-columns: ${style["grid-template-columns"]}" is not known here. Write how many columns there are, such as repeat(3, 1fr).`, tag.line); return flow(tag.children, look, width); }
    const shares = tracks.map((one) => (one.endsWith("fr") ? parseFloat(one) : 0)), sizes = tracks.map((one) => (one.endsWith("fr") ? 0 : lengthOf(one, look.size, rootSize, width)));
    const all = sizes.map((one, i) => { if (one !== undefined) return one; shares[i] = 1; return 0; }), rest = Math.max(0, room - all.reduce((a, b) => a + b, 0)), sum = shares.reduce((a, b) => a + b, 0);
    const wide = all.map((one, i) => one + (sum ? (shares[i] / sum) * rest : 0)), parts = partsOf(tag, look), items: Item[] = [];
    for (let i = 0; i < parts.length; i += wide.length) items.push({ ...besides(wide.map((w, k) => ({ w, items: parts[i + k] ? partIn(parts[i + k], look, w) : [] })), gap, style["align-items"]), before: i ? below : 0 });
    return items;
  }

  /* Tables */

  type Place = { tag: Tag; style: Style; look: Look; span: number; head: boolean; fill: string; empty?: boolean };
  function table(tag: Tag, style: Style, look: Look, under: string, wanted: number | null, room: number): Item[] {
    const rows: { cells: Place[]; head: boolean; keep: boolean; line: ReturnType<typeof lineAt> }[] = [], captions: ((width: number) => Item[])[] = [], sizes: (string | undefined)[] = [];
    const held: number[] = [];
    const readRows = (up: Tag, at: Look, head: boolean) => {
      for (const node of up.children) {
        if (!isTag(node)) continue;
        const own = styleOf(node, at);
        if (own.display === "none") continue;
        if (node.tag === "caption") captions.push((width) => block(node, own, at, width));
        else if (node.tag === "colgroup") for (const col of node.children) { if (isTag(col)) sizes.push(...Array(Number(col.attributes.span) || 1).fill(styleOf(col, at).width)); }
        else if (/^(?:thead|tbody|tfoot)$/.test(node.tag)) readRows(node, lookOf(node, own, at, true), node.tag === "thead");
        else if (node.tag === "tr") {
          const line = lookOf(node, own, at, true), cells: Place[] = [], paint = colorOf(own["background-color"], line.color, at.paper) || (at.paper !== under ? at.paper : "");
          let col = 0;
          const skip = () => { while (held[col] > 0) { held[col] -= 1; cells.push({ tag: node, style: {}, look: line, span: 1, head: false, fill: paint, empty: true }); col += 1; } };
          for (const cell of node.children) {
            if (!isTag(cell) || !/^t[dh]$/.test(cell.tag)) continue;
            skip();
            const kind = styleOf(cell, line);
            if (kind.display === "none") continue;
            const span = Math.max(1, Math.min(100, Number(cell.attributes.colspan) || 1)), down = Number(cell.attributes.rowspan) || 1;
            if (down > 1) { tell("A cell over several rows (rowspan) prints in its first row, and the ones below stay empty.", cell.line); for (let i = 0; i < span; i += 1) held[col + i] = down - 1; }
            cells.push({ tag: cell, style: kind, look: lookOf(cell, kind, line, true), span, head: cell.tag === "th", fill: colorOf(kind["background-color"], line.color, line.paper) || paint });
            col += span;
          }
          skip();
          if (cells.length) rows.push({ cells, head: head || cells.every((one) => one.head), keep: false, line: lineAt(own, "bottom", line) ?? lineAt(own, "top", line) });
        }
      }
    };
    readRows(tag, look, false);
    if (!rows.length) return captions.flatMap((one) => one(room));
    const count = Math.max(...rows.map(({ cells }) => cells.reduce((sum, one) => sum + one.span, 0)));
    const padOf = ({ style: own, look: at }: Place, side: string) => lengthOf(own[`padding-${side}`] ?? (tag.attributes.cellpadding ? `${tag.attributes.cellpadding}px` : "1px"), at.size, rootSize, room) ?? 0;
    const all = rows.flatMap((row) => row.cells.filter((one) => !one.empty)), some = all.find((one) => !one.head) ?? all[0], pad = round(Math.max(padOf(some, "left"), padOf(some, "right")));

    /* What stands in the cells, and how wide that is */
    const least = Array<number>(count).fill(0), most = Array<number>(count).fill(0);
    let rich = false;
    const lines = new Map<Place, { text: string; look: Look }[][]>();
    for (const row of rows) {
      let col = 0;
      for (const cell of row.cells) {
        const at = col;
        col += cell.span;
        if (cell.empty) continue;
        const pieces = wordsIn(cell.tag.children, cell.look);
        if (!pieces) { rich = true; continue; }
        const text = linesOf(pieces);
        while (text.length > 1 && !text.at(-1)!.length) text.pop();
        lines.set(cell, text);
        if (cell.span > 1) continue;
        const extra = padOf(cell, "left") + padOf(cell, "right") + 2;
        for (const line of text) {
          most[at] = Math.max(most[at], extra + line.reduce((sum, one) => sum + wideOf(one.text, one.look.size, one.look.bold, one.look.font), 0) * 1.04);
          for (const { text, look } of line) for (const word of look.space === "nowrap" ? [text] : text.split(/[\s-]+/)) least[at] = Math.max(least[at], extra + wideOf(word, look.size, look.bold, look.font) * 1.04);
        }
        const wish = cell.style.width;
        if (wish && !sizes[at]) sizes[at] = wish;
      }
    }
    const set = Array.from({ length: count }, (_, i) => { const wish = lengthOf(sizes[i], look.size, rootSize, wanted ?? room); return wish === undefined ? undefined : Math.max(wish, 1); });
    if (rich) for (let i = 0; i < count; i += 1) { most[i] = Math.max(most[i], room / count); least[i] = Math.max(least[i], 40); }
    const total = most.reduce((sum, one, i) => sum + (set[i] ?? one), 0), width = Math.min(room, wanted ?? (rich ? room : total));
    let wide: number[];
    const fixed = set.reduce<number>((sum, one) => sum + (one ?? 0), 0), open = set.map((one, i) => (one === undefined ? i : -1)).filter((i) => i >= 0);
    if (!open.length || fixed >= width) wide = most.map((one, i) => ((set[i] ?? one) / total) * width);
    else {
      // First every column gets its longest word, then the rest goes to those with more words.
      const free = width - fixed, low = open.reduce((sum, i) => sum + least[i], 0), full = open.reduce((sum, i) => sum + most[i], 0);
      wide = set.map((one, i) => one ?? (full <= free ? most[i] * (free / full) : low >= free ? least[i] * (free / low) : least[i] + (full > low ? (most[i] - least[i]) / (full - low) : 0) * (free - low)));
    }
    wide = wide.map(round);
    const sum = round(wide.reduce((a, b) => a + b, 0)), before = captions.flatMap((one) => one(sum));

    if (rich) {
      // Whole blocks in cells: every row becomes blocks beside each other. It does not know the lines of a table.
      if (all.some((cell) => lineAt(cell.style, "bottom", cell.look))) tell("The lines of a table with pictures, lists or tables in its cells are left out.", tag.line);
      return [...before, ...rows.map(({ cells }): Item => {
        let col = 0;
        return besides(cells.map((cell): Cell => {
          const w = wide.slice(col, col += cell.span).reduce((a, b) => a + b, 0);
          return { w, items: cell.empty ? [] : block({ ...cell.tag, tag: "div" }, { ...cell.style, ...(cell.fill && { "background-color": cell.fill }), ...Object.fromEntries(SIDES.map((side) => [`padding-${side}`, `${padOf(cell, side)}pt`])) }, cell.look, w, w) };
        }), 0, some.style["vertical-align"] === "middle" ? "center" : undefined);
      })];
    }

    /* A table of the engine: it goes on over the pages with its header */
    const base = some.look, aligns = Array<string>(count).fill("left");
    const alignOf = (cell: Place) => cell.look.align;
    for (let i = 0; i < count; i += 1) {
      const votes = new Map<string, number>();
      for (const row of rows) { let col = 0; for (const cell of row.cells) { if (col === i && cell.span === 1 && !cell.head && !cell.empty) votes.set(alignOf(cell), (votes.get(alignOf(cell)) ?? 0) + 1); col += cell.span; } }
      aligns[i] = [...votes].sort((a, b) => b[1] - a[1])[0]?.[0] ?? "left";
    }
    const written = ({ cells }: (typeof rows)[number], head: boolean) => {
      let col = 0;
      return cells.map((cell) => {
        const at = col;
        col += cell.span;
        const parts = (lines.get(cell) ?? [[]]).flatMap((line, i) => (i && line.length ? [{ text: "\n", look: cell.look }, ...line] : i ? [{ text: "\n", look: cell.look }] : line)), runs = runsOf(parts, base);
        const [one] = runs, simple = runs.length === 1 && Object.keys(one).every((key) => key === "text" || key === "bold" || key === "italic" || key === "color");
        const out: Record<string, unknown> = simple ? { ...one } : { runs };
        if (cell.span > 1) out.span = cell.span;
        if (!head && cell.fill && cell.fill !== under) out.fill = cell.fill;
        if (!cell.empty && alignOf(cell) !== aligns[at]) out.align = alignOf(cell);
        return Object.keys(out).length === 1 && simple ? out.text : out;
      });
    };
    const top = rows[0], topCells = written(top, true), first = top.cells[0];
    const oneLook = top.cells.every((cell) => cell.fill === first.fill && cell.look.color === first.look.color && cell.span === 1 && (lines.get(cell)?.length ?? 1) === 1 && lines.get(cell)!.every((line) => line.every((part) => part.look.size === first.look.size && part.look.bold && !part.look.link)));
    const header = top.head && rows.length > 1 && oneLook, body = header ? rows.slice(1) : rows;
    const tall = (cell: Place) => cell.look.size * cell.look.high + padOf(cell, "top") + padOf(cell, "bottom");
    const inner = body.flatMap((row) => row.cells).find((cell) => lineAt(cell.style, "bottom", cell.look) ?? lineAt(cell.style, "top", cell.look));
    const rule = (inner && (lineAt(inner.style, "bottom", inner.look) ?? lineAt(inner.style, "top", inner.look))) || body.find((row) => row.line)?.line || (Number(tag.attributes.border) ? { color: "#808080" } : null);
    const between = body.flatMap((row) => row.cells).map((cell) => lineAt(cell.style, "right", cell.look) ?? lineAt(cell.style, "left", cell.look)).find(Boolean) ?? (Number(tag.attributes.border) ? { color: "#808080" } : null);
    const el: El = {
      type: "table", w: sum, font_size: base.size, color: base.color, ...(base.font !== "Helvetica" && { font: base.font }),
      cell_padding: pad, row_height: round(Math.max(...body[0].cells.filter((one) => !one.empty).map(tall), 1)), border: !!lineAt(style, "top", look) || !!between, rule_color: rule?.color ?? lineAt(style, "top", look)?.color ?? "none", ...(between && { column_rules: between.color }),
      ...(header ? { header_height: round(Math.max(...top.cells.map(tall))), header_fill: first.fill || "none", header_color: first.look.color } : { header: false }),
      columns: wide.map((width, i) => ({ label: header ? String(typeof topCells[i] === "string" ? topCells[i] : textIn(topCells[i])) : "", width, align: aligns[i] })),
      rows: body.map((row) => written(row, false)),
    };
    return [...before, { el, before: 0, after: 0, wide: sum }];
  }
  const textIn = (cell: unknown): string => { const { text, runs } = (cell ?? {}) as { text?: string; runs?: Run[] }; return text ?? runs?.map((run) => run.text).join("") ?? ""; };
  /** The words of a cell with the blocks in it as lines. `null` when something in it is more than words. */
  function wordsIn(nodes: Node[], look: Look): Piece[] | null {
    const pieces: Piece[] = [];
    for (const node of nodes) {
      if (!isTag(node)) { pieces.push({ text: node, look }); continue; }
      if (node.tag === "br") { pieces.push("break"); continue; }
      if (QUIET.has(node.tag)) continue;
      const style = styleOf(node, look);
      if (style.display === "none") continue;
      if (LEFT_OUT[node.tag]) { flow([node], look, 100); continue; }
      const words = isWords(node, style) && !isPicture(node);
      if (!words && (isPicture(node) || /^(?:table|ul|ol|dl|hr|pre|h[1-6])$/.test(node.tag) || /flex|grid/.test(style.display ?? "") || style["background-color"] || SIDES.some((side) => lineAt(style, side, look)))) return null;
      const inner = wordsIn(node.children, lookOf(node, style, look, !words));
      if (!inner) return null;
      if (!words && pieces.some((piece) => piece !== "break" && piece.text.trim()) && pieces.at(-1) !== "break") pieces.push("break");
      pieces.push(...inner);
      if (!words) pieces.push("break");
    }
    while (pieces.at(-1) === "break") pieces.pop();
    return pieces;
  }

  /* The page */

  const start: Look = { size: 12, color: "#000000", font: "Helvetica", bold: false, italic: false, high: 1.2, align: "left", spacing: 0, letters: "", space: "", bullet: "disc", underline: false, strike: false, highlight: "", position: "", link: "", paper: "#ffffff", vars: {} };
    const top = styleOf({ ...root, tag: "html" }, start), first = lookOf({ ...root, tag: "html" }, top, start, true);
  rootSize = first.size;
  const bodyTag: Tag = { ...root, tag: "body" };
  for (const child of root.children) if (isTag(child)) child.parent = root;
  root.tag = "body";
  const body = styleOf(bodyTag, first);
  for (const side of SIDES) { delete body[`margin-${side}`]; delete body[`border-${side}`]; }
  const paper = colorOf(body["background-color"] ?? top["background-color"], "#000000");
  const items = block(bodyTag, { ...body, width: "", "max-width": "" }, first, inside);
  const corners: El[] = [];
  for (const [name, style] of Object.entries(sheet.corners)) {
    const [, edge, side] = /^(top|bottom)-(left|center|right)$/.exec(name) ?? [];
    if (!style.content || /^(?:none|normal|"")$/.test(style.content)) continue;
    if (!edge) { tell(`"@${name}" is left out. There are @top-left, @top-center, @top-right and the same for bottom.`); continue; }
    const text = [...style.content.matchAll(/"([^"]*)"|'([^']*)'|counter\(\s*(pages?)\s*\)|(\S+)/g)].map(([, one, two, page, other]) => { if (other) tell(`"${other}" in "content" is left out.`); return page ? `{{${page}}}` : literal(decode(one ?? two ?? "").replace(/\\a\s?/gi, " ").replace(/\\([\da-f]{2,6})\s?/gi, (_, hex) => String.fromCodePoint(parseInt(hex, 16)))); }).join("");
    const look = lookOf(bodyTag, style, { ...first, size: 9 }, true);
    corners.push({ type: "text", x: margins.left, y: round(Math.max(2, edge === "top" ? margins.top / 2 - look.size * 0.6 : h - margins.bottom / 2 - look.size * 0.6)), max_width: inside, align: side, font_size: look.size, color: look.color, ...(look.font !== "Helvetica" && { font: look.font }), paragraphs: [{ runs: [{ text, ...(look.bold && { bold: true }), ...(look.italic && { italic: true }) }] }] });
  }
  const strip = <T>(one: T): T => (Array.isArray(one) ? one.map(strip) : one && typeof one === "object" ? Object.fromEntries(Object.entries(one).filter(([, value]) => value !== undefined).map(([key, value]) => [key, strip(value)])) : one) as T;
  const template = strip({
    version: 1, kind: "template", ...(fontFiles.length && { font_files: fontFiles }), ...(corners.length && { every_page: { elements: corners } }),
    pages: [{ size: [round(w), round(h)], margins, ...(paper && paper !== "#ffffff" && { fill: paper }), elements: items.length ? [{ type: "stack", elements: place(items, false) }] : [] }],
  });
  if (!items.length) tell("There is nothing on the page that prints.");
  return { template, notes: [...told.values()].sort((a, b) => (a.line ?? 0) - (b.line ?? 0)) };
}

function base64(text: string): string {
  let out = "";
  for (const byte of new TextEncoder().encode(text)) out += String.fromCharCode(byte);
  return btoa(out);
}
