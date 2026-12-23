/** One page on the desk. The desk gives it its place and its size. */

import { useLayoutEffect, useRef, type ReactNode } from "react";
import { paintPage } from "@bloodmark/core";
import { useNow, useSession, useView } from "./session.ts";

/** Canvas pixels for one page: sharp up to 150% on a Retina screen. More would not fit in the memory of a phone. */
const ROOM = 8e6;

export function Paper({ index, count, near, children }: { index: number; count: number; near: boolean; children?: ReactNode }) {
  const session = useSession();
  const { t } = session;
  // These change what a page shows.
  useNow((s) => s.doc.pages[index]);
  useNow((s) => s.doc.every_page);
  useNow((s) => s.photos);
  useNow((s) => s.ready);
  const whole = useRef<HTMLCanvasElement>(null);
  const part = useRef<HTMLCanvasElement>(null);
  const scale = useView((v) => v.painted);
  const rest = useView((v) => v.rest);
  const typing = useNow((s) => (s.typing && session.pageOf(s.typing) === index ? s.typing : null));
  // The text that people type in stands in front of the page, see `writing/Print.tsx`.
  const drawn = near ? session.page(index, undefined, typing) : null;
  const picture = drawn?.picture;
  const { w, h } = drawn ?? session.sizeOf(session.now.doc.pages[index]);
  const fine = Math.sqrt(ROOM / (w * h)) / scale;
  const big = fine < devicePixelRatio;

  useLayoutEffect(() => {
    if (picture && whole.current) paintPage(whole.current, picture, 0, scale, Math.min(fine, devicePixelRatio));
  }, [picture, scale, near]);

  // A large page gets its sharp paint only where people look.
  useLayoutEffect(() => {
    const canvas = part.current;
    if (!canvas || !picture) return;
    canvas.hidden = !big;
    if (!big) return;
    const paper = canvas.parentElement!.getBoundingClientRect();
    const view = canvas.closest(".ed-scroll")!.getBoundingClientRect();
    const unit = scale * devicePixelRatio;
    const inPoints = (from: number, to: number, most: number) => {
      const start = Math.floor(Math.max(0, from / scale) * unit) / unit;
      return [start, Math.min(most, to / scale) - start];
    };
    const [x, width] = inPoints(view.left - paper.left - view.width / 4, view.right - paper.left + view.width / 4, w);
    const [y, height] = inPoints(view.top - paper.top - view.height / 4, view.bottom - paper.top + view.height / 4, h);
    canvas.hidden = width <= 0 || height <= 0;
    if (canvas.hidden) return;
    Object.assign(canvas.style, { left: `${(x / w) * 100}%`, top: `${(y / h) * 100}%`, width: `${(width / w) * 100}%`, height: `${(height / h) * 100}%` });
    paintPage(canvas, picture, 0, scale, devicePixelRatio, { x, y, w: width, h: height });
  }, [picture, scale, near, rest, big]);

  const name = `${t("Page")} ${index + 1}`;
  return (
    <div className="ed-paper" data-page={index}>
      {count > 1 && <span className="ed-number">{name} {t("of")} {count}</span>}
      {near && <canvas ref={whole} role="img" aria-label={name} data-empty={!picture || undefined} />}
      {near && <canvas ref={part} className="ed-part" aria-hidden="true" hidden />}
      {children}
    </div>
  );
}
