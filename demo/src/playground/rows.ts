/** Moves the rows of a list on screen. React draws nothing until the drop, so a drag follows the pointer. */

const SETTLE = { duration: 160, easing: "cubic-bezier(0.23, 1, 0.32, 1)" };
const calm = () => matchMedia("(prefers-reduced-motion: reduce)").matches;

/** Drags a row by its grip. `drop` gets the new place and must draw at once. */
export function dragRow(event: React.PointerEvent<HTMLElement>, drop: (from: number, to: number) => void) {
  if (event.button || !event.isPrimary) return;
  const grip = event.currentTarget;
  const row = grip.closest<HTMLElement>("[data-row]")!;
  const list = row.parentElement!;
  const scroller = row.closest<HTMLElement>("[data-scroller]")!;
  const all = [...list.children] as HTMLElement[];
  const from = all.indexOf(row);
  const boxes = all.map((el) => ({ top: el.offsetTop, height: el.offsetHeight }));
  const { top, height } = boxes[from];
  const end = boxes.at(-1)!;
  const start = event.clientY + scroller.scrollTop;
  let y = event.clientY;
  let to = from;
  let frame = 0;

  function place() {
    const edge = scroller.getBoundingClientRect();
    const pull = y < edge.top + 56 ? y - edge.top - 56 : y > edge.bottom - 40 ? y - edge.bottom + 40 : 0;
    if (pull) scroller.scrollTop += pull / 5;
    const by = Math.min(end.top + end.height - top - height, Math.max(boxes[0].top - top, y + scroller.scrollTop - start));
    row.style.transform = `translateY(${by}px)`;
    const middle = top + by + height / 2;
    to = from;
    all.forEach((el, i) => {
      if (i === from) return;
      const passed = i > from ? middle > boxes[i].top + boxes[i].height / 2 : middle < boxes[i].top + boxes[i].height / 2;
      if (passed) to += i > from ? 1 : -1;
      const shift = passed ? `translateY(${i > from ? -height : height}px)` : "";
      if (el.style.transform !== shift) el.style.transform = shift;
    });
    frame = requestAnimationFrame(place);
  }
  const move = (e: PointerEvent) => { y = e.clientY; };
  const key = (e: KeyboardEvent) => { if (e.key === "Escape") stop(false); };
  const up = () => stop(true);
  const lost = () => stop(false);

  function stop(keep: boolean) {
    cancelAnimationFrame(frame);
    grip.removeEventListener("pointermove", move);
    grip.removeEventListener("pointerup", up);
    grip.removeEventListener("lostpointercapture", lost);
    removeEventListener("keydown", key, true);
    const seen = row.getBoundingClientRect().top;
    list.removeAttribute("data-sorting");
    for (const el of all) el.style.transform = "";
    if (keep && to !== from) drop(from, to);
    const settled = row.animate([{ transform: `translateY(${seen - row.getBoundingClientRect().top}px)` }, { transform: "none" }], calm() ? 0 : SETTLE);
    settled.onfinish = () => row.removeAttribute("data-drag");
  }

  grip.setPointerCapture(event.pointerId);
  grip.addEventListener("pointermove", move);
  grip.addEventListener("pointerup", up);
  grip.addEventListener("lostpointercapture", lost);
  addEventListener("keydown", key, true);
  row.setAttribute("data-drag", "");
  list.setAttribute("data-sorting", "");
  place();
}

/** Lets the rows below slide into the gap that a removed row leaves. It starts from where they are now, so it can be interrupted. */
export function closeGap(list: HTMLElement, change: () => void) {
  const before = new Map([...list.children].map((el) => [el, el.getBoundingClientRect().top]));
  change();
  if (calm()) return;
  for (const el of list.children) {
    const by = (before.get(el) ?? NaN) - el.getBoundingClientRect().top;
    if (by) el.animate([{ transform: `translateY(${by}px)` }, { transform: "none" }], SETTLE);
  }
}
