/** Carries work from one page of the site to another. Fonts and photos are too large for `sessionStorage`, so the work goes into a cache of its own. */

const CACHE = "bloodmark-handoff";

/** True when the work already goes to another page, so leaving loses nothing. */
export let isLeaving = false;

/** `mark` is the key that the other page looks for. */
export async function handOver(mark: string, work: object, page: string) {
  await (await caches.open(CACHE)).put("/work", new Response(JSON.stringify(work)));
  sessionStorage.setItem(mark, "cache");
  isLeaving = true;
  location.assign(page);
}

/** The text of the work, once. Null when nothing was handed over. */
export async function takeOver(mark: string): Promise<string | null> {
  const text = sessionStorage.getItem(mark);
  sessionStorage.removeItem(mark);
  if (text !== "cache") return text;
  const cache = await caches.open(CACHE), found = await cache.match("/work");
  await cache.delete("/work");
  return found ? found.text() : null;
}
