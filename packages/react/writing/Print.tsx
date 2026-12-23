/** The text that people type in, in front of its page. The engine prints it with every letter, so nothing moves when they begin and when they are done. */

import { useLayoutEffect, useRef } from "react";
import { paintPage } from "@bloodmark/core";
import { sizeOf } from "../words.ts";
import type { Drawn, Frame } from "../draw.ts";
import { union } from "../geometry.ts";
import { boxOnPage, useSession, useView } from "../session.ts";

export function Print({ index, page, frame }: { index: number; page: Drawn; frame: Frame }) {
  const { desk } = useSession();
  const canvas = useRef<HTMLCanvasElement>(null);
  const scale = useView((v) => v.painted);
  // A long text gets its paint only where people look.
  useView((v) => v.rest);
  const { ink } = page.leaves.find(({ el }) => el === frame.el)!;
  const view = desk.sight(index);
  const box = union([boxOnPage(frame), frame.ink]);
  // Accents, and a colour behind the words, go over the box.
  const more = sizeOf(frame.el);
  const cut = (from: number, size: number, start: number, room: number) => {
    const unit = scale * devicePixelRatio;
    const low = Math.floor(Math.max(from - more, (start - room / 2) / scale) * unit) / unit;
    return [low, Math.max(1, Math.ceil((Math.min(from + size + more, (start + 1.5 * room) / scale) - low) * unit)) / unit];
  };
  const [x, w] = cut(box.x, box.w, view.x, view.w);
  const [y, h] = cut(box.y, box.h, view.y, view.h);
  useLayoutEffect(() => {
    paintPage(canvas.current!, { pages: [{ w: page.w, h: page.h, ops: ink.ops }], gradients: ink.gradients, bitmaps: ink.bitmaps }, 0, scale, devicePixelRatio, { x, y, w, h }, false);
  }, [ink, scale, x, y, w, h]);
  const share = (part: number, whole: number) => `${(part / whole) * 100}%`;
  return <canvas ref={canvas} className="ed-print" aria-hidden="true" style={{ left: share(x, page.w), top: share(y, page.h), width: share(w, page.w), height: share(h, page.h) }} />;
}
