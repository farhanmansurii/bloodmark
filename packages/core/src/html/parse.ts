/** Reads HTML into a tree, the way that browsers close what people leave open. It runs in Node too, where there is no page. */

export type Tag = { tag: string; attributes: Record<string, string>; children: Node[]; parent: Tag | null; /** The line in the file, from 1. */ line: number; /** The source, for a drawing. */ source?: string; deep: number };
export type Node = Tag | string;
export const isTag = (node: Node): node is Tag => typeof node !== "string";

/** The letters from `&nbsp;`, number 160, to `&yuml;`, number 255. */
const LATIN = "nbsp iexcl cent pound curren yen brvbar sect uml copy ordf laquo not shy reg macr deg plusmn sup2 sup3 acute micro para middot cedil sup1 ordm raquo frac14 frac12 frac34 iquest Agrave Aacute Acirc Atilde Auml Aring AElig Ccedil Egrave Eacute Ecirc Euml Igrave Iacute Icirc Iuml ETH Ntilde Ograve Oacute Ocirc Otilde Ouml times Oslash Ugrave Uacute Ucirc Uuml Yacute THORN szlig agrave aacute acirc atilde auml aring aelig ccedil egrave eacute ecirc euml igrave iacute icirc iuml eth ntilde ograve oacute ocirc otilde ouml divide oslash ugrave uacute ucirc uuml yacute thorn yuml".split(" ");
const NAMES: Record<string, string> = {
  amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", ndash: "–", mdash: "—", lsquo: "‘", rsquo: "’", sbquo: "‚", ldquo: "“", rdquo: "”", bdquo: "„", bull: "•", hellip: "…", euro: "€", trade: "™", prime: "′", Prime: "″", permil: "‰", lsaquo: "‹", rsaquo: "›",
  ensp: "\u2002", emsp: "\u2003", thinsp: "\u2009", zwnj: "\u200c", zwj: "\u200d", minus: "−", le: "≤", ge: "≥", ne: "≠", asymp: "≈", infin: "∞", larr: "←", uarr: "↑", rarr: "→", darr: "↓", harr: "↔", check: "✓", star: "☆", starf: "★", inr: "₹",
  oelig: "œ", OElig: "Œ", scaron: "š", Scaron: "Š", fnof: "ƒ", dagger: "†", Dagger: "‡", radic: "√", sum: "∑", pi: "π", Omega: "Ω", omega: "ω", alpha: "α", beta: "β", Delta: "Δ", delta: "δ", mu: "μ", lambda: "λ", sigma: "σ", theta: "θ",
  ...Object.fromEntries(LATIN.map((name, i) => [name, String.fromCharCode(160 + i)])),
};
/** Windows wrote these numbers for its own letters, and browsers still read them so. */
const WINDOWS = "€\u0081‚ƒ„…†‡ˆ‰Š‹Œ\u008dŽ\u008f\u0090‘’“”•–—˜™š›œ\u009džŸ";
export function decode(text: string): string {
  return text.replace(/&(?:#x([\da-f]+)|#(\d+)|([a-z]\w*));?/gi, (all, hex, dec, name) => {
    if (name) return Object.hasOwn(NAMES, name) ? NAMES[name] : all;
    const code = hex ? parseInt(hex, 16) : Number(dec);
    return code >= 128 && code < 160 ? WINDOWS[code - 128] : code > 0 && code <= 0x10ffff && !(code >= 0xd800 && code < 0xe000) ? String.fromCodePoint(code) : "\ufffd";
  });
}

const EMPTY = new Set("area base br col embed hr img input link meta param source track wbr".split(" "));
const RAW = new Set("script style textarea title noscript template iframe".split(" "));
const BLOCKS = "address article aside blockquote center details dialog div dl dd dt fieldset figcaption figure footer form h1 h2 h3 h4 h5 h6 header hgroup hr li main menu nav ol p pre section table ul".split(" ");
/** A tag that starts closes these, up to one of the second list. */
const CLOSES: Record<string, [string[], string[]]> = {
  li: [["li"], ["ul", "ol", "menu"]], dt: [["dt", "dd"], ["dl"]], dd: [["dt", "dd"], ["dl"]], option: [["option"], ["select"]],
  tr: [["tr", "td", "th", "caption", "colgroup"], ["table"]], td: [["td", "th"], ["tr", "table"]], th: [["td", "th"], ["tr", "table"]],
  ...Object.fromEntries(["thead", "tbody", "tfoot"].map((name) => [name, [["thead", "tbody", "tfoot", "tr", "td", "th", "caption", "colgroup"], ["table"]] as [string[], string[]]])),
};

/** Nobody nests this deep on purpose, and what reads the tree calls itself once for each step down. */
const DEEPEST = 200;
export function parseHtml(html: string): { root: Tag; styles: { text: string; line: number }[] } {
  html = html.replace(/\r\n?/g, "\n").replace(/^\ufeff/, "");
  const root: Tag = { tag: "html", attributes: {}, children: [], parent: null, line: 1, deep: 0 }, styles: { text: string; line: number }[] = [];
  let open = root, at = 0, line = 1, counted = 0;
  const lineOf = (index: number) => { while (counted < index) if (html.charCodeAt(counted++) === 10) line += 1; return line; };
  const words = (text: string) => { if (!text) return; const { children } = open, last = children.length - 1; if (typeof children[last] === "string") children[last] += text; else children.push(text); };
  /** Goes up to one of these tags, and out of it: to the nearest, or to all of them that are open. */
  const leave = (names: string[], stop: string[], all = false) => {
    let last: Tag | null = null;
    for (let one: Tag | null = open; one && one !== root && !stop.includes(one.tag); one = one.parent) if (names.includes(one.tag) && (all || !last)) last = one;
    if (last) open = last.parent!;
    return !!last;
  };
  const TAG = /<!--[\s\S]*?(?:-->|$)|<!\[CDATA\[([\s\S]*?)\]\]>|<[!?][^>]*>|<(\/?)([a-z][^\s/>]*)((?:[^>"']|"[^"]*"|'[^']*')*)>/gi;
  for (let found = TAG.exec(html); found; found = TAG.exec(html)) {
    const [, data, ends, name, inside] = found, tag = name?.toLowerCase().replace(/^\w+:/, "");
    words(decode(html.slice(at, found.index)));
    at = TAG.lastIndex;
    if (data !== undefined) words(data);
    if (!tag) continue;
    if (ends) {
      // Browsers print an empty paragraph for a lone </p>, and nobody wants it.
      if (tag !== "html" && tag !== "body") leave([tag], tag === "table" ? [] : /^(?:t[dhr]|thead|tbody|tfoot|caption)$/.test(tag) ? ["table"] : BLOCKS.includes(tag) ? ["td", "th"] : ["td", "th", "table"]);
      continue;
    }
    const attributes: Record<string, string> = {};
    for (const [, key, one, two, three] of inside.matchAll(/([^\s=/>"']+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'>]+)))?/g)) attributes[key.toLowerCase()] ??= decode(one ?? two ?? three ?? "");
    if (tag === "html" || tag === "body" || tag === "head") { root.attributes = { ...root.attributes, ...attributes }; continue; }
    const from = lineOf(found.index);
    if (RAW.has(tag)) {
      const end = new RegExp(`</${tag}\\s*>`, "gi");
      end.lastIndex = at;
      const stop = end.exec(html), text = html.slice(at, stop?.index ?? html.length);
      at = TAG.lastIndex = stop ? end.lastIndex : html.length;
      if (tag === "style") styles.push({ text: text.replace(/^\s*<!--|-->\s*$/g, ""), line: from });
      else open.children.push({ tag, attributes, children: tag === "textarea" ? [decode(text)] : [], parent: open, line: from, deep: open.deep + 1 });
      continue;
    }
    if (BLOCKS.includes(tag)) leave(["p"], ["td", "th", "table", "button"]);
    if (/^h[1-6]$/.test(tag) && /^h[1-6]$/.test(open.tag)) open = open.parent!;
    if (Object.hasOwn(CLOSES, tag)) leave(...CLOSES[tag], true);
    const next: Tag = { tag, attributes, children: [], parent: open, line: from, deep: open.deep + 1 };
    open.children.push(next);
    if (tag === "svg") {
      // A drawing is taken as it is written.
      const end = /<(\/?)svg\b(?:[^>"']|"[^"]*"|'[^']*')*?(\/?)>/gi;
      end.lastIndex = found.index;
      let deep = 0, stop = html.length;
      for (let one = end.exec(html); one; one = end.exec(html)) { if (one[1]) deep -= 1; else if (!one[2]) deep += 1; if (deep <= 0) { stop = end.lastIndex; break; } }
      next.source = html.slice(found.index, stop);
      at = TAG.lastIndex = stop;
    } else if (!EMPTY.has(tag) && next.deep < DEEPEST) open = next;
  }
  words(decode(html.slice(at)));
  return { root, styles };
}
