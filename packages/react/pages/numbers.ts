/** The numbers of pages, counted as the engine counts them. No DOM in here. */

import type { Doc, Page } from "@bloodmark/editor";

/** What a page prints for its own number and for the count of all pages. */
export type Count = { page: number; pages: number };

/** A page with a `number` starts to count again, and the count of all ends before it. */
export function countsOf(pages: Pick<Page, "number">[]): Count[] {
  const counts: Count[] = [];
  let first = 0;
  const close = (end: number) => {
    for (let i = first; i < end; i += 1) counts[i].pages = counts[end - 1].page;
    first = end;
  };
  pages.forEach(({ number }, i) => {
    if (number) close(i);
    counts.push({ page: number || (counts[i - 1]?.page ?? 0) + 1, pages: 0 });
  });
  close(pages.length);
  return counts;
}

/** Puts numbers in place of the runs that stand for them, in JSON from `JSON.stringify`. Words that someone typed look different there, because their quotes have a backslash. */
export const written = (json: string, { page, pages }: Count) => json.replaceAll('"type":"page"', `"text":"${page}"`).replaceAll('"type":"pages"', `"text":"${pages}"`);

/** A page with everything that it prints, so its numbers stay when other pages are left out. */
export function whole({ pages, every_page }: Doc, at: number): Page {
  const { plain, number, ...page } = pages[at];
  const elements = [...(plain ? [] : every_page?.elements ?? []), ...page.elements];
  return JSON.parse(written(JSON.stringify({ ...page, elements }), countsOf(pages)[at]));
}
