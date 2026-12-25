/** Reads the styles of a page: which rule is for which tag, and which one wins. */

import type { Tag } from "./parse.ts";

export type Style = Record<string, string>;
type Part = { tag: string; id: string; classes: string[]; attributes: [string, string | undefined][]; first?: boolean; last?: boolean; nth?: (index: number) => boolean; /** How it stands to the part before it. */ child: boolean };
type Rule = { parts: Part[]; weight: number; order: number; own: [string, string, boolean][] };
export type Sheet = { rules: Rule[]; page: Style; /** What stands above and below every page, by its CSS name. */ corners: Record<string, Style>; faces: Style[]; root: Style };
export type Tell = (what: string, line?: number) => void;

/** Splits at a sign that is not inside brackets or quotes. */
export function split(text: string, sign: RegExp): string[] {
  const out: string[] = [];
  let deep = 0, quote = "", from = 0;
  for (let i = 0; i < text.length; i += 1) {
    const c = text[i];
    if (quote) { if (c === quote) quote = ""; }
    else if (c === '"' || c === "'") quote = c;
    else if (c === "(") deep += 1;
    else if (c === ")") deep -= 1;
    else if (!deep && sign.test(c)) { out.push(text.slice(from, i)); from = i + 1; }
  }
  out.push(text.slice(from));
  return out.map((one) => one.trim()).filter(Boolean);
}
export function readDeclarations(text: string): [string, string, boolean][] {
  return split(text, /;/).flatMap((one): [string, string, boolean][] => {
    const at = one.indexOf(":");
    if (at < 1) return [];
    const key = one.slice(0, at).trim(), value = one.slice(at + 1).trim(), strong = /!\s*important$/i.test(value);
    return [[key.startsWith("--") ? key : key.toLowerCase(), value.replace(/\s*!\s*important$/i, ""), strong]];
  });
}
const styleOf = (text: string): Style => Object.fromEntries(readDeclarations(text));

function readSelector(text: string): Part[] | null {
  const parts: Part[] = [];
  let child = false;
  for (const word of text.replace(/\s*>\s*/g, " > ").trim().split(/\s+(?![^([]*[)\]])/)) {
    if (word === ">") { child = true; continue; }
    const part: Part = { tag: "", id: "", classes: [], attributes: [], child };
    const rest = word.replace(/^(?:\*|[\w-]+)/, (tag) => { part.tag = tag === "*" ? "" : tag.toLowerCase(); return ""; })
      .replace(/#([\w-]+)|\.([\w-]+)|\[([\w-]+)(?:=["']?([^"'\]]*)["']?)?\]|:(first|last)-child|:nth-(?:child|of-type)\(([^)]*)\)|:root/g, (all, id, name, key, value, end, nth) => {
        if (id) part.id = id;
        if (name) part.classes.push(name);
        if (key) part.attributes.push([key.toLowerCase(), value]);
        if (end === "first") part.first = true;
        if (end === "last") part.last = true;
        if (all === ":root") part.tag = "html";
        if (nth !== undefined) {
          const [, step, add] = /^\s*(?:([+-]?\d*)n)?\s*([+-]?\s*\d+)?\s*$/.exec(nth.replace("even", "2n").replace("odd", "2n+1")) ?? [];
          const a = step === undefined ? 0 : step === "" || step === "+" ? 1 : step === "-" ? -1 : Number(step), b = Number((add ?? "0").replace(/\s/g, ""));
          part.nth = (i) => (a ? (i - b) / a >= 0 && (i - b) % a === 0 : i === b);
        }
        return "";
      });
    if (rest) return null;
    parts.push(part);
    child = false;
  }
  return parts.length ? parts : null;
}

/** Takes the rules apart. `tell` hears what has no meaning on paper. */
export function readSheet(text: string, line: number, sheet: Sheet, tell: Tell) {
  text = text.replace(/\/\*[\s\S]*?\*\//g, (all) => all.replace(/[^\n]/g, " "));
  let at = 0;
  while (at < text.length) {
    const open = text.indexOf("{", at), semi = text.indexOf(";", at);
    if (semi >= 0 && (open < 0 || semi < open)) {
      if (/^\s*@import/i.test(text.slice(at, semi))) tell("@import. Put its rules into a <style> of this file", line + text.slice(0, at).split("\n").length - 1);
      at = semi + 1;
      continue;
    }
    if (open < 0) break;
    let deep = 1, end = open + 1;
    for (; end < text.length && deep; end += 1) { if (text[end] === "{") deep += 1; if (text[end] === "}") deep -= 1; }
    const head = text.slice(at, open).trim(), body = text.slice(open + 1, deep ? end : end - 1), here = line + text.slice(0, open).split("\n").length - 1;
    at = end;
    if (/^@media/i.test(head)) {
      // A PDF is print. A rule that asks for the width of a screen is not for paper.
      if (/\bprint\b|\ball\b/i.test(head) && !/\bnot\b/i.test(head)) readSheet(body, here, sheet, tell);
      else if (!/\bscreen\b|prefers-|hover|max-width|max-device/i.test(head)) readSheet(/min-width/i.test(head) ? "" : body, here, sheet, tell);
    } else if (/^@page/i.test(head)) {
      const plain = body.replace(/@([\w-]+)\s*\{([^}]*)\}/g, (_, name, inside) => { sheet.corners[name.toLowerCase()] = styleOf(inside); return ""; });
      if (/^@page\s*$/i.test(head)) Object.assign(sheet.page, styleOf(plain)); else tell(`"${head}". One look is for all pages`, here);
    } else if (/^@font-face/i.test(head)) sheet.faces.push(styleOf(body));
    else if (/^@(?:layer|supports)/i.test(head)) readSheet(body, here, sheet, tell);
    else if (head.startsWith("@")) { if (!/^@(?:-webkit-)?keyframes/i.test(head)) tell(`"${head.split(/\s/)[0]}"`, here); }
    else {
      const own = readDeclarations(body);
      for (const one of split(head, /,/)) {
        if (/::?(?:hover|focus|active|visited|focus-visible|focus-within|disabled|checked|selection|placeholder|-webkit)/i.test(one)) continue;
        const parts = readSelector(one);
        if (!parts) { tell(`the selector "${one}"`, here); continue; }
        const weight = parts.reduce((sum, part) => sum + (part.id ? 10000 : 0) + (part.classes.length + part.attributes.length + (part.first || part.last || part.nth ? 1 : 0)) * 100 + (part.tag ? 1 : 0), 0);
        sheet.rules.push({ parts, weight, order: sheet.rules.length, own });
      }
    }
  }
}

const cache = new WeakMap<Tag, { classes: Set<string>; index: number; last: boolean }>();
function factsOf(tag: Tag) {
  let facts = cache.get(tag);
  if (!facts) {
    const all = (tag.parent?.children ?? [tag]).filter((one) => typeof one !== "string") as Tag[];
    // All of a parent at once, so that a long list stays quick.
    all.forEach((one, i) => cache.set(one, { classes: new Set((one.attributes.class ?? "").split(/\s+/).filter(Boolean)), index: i + 1, last: i === all.length - 1 }));
    facts = cache.get(tag)!;
  }
  return facts;
}
function fits(tag: Tag, part: Part): boolean {
  if (part.tag && part.tag !== tag.tag && !(part.tag === "body" && !tag.parent)) return false;
  if (part.id && part.id !== tag.attributes.id) return false;
  const facts = factsOf(tag);
  return part.classes.every((one) => facts.classes.has(one)) && part.attributes.every(([key, value]) => key in tag.attributes && (value === undefined || tag.attributes[key] === value))
    && (!part.first || facts.index === 1) && (!part.last || facts.last) && (!part.nth || part.nth(facts.index));
}
function matches(tag: Tag, parts: Part[], at = parts.length - 1): boolean {
  if (!fits(tag, parts[at])) return false;
  if (at === 0) return true;
  if (parts[at - 1].tag === "html" && parts[at].child === false && at === 1) return true;
  for (let up = tag.parent; up; up = up.parent) { if (matches(up, parts, at - 1)) return true; if (parts[at].child) return false; }
  return false;
}

/** The styles that a tag has of its own, as they are written. The later and the more exact rule wins. */
export function ownStyle(tag: Tag, sheet: Sheet): Style {
  const own: Style = {}, strong: Style = {};
  const found = sheet.rules.filter((rule) => matches(tag, rule.parts)).sort((a, b) => a.weight - b.weight || a.order - b.order).map((rule) => rule.own);
  for (const list of [...found, readDeclarations(tag.attributes.style ?? "")]) for (const [key, value, important] of list) (important ? strong : own)[key] = value;
  return { ...own, ...strong };
}
