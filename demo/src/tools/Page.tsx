import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { paintPage, type Picture } from "@bloodmark/core";

/** One page as wide as the room it gets. It is painted when it comes near the window. */
export function Page({ picture, index, w, h, children }: { picture?: Picture; index: number; w: number; h: number; children?: ReactNode }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const [near, setNear] = useState(false);
  const [wide, setWide] = useState(0);
  useEffect(() => {
    const paper = canvas.current!.parentElement!;
    const seen = new IntersectionObserver(([entry]) => setNear(entry.isIntersecting), { rootMargin: "600px" });
    const size = new ResizeObserver(([entry]) => setWide(Math.round(entry.contentRect.width)));
    seen.observe(paper);
    size.observe(paper);
    return () => { seen.disconnect(); size.disconnect(); };
  }, []);
  useLayoutEffect(() => {
    // 8 million dots are sharp on any screen. More would fill the memory of a phone.
    if (near && wide && picture?.pages[index]) paintPage(canvas.current!, picture, index, wide / w, Math.min(devicePixelRatio, Math.sqrt(8e6 * w / h) / wide));
  }, [near, wide, picture, index, w, h]);
  return <div className="tl-paper" style={{ aspectRatio: `${w} / ${h}` }} data-waiting={!picture || undefined}><canvas ref={canvas} aria-hidden="true" />{children}</div>;
}
