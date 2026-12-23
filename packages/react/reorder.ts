/** Dragging a row by its grip. A line shows where it lands. */

/** A place between two rows, in pixels from the top of the list. */
export type Gap = { y: number; index: number };

/** `show` gets the nearest place with each change, and `drop` the last one. Escape takes it back. */
export function pullRow(press: PointerEvent, list: HTMLElement, gaps: Gap[], show: (gap: Gap | null) => void, drop: (index: number) => void) {
  const stop = new AbortController();
  const on = { signal: stop.signal };
  const view = list.closest(".ed-body")!;
  let y = press.clientY;
  let now: Gap | null = null;
  let frame = 0;
  const find = () => {
    const at = y - list.getBoundingClientRect().top;
    const next = gaps.reduce((best, gap) => (Math.abs(gap.y - at) < Math.abs(best.y - at) ? gap : best));
    if (next !== now) show((now = next));
  };
  /** The list scrolls while the pointer is at its edge. */
  const scroll = () => {
    frame = requestAnimationFrame(scroll);
    const { top, bottom } = view.getBoundingClientRect();
    const by = y < top + 28 ? y - top - 28 : y > bottom - 28 ? y - bottom + 28 : 0;
    if (!now || !by) return;
    view.scrollBy({ top: by / 4 });
    find();
  };
  const end = (keep: boolean) => {
    stop.abort();
    cancelAnimationFrame(frame);
    show(null);
    if (keep && now) drop(now.index);
  };
  addEventListener("pointermove", (event) => {
    if (event.pointerId !== press.pointerId) return;
    y = event.clientY;
    if (now || Math.abs(y - press.clientY) > 3) find();
  }, on);
  addEventListener("pointerup", (event) => { if (event.pointerId === press.pointerId) end(true); }, on);
  addEventListener("pointercancel", (event) => { if (event.pointerId === press.pointerId) end(false); }, on);
  addEventListener("keydown", (event) => {
    if (event.key !== "Escape") return;
    event.preventDefault();
    event.stopPropagation();
    end(false);
  }, { ...on, capture: true });
  scroll();
}
