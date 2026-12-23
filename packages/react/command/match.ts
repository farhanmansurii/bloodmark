/** Finds what people mean: from the start of a word, from another word for it, and with a slip of the finger. */

export type Findable = {
  label: string;
  /** Other words for it. */
  words?: string;
  /** What is written in it. The whole search has to stand there. */
  text?: string;
  /** Among things that fit the same, more goes first. 1 without it. */
  weight?: number;
};

/** Without accents and capitals, so `jose` finds José. */
const plain = (text: string) => text.normalize("NFD").replace(/\p{M}+/gu, "").toLowerCase();

/** "Make it red" and "red" are the same wish. */
const FILLERS = new Set("a an the to of it its this set make please and with my me i want".split(" "));
export function wordsIn(query: string): string[] {
  const all = plain(query).split(/[\s,;:=]+/).filter(Boolean);
  const own = all.filter((word) => !FILLERS.has(word));
  return own.length ? own : all;
}

/** Is `word` the start of `target` but for one slip: a wrong letter, one too many, one missing, or two the wrong way round? */
function isSlip(word: string, target: string): boolean {
  let i = 0;
  while (i < word.length && word[i] === target[i]) i += 1;
  const rest = (from: number, at: number) => target.startsWith(word.slice(from), at);
  return rest(i + 1, i + 1) || rest(i + 1, i) || rest(i, i + 1) || (word[i] === target[i + 1] && word[i + 1] === target[i] && rest(i + 2, i + 2));
}

/** Letters in order, but each run has to begin at the start of a word: "ep" finds "Export PDF". */
function isInitials(word: string, targets: string[]): boolean {
  if (!word) return true;
  return targets.some((target, i) => {
    for (let run = Math.min(word.length, target.length); run > 0; run -= 1) {
      if (target.startsWith(word.slice(0, run)) && isInitials(word.slice(run), targets.slice(i + 1))) return true;
    }
    return false;
  });
}
/** Skipped letters in one word: "tmplt" finds "template". */
function isShort(word: string, target: string): boolean {
  let at = 0;
  return target[0] === word[0] && [...word].every((letter) => { at = target.indexOf(letter, at) + 1; return at > 0; });
}

/** How well a word fits, from 0 (not at all) to 11. The start of a word counts most, letters in the right order count least. */
function fit(word: string, targets: string[], slips: boolean): number {
  const start = targets.findIndex((target) => target.startsWith(word));
  if (start >= 0) return (start ? 8 : 10) + (targets.includes(word) ? 1 : 0);
  if (slips) return word.length > 3 && targets.some((target) => isSlip(word, target)) ? 3 : 0;
  if (isInitials(word, targets)) return 5;
  if (word.length > 2 && targets.some((target) => target.includes(word))) return 4;
  return word.length > 2 && targets.some((target) => isShort(word, target)) ? 3 : 0;
}
/** Another word for it has to begin with what was typed. Else every search finds everything. */
const fitOther = (word: string, targets: string[], slips: boolean) => {
  if (targets.some((target) => target.startsWith(word))) return targets.includes(word) ? 7.7 : 7;
  return slips && word.length > 3 && targets.some((target) => isSlip(word, target)) ? 2 : 0;
};

const targetsOf = ({ label, words = "" }: Findable) => [label, words].map((text) => plain(text).split(/[\s,.]+/).filter(Boolean));

/** How well typed words fit a thing. Each of them has to. */
export function fitOf(typed: string[], item: Findable, slips = false): number {
  const [own, other] = targetsOf(item);
  let sum = 0;
  for (const word of typed) {
    const best = Math.max(fit(word, own, slips), fitOther(word, other, slips));
    if (!best) return 0;
    sum += best;
  }
  return typed.length ? sum / typed.length + (own.join(" ") === typed.join(" ") ? 1 : 0) : 0;
}
function fitText(query: string, text = ""): number {
  const at = query.length > 1 ? ` ${plain(text)}`.indexOf(query) : -1;
  return at < 0 ? 0 : ` ${plain(text)}`[at - 1] === " " ? 6 : 2;
}

/** The things that fit what someone typed, the best one first. `extra` are finds that have their score already. With `sure` it does not guess. */
export function search<T extends Findable>(items: T[], query: string, extra: { item: T; score: number }[] = [], sure = false): T[] {
  const typed = wordsIn(query);
  if (!typed.length) return items;
  const phrase = plain(query).trim();
  const ranked = (slips: boolean) => [
    ...extra,
    ...items.map((item) => ({ item, score: Math.max(fitOf(typed, item, slips), fitText(phrase, item.text)) * (item.weight ?? 1) })),
  ].filter(({ score }) => score > 0).sort((a, b) => b.score - a.score);
  const found = ranked(false);
  const best = found[0]?.score ?? 0;
  // "red" is a colour, and not "REname the Document". One wrong letter is a slip, but only when no word is right.
  const all = best >= 7 || sure ? found.filter(({ score }) => score > 5) : best >= 5 ? found : [...found, ...ranked(true).filter(({ item }) => !found.some((one) => one.item === item))];
  return all.map(({ item }) => item);
}

/** For words that fit nothing together: what fits some of them. A word that few things have says more than one that is everywhere. */
export function closest<T extends Findable>(items: T[], query: string): T[] {
  const scores = new Map<T, number>();
  for (const word of wordsIn(query)) {
    const fits = items.map((item): [T, number] => { const [own, other] = targetsOf(item); return [item, Math.max(fit(word, own, true), fitOther(word, other, true))]; }).filter(([, score]) => score > 0);
    for (const [item, score] of fits) scores.set(item, (scores.get(item) ?? 0) + score / fits.length);
  }
  return [...scores].sort((a, b) => b[1] - a[1]).map(([item]) => item);
}
