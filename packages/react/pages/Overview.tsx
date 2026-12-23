/** All pages at a glance, in rows on the desk. Drag to order, double-click goes in. */

import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { useNow, useSession, useSettled } from "../session.ts";
import { boxOf, come } from "./motion.ts";
import { scaleFor } from "./order.ts";
import { Thumbs } from "./Thumbs";

/** Around each picture: the edge of its tile, and the number below. As in pages.css. */
const AROUND = { w: 28, h: 46 };
/** The longest side of a page, in pixels. */
const SIZES: [number, number] = [136, 380];
/** So far a wheel turns with Cmd, or a pinch opens, before people are in a page. */
const NEAR = 40;

export function Overview() {
  const session = useSession();
  const { pages } = useSettled();
  useNow((s) => s.ready);
  const layer = useRef<HTMLDivElement>(null);
  const [room, setRoom] = useState<{ w: number; h: number } | null>(null);
  const sizes = pages.map(session.sizeOf);
  const largest = { w: Math.max(...sizes.map((size) => size.w)), h: Math.max(...sizes.map((size) => size.h)) };

  useLayoutEffect(() => {
    const own = layer.current!;
    const read = () => {
      const { paddingTop, paddingBottom, paddingLeft, paddingRight } = getComputedStyle(own);
      setRoom({ w: own.clientWidth - parseFloat(paddingLeft) - parseFloat(paddingRight), h: own.clientHeight - parseFloat(paddingTop) - parseFloat(paddingBottom) });
    };
    read();
    const watch = new ResizeObserver(read);
    watch.observe(own);
    return () => watch.disconnect();
  }, []);

  // The pages leave the desk for their places here, and go back to it.
  const isReady = room !== null;
  useLayoutEffect(() => {
    if (!isReady) return;
    const own = layer.current!;
    const papers = () => [...own.closest(".ed")!.querySelectorAll<HTMLElement>(".ed-paper")];
    const pictures = () => [...own.querySelectorAll<HTMLElement>(".ed-thumb")];
    const { desk } = session;
    if (desk.byHand) {
      const from = papers().map(boxOf);
      come(pictures().map((picture, i) => ({ own: picture, from: from[i] ?? null, to: boxOf(picture) })));
    }
    own.querySelector<HTMLElement>(".ed-thumbs")!.focus({ preventScroll: true });
    return () => {
      if (!desk.byHand) return;
      const from = pictures().map(boxOf);
      come(papers().flatMap((paper, i) => (from[i] ? [{ own: paper, from: from[i], to: boxOf(paper) }] : [])));
    };
  }, [isReady]);

  useEffect(() => {
    let near = 0;
    const own = layer.current!;
    const wheel = (event: WheelEvent) => {
      if (!event.ctrlKey && !event.metaKey) return;
      event.preventDefault();
      near = event.deltaY < 0 ? near - event.deltaY : 0;
      if (near > NEAR) session.pages.enter(document.elementFromPoint(event.clientX, event.clientY)?.closest<HTMLElement>("[data-id]")?.dataset.id);
    };
    own.addEventListener("wheel", wheel, { passive: false });
    return () => own.removeEventListener("wheel", wheel);
  }, []);

  return <div className="ed-spread" ref={layer} onScroll={(e) => e.currentTarget.toggleAttribute("data-under", e.currentTarget.scrollTop > 0)}>{room && <Thumbs kind="rows" scale={scaleFor(pages.length, largest, room, AROUND, SIZES)} />}</div>;
}
