/** The buttons for the look of the words. They float at the text while people type in it. */

import { useLayoutEffect, useRef } from "react";
import { ColorButton } from "../ColorField";
import { FOOT, HEAD } from "../desk.ts";
import type { Frame } from "../draw.ts";
import { between, union } from "../geometry.ts";
import { FormatBar } from "../RichText";
import { boxOnPage, useNow, useSession, useView } from "../session.ts";
import { PLAIN, type Writer } from "../writer.ts";
import { Add, Align, Highlight, Letters } from "./parts";

/** Between the bar and the words, and between the bar and the edge of the view. */
const GAP = 8;

export function Format({ writer, frame, asks, onAsk }: { writer: Writer; frame: Frame; asks: boolean; onAsk: (asks: boolean) => void }) {
  const session = useSession();
  const { t } = session;
  const look = useNow((s) => s.look) ?? PLAIN;
  const scale = useView((v) => v.scale);
  useView((v) => v.rest);
  const bar = useRef<HTMLDivElement>(null);

  // Above the words, or below them when there is no room, and always in view.
  useLayoutEffect(() => {
    const own = bar.current!;
    const scroller = own.closest<HTMLElement>(".ed-scroll")!;
    const words = union([boxOnPage(frame), frame.ink]);
    const place = () => {
      const paper = own.parentElement!.getBoundingClientRect();
      const view = scroller.getBoundingClientRect();
      // Without the scrollbar.
      const wide = scroller.clientWidth;
      own.style.maxWidth = `${wide - 2 * GAP}px`;
      const [w, h] = [own.offsetWidth, own.offsetHeight];
      const [high, low] = [view.top + HEAD, view.bottom - FOOT - h];
      const above = paper.top + words.y * scale - GAP - h;
      const below = paper.top + (words.y + words.h) * scale + GAP;
      const x = between(paper.left + words.x * scale, view.left + GAP, view.left + wide - GAP - w) - paper.left;
      const y = between(above < high && below <= low ? below : above, high, low) - paper.top;
      own.style.translate = `${Math.round(x)}px ${Math.round(y)}px`;
    };
    place();
    scroller.addEventListener("scroll", place, { passive: true });
    return () => scroller.removeEventListener("scroll", place);
  });

  return (
    <div className="ed-format" data-words="" ref={bar} onMouseDown={(e) => { if (!(e.target as Element).closest("input, .ed-picker")) e.preventDefault(); }}>
      <FormatBar writer={writer} look={look} asks={asks} onAsk={onAsk} t={t} before={<Letters {...{ writer, look, frame }} />} after={<><Align {...{ writer, look, frame }} /><span className="bm-format-rule" /><Add {...{ writer, frame }} /></>}>
        <ColorButton tip label={t("Colour of the words")} value={look.color === "" ? frame.el.color ?? "#000000" : look.color} onChange={(color, done) => writer.style({ color }, done)} />
        <Highlight writer={writer} look={look} />
      </FormatBar>
    </div>
  );
}
