/** What a drag shows beside the elements: the lines that it stops at, the spaces with their size in mm, and a value at the pointer. */

import { MM } from "../geometry.ts";
import { useNow, useView } from "../session.ts";

/** In pixels. A shorter space has its number beside it. */
const ROOM = { x: 36, y: 52 };

export function Guides({ index, page }: { index: number; page: { w: number; h: number } }) {
  const guides = useNow((s) => s.guides);
  const scale = useView((v) => v.scale);
  return guides.filter((guide) => guide.page === index).map(({ axis, at, from, to, gap, thin }, i) => {
    const across = (value: number) => `${(value / page.w) * 100}%`;
    const down = (value: number) => `${(value / page.h) * 100}%`;
    return (
      <i
        key={i} className="ed-guide" data-axis={axis} data-gap={gap || undefined} data-thin={thin || undefined}
        style={axis === "x" ? { left: across(at), top: down(from), height: down(to - from) } : { top: down(at), left: across(from), width: across(to - from) }}
      >{gap && <small data-beside={(to - from) * scale < ROOM[axis] || undefined}>{((to - from) / MM).toFixed(1)}</small>}</i>
    );
  });
}

/** A value that changes with the pointer stands beside it. Above a finger, where people can see it. */
export function Tag({ index, page }: { index: number; page: { w: number; h: number } }) {
  const tag = useNow((s) => s.tag);
  return tag?.page === index ? <span className="ed-tag" data-finger={tag.finger || undefined} style={{ left: `${(tag.x / page.w) * 100}%`, top: `${(tag.y / page.h) * 100}%` }}>{tag.text}</span> : null;
}
