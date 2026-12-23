/** The people, tags or fields that fit the letters behind an "@". */

import { useLayoutEffect, useRef } from "react";
import type { MentionItem } from "@bloodmark/editor";
import { useSession } from "./session.ts";

/** `place` is the box of the sign that opened the list. */
export function Mentions({ id, items, active, place, onPoint, onPick }: { id: string; items: MentionItem[]; active: number; place: DOMRect; onPoint: (index: number) => void; onPick: (item: MentionItem) => void }) {
  const { t } = useSession();
  const list = useRef<HTMLUListElement>(null);
  const up = place.bottom > innerHeight * 0.6;
  useLayoutEffect(() => list.current!.showPopover(), []);
  useLayoutEffect(() => list.current!.children[active]?.scrollIntoView({ block: "nearest" }), [active]);
  return (
    <ul
      ref={list} id={id} popover="manual" role="listbox" aria-label={t("Mentions")} className="bm-menu ed-mentions"
      style={{ left: Math.min(place.left, innerWidth - 248), top: up ? "auto" : place.bottom + 6, bottom: up ? innerHeight - place.top + 6 : "auto" }}
      // The field keeps the focus, so people can go on typing.
      onPointerDown={(e) => e.preventDefault()}
    >
      {items.map((item, i) => (
        <li key={item.id} id={`${id}-${i}`} role="option" aria-selected={i === active} className="bm-menu-item" onPointerMove={() => onPoint(i)} onClick={() => onPick(item)}>
          <span>{item.label}{item.meta && <small>{item.meta}</small>}</span>
        </li>
      ))}
    </ul>
  );
}
