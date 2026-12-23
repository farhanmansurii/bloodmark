/** How well a word fits a text: 0 is not at all. The start of a word counts most, letters in the right order count least. */
function fitOne(word: string, text: string): number {
  const at = ` ${text}`.indexOf(` ${word}`);
  if (at >= 0) return (at === 0 ? 10 : 8) + (/^(?:$| )/.test(text.slice(at + word.length)) ? 1 : 0);
  // Letters in order, but each run has to begin at the start of a word: "ep" finds "Export PDF".
  const words = text.split(" ");
  const follow = (left: string, from: number): boolean => {
    if (!left) return true;
    for (let i = from; i < words.length; i += 1) {
      for (let run = Math.min(left.length, words[i].length); run > 0; run -= 1) {
        if (words[i].startsWith(left.slice(0, run)) && follow(left.slice(run), i + 1)) return true;
      }
    }
    return false;
  };
  if (follow(word, 0)) return 5;
  if (text.includes(word)) return 4;
  // Skipped letters inside one word: "tmplt" finds "template".
  const loose = new RegExp(`(?:^| )${[...word].map((letter) => letter.replace(/\W/g, "\\$&")).join("[^ ]*")}`);
  return loose.test(text) ? 3 : 0;
}

/** The items that fit what someone typed, the best one first. Every typed word has to fit. */
export function search<T extends { label: string; words?: string }>(items: T[], query: string): T[] {
  const typed = query.toLowerCase().split(/\s+/).filter(Boolean);
  if (!typed.length) return items;
  const score = ({ label, words = "" }: T, forgive: boolean) => {
    let sum = 0;
    for (const word of typed) {
      // One wrong letter is a slip, not another word.
      const tries = forgive && word.length > 3 ? [...word].map((_, i) => word.slice(0, i) + word.slice(i + 1)) : [word];
      const best = Math.max(...tries.map((one) => Math.max(fitOne(one, label.toLowerCase()), fitOne(one, words.toLowerCase()) * 0.7)));
      if (!best) return 0;
      sum += best;
    }
    return sum;
  };
  const ranked = (forgive: boolean) => items
    .map((item) => ({ item, score: score(item, forgive) }))
    .filter((found) => found.score > 0)
    .sort((a, b) => b.score - a.score)
    .map((found) => found.item);
  const found = ranked(false);
  return found.length ? found : ranked(true);
}
