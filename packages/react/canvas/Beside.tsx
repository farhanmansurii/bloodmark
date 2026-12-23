/** Stands 12px above a box on a page, or below it when there is no room, and never over it. It goes with the page. */

import { useLayoutEffect, useRef, type ComponentProps } from "react";
import { between, meets, type Rect } from "../geometry.ts";
import { useSession, useView } from "../session.ts";

const GAP = 12;
/** Between the bar and the edges of the view. */
const EDGE = 8;

/** `clear` is more room for the handles of the element, in pixels above and below its box. */
export function Beside({ page, box, clear = [0, 0], children, ...rest }: Omit<ComponentProps<"div">, "ref"> & { page: number; box: Rect; clear?: [number, number] }) {
  const session = useSession();
  const { desk } = session;
  const scale = useView((v) => v.scale);
  const own = useRef<HTMLDivElement>(null);
  const { x, y, w, h } = box;
  useLayoutEffect(() => {
    const bar = own.current!;
    const place = () => {
      const view = desk.sight(page);
      const [wide, high] = [bar.offsetWidth, bar.offsetHeight];
      const [top, bottom] = [y * scale, (y + h) * scale];
      const fits = (at: number) => at >= view.y + EDGE && at + high <= view.y + view.h - EDGE;
      const above = top - GAP - clear[0] - high;
      // A box that is larger than the view has room only inside.
      const at = [above, bottom + GAP + clear[1]].find(fits) ?? Math.max(view.y + EDGE, top + GAP);
      const left = between((x + w / 2) * scale - wide / 2, view.x + EDGE, view.x + view.w - EDGE - wide);
      const snap = (value: number) => Math.round(value * devicePixelRatio) / devicePixelRatio;
      bar.style.translate = `${snap(left)}px ${snap(at)}px`;
      bar.dataset.side = at === above ? "above" : "below";
      bar.toggleAttribute("data-out", !meets(view, { x: x * scale, y: top, w: w * scale || 1, h: bottom - top || 1 }));
    };
    // A button must not run away from the pointer that is on it, such as "Larger" while the text grows.
    const settle = () => { if (!bar.dataset.side || session.now.acting || !bar.matches(":hover")) place(); };
    settle();
    const scroller = bar.closest(".ed-scroll")!;
    const stop = new AbortController();
    scroller.addEventListener("scroll", place, { passive: true, signal: stop.signal });
    bar.addEventListener("pointerleave", place, { signal: stop.signal });
    const size = new ResizeObserver(settle);
    size.observe(bar);
    size.observe(scroller);
    return () => {
      stop.abort();
      size.disconnect();
    };
  }, [page, scale, x, y, w, h, ...clear]);
  // The focus never gets lost with a button that goes away.
  useLayoutEffect(() => {
    const bar = own.current!;
    return () => { if (bar.contains(document.activeElement)) bar.closest<HTMLElement>(".ed-scroll")!.focus({ preventScroll: true }); };
  }, []);
  // A press leaves the focus on the pages, so the keys still belong to what is selected.
  return <div {...rest} ref={own} data-beside="" onMouseDown={(e) => { if (!e.currentTarget.contains((e.target as Element).closest("input, textarea, [tabindex], [contenteditable]"))) e.preventDefault(); }}>{children}</div>;
}
