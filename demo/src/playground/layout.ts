/** Where the pages lie on the desk. The pages grow and shrink, the space between them does not. */

export type Size = { w: number; h: number };
export type Place = Size & { x: number; y: number };
export type Edges = { side: number; top: number; gap: number; bottom: number };
/** A point of a page. What lies beside the page keeps its distance in pixels. */
export type Anchor = { page: number; x: number; y: number; dx: number; dy: number };

export const between = (value: number, low: number, high: number) => Math.min(high, Math.max(low, value));

/** The pages below each other. What is smaller than the room lies in the middle of it. */
export function arrange(sizes: Size[], scale: number, room: Size, edges: Edges, ratio = 1): Size & { places: Place[] } {
  // Whole device pixels, or the browser blurs the canvas.
  const snap = (value: number) => Math.round(value * ratio) / ratio;
  const w = Math.max(room.w, snap(Math.max(...sizes.map((size) => size.w)) * scale) + 2 * edges.side);
  const h = sizes.reduce((sum, size) => sum + snap(size.h * scale), edges.top + edges.gap * (sizes.length - 1) + edges.bottom);
  let y = edges.top + snap(Math.max(0, room.h - h) / 2);
  const places = sizes.map((size) => {
    const place = { x: snap((w - size.w * scale) / 2), y, w: snap(size.w * scale), h: snap(size.h * scale) };
    y += place.h + edges.gap;
    return place;
  });
  return { w, h: Math.max(room.h, h), places };
}

export function anchorAt(places: Place[], scale: number, x: number, y: number): Anchor {
  const below = places.findIndex((place, i) => y < (place.y + place.h + (places[i + 1]?.y ?? Infinity)) / 2);
  const page = below < 0 ? places.length - 1 : below;
  const { x: left, y: top, w, h } = places[page];
  const inX = between(x - left, 0, w);
  const inY = between(y - top, 0, h);
  return { page, x: inX / scale, y: inY / scale, dx: x - left - inX, dy: y - top - inY };
}

export function pointOf({ page, x, y, dx, dy }: Anchor, places: Place[], scale: number) {
  return { x: places[page].x + x * scale + dx, y: places[page].y + y * scale + dy };
}

/** The next box in the direction of an arrow key. A box straight ahead wins over a closer one to the side. */
export function nextBox<T extends Place>(from: Place, boxes: T[], key: string): T | undefined {
  const [x, y, w, h] = key === "ArrowUp" || key === "ArrowDown" ? (["y", "x", "h", "w"] as const) : (["x", "y", "w", "h"] as const);
  const way = key === "ArrowRight" || key === "ArrowDown" ? 1 : -1;
  let best: T | undefined;
  let least = Infinity;
  for (const box of boxes) {
    const ahead = way * (box[x] + box[w] / 2 - from[x] - from[w] / 2);
    if (ahead < 0.5) continue;
    const aside = Math.max(0, box[y] - from[y] - from[h], from[y] - box[y] - box[h]);
    // The next bar of a chart may start a little lower. It stands beside this one all the same, and not below it.
    if (aside && Math.min(box[x] + box[w], from[x] + from[w]) - Math.max(box[x], from[x]) > Math.min(box[w], from[w]) / 2) continue;
    // The cells of a table touch, so the ones around are equally near. The one in the same row or column wins.
    const far = ahead + aside * 4 + Math.abs(box[y] + box[h] / 2 - from[y] - from[h] / 2) / 10;
    if (far >= least) continue;
    least = far;
    best = box;
  }
  return best;
}

/** Where a sheet comes to rest: at the stop nearest to where its speed, in pixels per second, carries it. A flick never falls back. */
export function restAt(stops: number[], at: number, speed: number): number {
  const ahead = Math.abs(speed) > 350 ? stops.filter((stop) => (stop - at) * speed > 0) : [];
  const goal = at + speed * 0.2;
  return (ahead.length ? ahead : stops).reduce((best, stop) => (Math.abs(stop - goal) < Math.abs(best - goal) ? stop : best));
}

/** Past its ends a sheet follows the finger less and less. */
export function resist(value: number, low: number, high: number): number {
  const over = value - between(value, low, high);
  return value - over + Math.sign(over) * 120 * (1 - 1 / ((Math.abs(over) * 0.55) / 120 + 1));
}
