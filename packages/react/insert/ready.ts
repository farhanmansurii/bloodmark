/**
 * Blocks that are ready to use. Each one draws itself from its data into its box, in the look of the document.
 * Sizes follow the letters (`look.size`), so a block grows with its words. A text begins at the top of its capitals.
 */

import type { Element } from "@bloodmark/editor";
import type { Block, Box, Data, Field, Look } from "../blocks.ts";
import { between, round } from "../geometry.ts";
import { iconPath } from "./icons.ts";
import { mix, wordsOn } from "./look.ts";
import { path } from "./shapes.ts";
import { step, text } from "./texts.ts";

/** Half of the height of a capital, for letters in the middle of something. */
const HALF = 0.36;

const rect = (x: number, y: number, w: number, h: number, fill: string, more: Partial<Element> = {}): Element => ({ type: "rect", x: round(x), y: round(y), w: round(w), h: round(h), fill, ...more });
const disc = (x: number, y: number, r: number, fill: string, more: Partial<Element> = {}): Element => ({ type: "ellipse", x: round(x - r), y: round(y - r), w: round(2 * r), h: round(2 * r), fill, ...more });
const rule = (x1: number, y1: number, x2: number, y2: number, stroke: string, stroke_width = 1): Element => ({ type: "line", x1: round(x1), y1: round(y1), x2: round(x2), y2: round(y2), stroke, stroke_width });
/** Words of the data. People can type in them on the page. */
const typed = (field: string, words: unknown, look: Look, more: Partial<Element> = {}): Element => text(String(words ?? ""), look, { ...more, meta: { field } });
/** Ink for what stands behind the words that count, and for thin lines. */
const quiet = (look: Look) => mix(look.ink, "#ffffff", 0.36);
const thin = (look: Look) => mix(look.ink, "#ffffff", 0.76);

const ALIGN: Field = { key: "align", label: "Align", type: "choice", options: [{ value: "left", label: "Left", icon: "align-left" }, { value: "center", label: "Centre", icon: "align-center" }, { value: "right", label: "Right", icon: "align-right" }] };
const WAY: Field = { key: "way", label: "Way", type: "choice", options: [{ value: "down", label: "From top to bottom" }, { value: "across", label: "From left to right" }] };

const block = <D extends Data>(own: Omit<Block<D>, "group">): Block<D> => ({ group: "blocks", ...own });

/* Numbers */

const bigNumber = block<{ value: string; name: string; align: string }>({
  id: "number", name: "Big number", words: "statistic figure percent count key result fact", size: { w: 150 },
  data: { value: "87%", name: "came back for more", align: "left" },
  picture: { w: 84, data: { value: "87%", name: "came back" } },
  form: [{ key: "value", label: "Number", type: "text" }, { key: "name", label: "Words", type: "text" }, ALIGN],
  make: ({ value, name, align }, { w, look, measure }) => {
    const own = { font: look.bold, font_size: step(look.size * 3.8), line_height: 0.98, color: look.accent };
    // A number never breaks into two lines. One that is too long gets smaller letters.
    const share = w / (measure(text(String(value ?? ""), look, own)).w * 1.005 || w);
    const number = typed("value", value, look, { ...own, font_size: round(own.font_size * Math.min(1, share), 1), max_width: round(w), align });
    return [number, typed("name", name, look, { y: round(measure(number).h + look.size * 0.2), max_width: round(w), align, line_height: 1.35 })];
  },
});

const progress = block<{ value: number; name: string }>({
  id: "progress", name: "Progress bar", words: "percent share meter level skill", size: { w: 240 },
  data: { value: 65, name: "Finished" }, picture: { w: 96 },
  form: [{ key: "value", label: "Value", type: "number", min: 0, max: 100, unit: "%" }, { key: "name", label: "Words", type: "text" }],
  make: ({ value, name }, { w, look, measure }) => {
    const share = between(Number(value) || 0, 0, 100) / 100;
    const thick = round(look.size * 0.7);
    const number = text(`${Math.round(share * 100)}%`, look, { font: look.bold, max_width: round(w), align: "right", line_height: 1.3 });
    const words = typed("name", name, look, { max_width: round(w - 4 * look.size), line_height: 1.3 });
    const y = Math.max(measure(words).h, look.size * 1.3) + look.size * 0.25;
    return [words, number, rect(0, y, w, thick, look.soft, { radius: thick / 2 }), ...(share ? [rect(0, y, Math.max(thick, w * share), thick, look.accent, { radius: thick / 2 })] : [])];
  },
});

const ring = block<{ value: number; name: string }>({
  id: "ring", name: "Progress ring", words: "percent share circle donut meter", size: { w: 110, h: 110 }, keepRatio: true,
  data: { value: 72, name: "Finished" }, picture: { w: 84, h: 84 },
  form: [{ key: "value", label: "Value", type: "number", min: 0, max: 100, unit: "%" }, { key: "name", label: "Words", type: "text" }],
  make: ({ value, name }, { w, look, measure }) => {
    const share = between(Number(value) || 0, 0, 100) / 100;
    const line = w * 0.1;
    const [c, r] = [w / 2, (w - line) / 2];
    const own = { fill: "none", stroke_width: round(line) };
    const angle = share * 2 * Math.PI;
    const arc = path("M", c, c - r, "A", r, r, 0, share > 0.5 ? 1 : 0, 1, c + r * Math.sin(angle), c - r * Math.cos(angle));
    const [big, small] = [w * 0.24, w * 0.092];
    const words = typed("name", name, look, { x: round(w * 0.2), font_size: round(small, 1), color: quiet(look), max_width: round(w * 0.6), align: "center", line_height: 1.2 });
    const lines = String(name ?? "").trim() ? measure(words).h : 0;
    const top = c - (big * 0.72 + (lines ? lines + small * 0.42 : 0)) / 2;
    return [
      disc(c, c, r, "none", { ...own, stroke: look.soft }),
      ...(share >= 1 ? [disc(c, c, r, "none", { ...own, stroke: look.accent })] : share ? [{ type: "path", d: arc, ...own, stroke: look.accent, line_cap: "round" }] : []),
      text(`${Math.round(share * 100)}%`, look, { y: round(top), font: look.bold, font_size: round(big, 1), max_width: round(w), align: "center", line_height: 1 }),
      { ...words, y: round(top + big * 0.72 + small * 0.75) },
    ];
  },
});

/** A star in a box, or only its left half. */
const starIn = (x: number, size: number, half = false): number[][] => {
  const corners = Array.from({ length: 10 }, (_, i) => { const far = i % 2 ? 0.225 : 0.5; const angle = (i * Math.PI) / 5; return [round(x + size * (0.5 + far * Math.sin(angle))), round(size * (0.525 - far * Math.cos(angle)))]; });
  return half ? [corners[0], ...corners.slice(5)] : corners;
};
const rating = block<{ value: number; of: number; kind: string }>({
  id: "rating", name: "Rating", words: "stars score review points", size: { w: 120 },
  data: { value: 4, of: 5, kind: "star" }, picture: { w: 110 },
  form: [{ key: "value", label: "Value", type: "number", min: 0, step: 0.5 }, { key: "of", label: "Out of", type: "number", min: 1, max: 20 }, { key: "kind", label: "Look", type: "choice", options: [{ value: "star", label: "Stars" }, { value: "dot", label: "Dots" }] }],
  make: ({ value, of, kind }, { w, look }) => {
    const count = between(Math.round(Number(of) || 5), 1, 20);
    const size = w / (count + (count - 1) * 0.22);
    return Array.from({ length: count }, (_, i): Element[] => {
      const x = i * size * 1.22;
      const full = Number(value) >= i + 0.75;
      const set = { meta: { set: { value: i + 1 } } };
      const half = !full && Number(value) >= i + 0.25;
      if (kind === "dot") return [disc(x + size / 2, size / 2, size / 2, full ? look.accent : look.soft, set), ...(half ? [{ type: "path", d: path("M", x + size / 2, 0, "A", size / 2, size / 2, 0, 0, 0, x + size / 2, size, "Z"), fill: look.accent, ...set }] : [])];
      return [{ type: "polygon", points: starIn(x, size), fill: full ? look.accent : look.soft, ...set }, ...(half ? [{ type: "polygon", points: starIn(x, size, true), fill: look.accent, ...set }] : [])];
    }).flat();
  },
});

/* Things in order */

type Point = { when: string; what: string; more: string };
const timeline = block<{ items: Point[]; way: string }>({
  id: "timeline", name: "Timeline", words: "history plan dates events schedule milestones", size: { w: 320 },
  data: { way: "down", items: [{ when: "March", what: "First idea", more: "A few pages of notes" }, { when: "June", what: "First version", more: "Ready for ten people to try" }, { when: "October", what: "Open to all", more: "" }] },
  picture: { w: 112, data: { items: [{ when: "Mar", what: "First idea", more: "" }, { when: "Jun", what: "Try it out", more: "" }, { when: "Oct", what: "Open", more: "" }] } },
  form: [WAY, { key: "items", label: "Points", type: "list", add: "Add a point", of: [{ key: "what", label: "Name", type: "text" }, { key: "when", label: "When", type: "text" }, { key: "more", label: "More", type: "text" }] }],
  make: ({ items, way }, { w, look, measure }) => {
    const s = look.size;
    const r = s * 0.36;
    const parts = (item: Point, i: number, width: number) => [
      typed(`items.${i}.when`, item.when, look, { font: look.bold, color: look.accent, font_size: step(s * 0.9), line_height: 1.4 }),
      typed(`items.${i}.what`, item.what, look, { font: look.bold, max_width: round(width), line_height: 1.35 }),
      typed(`items.${i}.more`, item.more, look, { color: quiet(look), max_width: round(width), line_height: 1.4 }),
    ];
    if (way === "across") {
      const gap = s * 1.4;
      const width = (w - gap * (items.length - 1)) / items.length;
      const all = items.map((item, i) => parts(item, i, width));
      const top = Math.max(0, ...all.map(([when]) => measure({ ...when, max_width: round(width) }).h)) + s * 0.4 + r;
      return [rule(0, top, w, top, thin(look), 1.5), ...all.flatMap(([when, what, more], i) => {
        const x = round(i * (width + gap));
        const y = top + r + s * 0.85;
        return [disc(x + r, top, r, look.accent), { ...when, x, max_width: round(width) }, { ...what, x, y: round(y) }, { ...more, x, y: round(y + measure(what).h) }];
      })];
    }
    const left = Math.min(w * 0.36, Math.max(0, ...items.filter(({ when }) => when).map((item, i) => measure(parts(item, i, 0)[0]).w)));
    const axis = left ? left + s * 1.1 + r : r;
    const x = axis + r + s * 1.1;
    let y = 0;
    const out: Element[] = [];
    const dots: number[] = [];
    items.forEach((item, i) => {
      const [when, what, more] = parts(item, i, w - x);
      const middle = y + s * HALF;
      dots.push(middle);
      out.push(disc(axis, middle, r, look.accent), { ...when, y: round(middle - s * 0.9 * HALF), max_width: round(Math.max(left, s)), align: "right" }, { ...what, x: round(x), y: round(y) });
      y += measure(what).h;
      out.push({ ...more, x: round(x), y: round(y) });
      y += (item.more ? measure(more).h : 0) + s * 0.95;
    });
    return [...(dots.length > 1 ? [rule(axis, dots[0], axis, dots.at(-1)!, thin(look), 1.5)] : []), ...out];
  },
});

type Step = { name: string; words: string };
const steps = block<{ items: Step[]; way: string }>({
  id: "steps", name: "Steps", words: "process how to numbers guide instructions plan", size: { w: 440 },
  data: { way: "across", items: [{ name: "Choose", words: "Look at a few and pick one" }, { name: "Try", words: "Use it for a week" }, { name: "Keep", words: "Tell others about it" }] },
  picture: { w: 132, data: { items: [{ name: "One", words: "" }, { name: "Two", words: "" }, { name: "Three", words: "" }] } },
  form: [WAY, { key: "items", label: "Steps", type: "list", add: "Add a step", of: [{ key: "name", label: "Name", type: "text" }, { key: "words", label: "Words", type: "text" }] }],
  make: ({ items, way }, { w, look, measure }) => {
    const s = look.size;
    const r = s * 1.15;
    const across = way === "across";
    const gap = s * 1.4;
    const width = across ? (w - gap * (items.length - 1)) / items.length : w - 2 * r - s;
    const out: Element[] = [];
    let y = 0;
    items.forEach((item, i) => {
      const cx = across ? i * (width + gap) + width / 2 : r;
      const cy = across ? r : y + r;
      const x = round(across ? cx - width / 2 : 2 * r + s);
      const own = { x, max_width: round(width), ...(across ? { align: "center" } : {}) };
      const name = typed(`items.${i}.name`, item.name, look, { ...own, font: look.bold, line_height: 1.35, y: round(across ? 2 * r + s * 0.85 : item.words ? y + s * 0.12 : cy - s * HALF) });
      const words = typed(`items.${i}.words`, item.words, look, { ...own, color: quiet(look), line_height: 1.4, y: round((name.y as number) + measure(name).h) });
      const low = item.words ? (words.y as number) + measure(words).h : (name.y as number) + measure(name).h;
      const next = Math.max(cy + r, low) + s * 0.7;
      if (i < items.length - 1) out.push(across ? rule(cx + r + s * 0.6, cy, cx + width + gap - r - s * 0.6, cy, thin(look), 1.5) : rule(cx, cy + r + s * 0.35, cx, next - s * 0.35, thin(look), 1.5));
      out.push(disc(cx, cy, r, look.accent), text(`${i + 1}`, look, { x: round(cx - r), y: round(cy - s * 1.05 * HALF), font: look.bold, font_size: round(s * 1.05, 1), color: wordsOn(look.accent), max_width: round(2 * r), align: "center", line_height: 1 }), name, words);
      if (!across) y = next;
    });
    return out;
  },
});

/* Days */

/** British English writes "24 December 2026", which nobody reads as another day. */
const localeOf = ({ session }: Box) => (session.host.locale === "en" ? "en-GB" : session.host.locale);
const FORMS: Record<string, Intl.DateTimeFormatOptions> = {
  long: { day: "numeric", month: "long", year: "numeric" }, short: { day: "numeric", month: "short", year: "numeric" },
  full: { weekday: "long", day: "numeric", month: "long", year: "numeric" }, numbers: { day: "2-digit", month: "2-digit", year: "numeric" }, month: { month: "long", year: "numeric" },
};
const two = (value: number) => `${value}`.padStart(2, "0");
const today = () => { const now = new Date(); return `${now.getFullYear()}-${two(now.getMonth() + 1)}-${two(now.getDate())}`; };

const date = block<{ day: string; as: string }>({
  id: "date", name: "Date", words: "today day month year when", size: { w: 0 },
  get data() { return { day: today(), as: "long" }; },
  picture: { w: 0, data: { as: "short" } },
  form: [{ key: "day", label: "Day", type: "date" }, { key: "as", label: "Look", type: "choice", options: [{ value: "long", label: "31 December 2026" }, { value: "short", label: "31 Dec 2026" }, { value: "full", label: "Thursday, 31 December 2026" }, { value: "month", label: "December 2026" }, { value: "numbers", label: "31/12/2026" }, { value: "iso", label: "2026-12-31" }] }],
  make: ({ day, as }, box) => {
    const [y, m, d] = String(day).split("-").map(Number);
    if (!y || !m || !d) throw new Error("Pick a day.");
    return text(as === "iso" ? String(day) : new Intl.DateTimeFormat(localeOf(box), FORMS[as] ?? FORMS.long).format(new Date(y, m - 1, d)), box.look);
  },
});

/** The days in "3, 7-9" as numbers. */
const daysIn = (words: string) => new Set(words.split(/[,;\s]+/).flatMap((part) => { const [from, to = from] = part.split(/[-–]/).map(Number); return from && to >= from && to - from < 31 ? Array.from({ length: to - from + 1 }, (_, i) => from + i) : []; }));
const calendar = block<{ month: number; year: number; starts: string; marked: string }>({
  id: "calendar", name: "Calendar", words: "month days week planner dates", size: { w: 224 },
  get data() { const now = new Date(); return { month: now.getMonth() + 1, year: now.getFullYear(), starts: "monday", marked: `${now.getDate()}` }; },
  picture: { w: 112, data: { month: 6, year: 2026, marked: "17" } },
  form: [{ key: "month", label: "Month", type: "number", min: 1, max: 12 }, { key: "year", label: "Year", type: "number", min: 1, max: 9999 }, { key: "starts", label: "Week from", type: "choice", options: [{ value: "monday", label: "Monday" }, { value: "sunday", label: "Sunday" }] }, { key: "marked", label: "Marked", type: "text", placeholder: "3, 7-9" }],
  make: ({ month, year, starts, marked }, box) => {
    const { w, look, measure } = box;
    const [cell, first] = [w / 7, starts === "sunday" ? 0 : 1];
    const high = cell * 0.86;
    const size = round(Math.min(look.size, cell * 0.36), 1);
    const at = new Date(2000, month - 1, 1);
    at.setFullYear(year);
    const skip = (at.getDay() - first + 7) % 7;
    const count = new Date(2000 + (year % 400), month, 0).getDate();
    const chosen = daysIn(String(marked ?? ""));
    const name = new Intl.DateTimeFormat(localeOf(box), FORMS.month).format(at);
    const weekday = new Intl.DateTimeFormat(localeOf(box), { weekday: "short" });
    const top = look.size * 1.35 * 0.72 + look.size * 1.15;
    const small = round(size * 0.82, 1);
    const names = Array.from({ length: 7 }, (_, i) => weekday.format(new Date(2023, 0, 1 + first + i)).slice(0, 3));
    const cellText = (words: string, column: number, y: number, more: Partial<Element>) => text(words, look, { x: round(column * cell), y: round(y), max_width: round(cell), align: "center", line_height: 1, ...more });
    return [
      text(name, look, { font: look.bold, font_size: step(look.size * 1.35), line_height: 1.2, x: round((cell - measure(text(names[0], look, { font_size: small })).w) / 2) }),
      ...names.map((words, i) => cellText(words, i, top, { font_size: small, color: quiet(look) })),
      ...Array.from({ length: count }, (_, i) => {
        const day = i + 1;
        const [column, row] = [(skip + i) % 7, Math.floor((skip + i) / 7)];
        const middle = top + small + look.size * 0.75 + high * (row + 0.5);
        const on = chosen.has(day);
        // A click on a day marks it, and another one takes the mark away.
        const set = { meta: { set: { marked: [...chosen, ...(on ? [] : [day])].filter((one) => !on || one !== day).sort((a, b) => a - b).join(", ") } } };
        const free = (first + column) % 7 % 6 === 0;
        return [...(on ? [disc((column + 0.5) * cell, middle, Math.min(high * 0.49, size * 1.15), look.accent, set)] : []), cellText(`${day}`, column, middle - size * HALF, { font_size: size, ...(on ? { font: look.bold, color: wordsOn(look.accent) } : free ? { color: quiet(look) } : {}), ...set })];
      }).flat(),
    ];
  },
});

/* For the words of a page */

const NOTES = { info: "info", tip: "bulb", done: "tick-circle", warning: "warning" };
const noteBox = block<{ kind: string; title: string; words: string }>({
  id: "note-box", name: "Note", words: "box hint tip callout info warning important", size: { w: 300 },
  data: { kind: "info", title: "Good to know", words: "One or two lines that people should not miss." },
  picture: { w: 118, data: { title: "Note", words: "Do not miss it." } },
  form: [{ key: "title", label: "Title", type: "text" }, { key: "words", label: "Words", type: "long" }, { key: "kind", label: "Picture", type: "choice", options: [{ value: "info", label: "Information" }, { value: "tip", label: "Tip" }, { value: "done", label: "Done" }, { value: "warning", label: "Warning" }, { value: "none", label: "None" }] }],
  make: ({ kind, title, words }, { w, look, measure }) => {
    const s = look.size;
    const pad = s * 1.15;
    const sign = NOTES[kind as keyof typeof NOTES];
    const x = pad + (sign ? s * 2.2 : 0);
    const own = { x: round(x), max_width: round(w - x - pad) };
    const head = typed("title", title, look, { ...own, y: round(pad), font: look.bold, line_height: 1.45 });
    const body = typed("words", words, look, { ...own, y: round(pad + (title ? measure(head).h : 0)), line_height: 1.45 });
    // Below the last line there is only the space between two lines, so the ground ends a bit earlier.
    const h = (body.y as number) + (words || !title ? measure(body).h : 0) - s * 0.7 + pad;
    return [rect(0, 0, w, h, look.soft, { radius: round(s * 0.6) }), ...(sign ? [iconPath(sign, pad - s * 0.1, pad + s * HALF - s * 0.75, s * 1.5, look.accent)] : []), head, body];
  },
});

const columns = block<{ items: { words: string }[]; gap: number }>({
  id: "columns", name: "Columns", words: "two three text beside newspaper", size: { w: 460 },
  data: { gap: 24, items: [{ words: "Short lines are easy to read. With two or three columns, a wide page stays calm and people find their place again." }, { words: "Type in each column right here on the page. Add one more in the panel, and all of them share the space." }] },
  picture: { w: 116, data: { gap: 12, items: [{ words: "Short lines are easy to read" }, { words: "and a wide page stays calm" }] } },
  form: [{ key: "gap", label: "Space", type: "number", min: 0, max: 200, unit: " pt" }, { key: "items", label: "Columns", type: "list", add: "Add a column", of: [{ key: "words", label: "Words", type: "long" }] }],
  make: ({ items, gap }, { w, look }) => {
    const width = (w - gap * (items.length - 1)) / items.length;
    return items.map(({ words }, i) => typed(`items.${i}.words`, words, look, { x: round(i * (width + gap)), max_width: round(width), line_height: 1.45 }));
  },
});

const divider = block<{ word: string; align: string }>({
  id: "divider", name: "Divider", words: "line chapter section title rule break", size: { w: 460 },
  data: { word: "Part two", align: "center" }, picture: { w: 110, data: { word: "Two" } },
  form: [{ key: "word", label: "Words", type: "text" }, ALIGN],
  make: ({ word, align }, { w, look, measure }) => {
    const s = look.size;
    const own = typed("word", word, look, { font: look.bold, line_height: 1.2 });
    const long = word ? Math.min(measure(own).w, w) : 0;
    const gap = word ? s * 0.9 : 0;
    const x = align === "left" ? 0 : align === "right" ? w - long : (w - long) / 2;
    const y = s * HALF;
    const lines = word ? [[0, x - gap], [x + long + gap, w]] : [[0, w]];
    return [...lines.filter(([from, to]) => to - from > 1).map(([from, to]) => rule(from, y, to, y, thin(look))), { ...own, x: round(x) }];
  },
});

const signature = block<{ name: string; role: string; dated: boolean; day: string }>({
  id: "sign-here", name: "Place to sign", words: "signature line name date sign agree contract", size: { w: 300, h: 74 },
  data: { name: "Name", role: "", dated: true, day: "Date" }, picture: { w: 116, h: 44 },
  form: [{ key: "name", label: "Name", type: "text" }, { key: "role", label: "Role", type: "text", placeholder: "Such as Chair" }, { key: "dated", label: "With a date", type: "switch" }],
  make: ({ name, role, dated, day }, { w, h, look, measure }) => {
    const s = look.size;
    const wide = dated ? w * 0.62 : w;
    const own = { font_size: step(s * 0.9), line_height: 1.4 };
    const who = typed("name", name, look, { ...own, max_width: round(wide) });
    const what = typed("role", role, look, { ...own, color: quiet(look), max_width: round(wide) });
    const high = measure(who).h + (role ? measure(what).h : 0);
    const y = Math.max(s, h - high - s * 0.45);
    const right = wide + s * 1.8;
    return [
      rule(0, y, wide, y, look.ink), { ...who, y: round(y + s * 0.65) }, { ...what, y: round(y + s * 0.65 + measure(who).h) },
      ...(dated ? [rule(right, y, w, y, look.ink), typed("day", day, look, { ...own, x: round(right), y: round(y + s * 0.65), max_width: round(w - right) })] : []),
    ];
  },
});

/** Letters large enough to fill a width, but not higher than `most`. */
function filling(el: Element, width: number, most: number, measure: Box["measure"]): Element {
  const at = 100;
  const long = measure({ ...el, font_size: at, letter_spacing: (Number(el.letter_spacing ?? 0) / Number(el.font_size)) * at, max_width: undefined as never }).w;
  const size = Math.max(4, Math.min(most, long ? (width / long) * at : most));
  return { ...el, font_size: round(size, 1), letter_spacing: round((Number(el.letter_spacing ?? 0) / Number(el.font_size)) * size) };
}
const stamp = block<{ text: string; more: string }>({
  id: "stamp", name: "Stamp", words: "approved paid done seal mark final", size: { w: 150, h: 62 },
  data: { text: "APPROVED", more: "" }, picture: { w: 100, h: 42 },
  form: [{ key: "text", label: "Words", type: "text" }, { key: "more", label: "Below", type: "text", placeholder: "Such as a date" }],
  make: ({ text: words, more }, { w, h, look, measure }) => {
    const line = Math.max(1, Math.min(w, h) * 0.045);
    const inside = w - h * 0.6;
    const small = more ? h * 0.15 : 0;
    const big = filling(typed("text", words, look, { font: look.bold, color: look.accent, letter_spacing: look.size * 0.08, line_height: 1, max_width: round(w), align: "center" }), inside, h * (more ? 0.4 : 0.48), measure);
    const high = Number(big.font_size) * 0.72;
    const top = (h - high - (more ? small * 0.72 + h * 0.13 : 0)) / 2;
    const frame = (by: number, width: number) => rect(by, by, w - 2 * by, h - 2 * by, "none", { stroke: look.accent, stroke_width: round(width), radius: round(Math.max(1, h * 0.13 - by)) });
    return [frame(line / 2, line), frame(line * 2.4, line * 0.35), { ...big, y: round(top) }, typed("more", more, look, { font_size: round(small || h * 0.15, 1), color: look.accent, y: round(top + high + h * 0.13), max_width: round(w), align: "center", line_height: 1 })];
  },
});

const seal = block<{ text: string; around: string; below: string }>({
  id: "stamp-round", name: "Round stamp", words: "seal circle badge approved quality mark", size: { w: 112, h: 112 }, keepRatio: true,
  data: { text: "GOOD", around: "TRIED AND TESTED", below: "SINCE 2026" }, picture: { w: 90, h: 90 },
  form: [{ key: "text", label: "Middle", type: "text" }, { key: "around", label: "Above", type: "text" }, { key: "below", label: "Below", type: "text" }],
  make: ({ text: words, around, below }, { w, look, measure }) => {
    const c = w / 2;
    const [outer, inner] = [c - w * 0.0175, c * 0.66];
    const size = c * 0.19;
    const widths = (line: string) => [...line].map((letter) => (letter === " " ? size * 0.3 : measure(text(letter, look, { font: look.bold, font_size: size })).w) + size * 0.14);
    const [above, under] = [String(around ?? ""), String(below ?? "")];
    const sum = (all: number[]) => all.reduce((one, more) => one + more, 0);
    // Both lines have letters of one size. A long one makes all of them smaller.
    const fit = Math.min(1, ((outer + inner) * 0.43 * Math.PI) / Math.max(1, sum(widths(above)), sum(widths(under))));
    const high = size * fit;
    /** Letters on a circle, each one turned around the middle. Below, they stand with their feet to the outside. */
    const bend = (line: string, low: boolean): Element[] => {
      const wide = widths(line).map((one) => one * fit);
      const far = (outer + inner) / 2 + (low ? high * HALF : -high * HALF);
      let at = -sum(wide) / 2;
      return [...line].flatMap((letter, i) => {
        const turn = ((at + wide[i] / 2) / far) * (180 / Math.PI);
        at += wide[i];
        if (letter === " ") return [];
        return [text(letter, look, { font: look.bold, color: look.accent, font_size: round(high, 1), line_height: 1, x: round(c - (wide[i] - high * 0.14) / 2), y: round(low ? c + far - high * 0.72 : c - far - high * 0.72), transform: { rotate: round(low ? -turn : turn), origin_x: round(c), origin_y: round(c) } })];
      });
    };
    const big = filling(typed("text", words, look, { font: look.bold, color: look.accent, line_height: 1, max_width: round(w), align: "center" }), inner * 1.55, c * 0.5, measure);
    return [
      disc(c, c, outer, "none", { stroke: look.accent, stroke_width: round(w * 0.035) }), disc(c, c, inner, "none", { stroke: look.accent, stroke_width: round(w * 0.012) }),
      ...bend(above, false), ...bend(under, true),
      ...[-1, 1].map((side) => disc(c + (side * (outer + inner)) / 2, c, w * 0.014, look.accent)),
      { ...big, y: round(c - Number(big.font_size) * HALF) },
    ];
  },
});

export const READY: Block[] = [bigNumber, progress, ring, rating, steps, timeline, calendar, date, noteBox, columns, divider, signature, stamp, seal];
