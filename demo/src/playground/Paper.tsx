import { useLayoutEffect, useRef, type ReactNode } from "react";
import { paintPage, type Picture } from "@bloodmark/core";
import { CropMarks } from "@bloodmark/react/ui";
import { A4 } from "./desk";
import { useView } from "./view";

/** Canvas pixels for one page: sharp up to 150% on a Retina screen. More would not fit in the memory of a phone. */
const ROOM = 8e6;

/**
 * One page on the desk. The desk gives it its place and its size.
 * It is painted when it is near the view, and once more when it comes to rest at another size.
 */
export function Paper({ picture, index, count, near, children }: { picture: Picture | null; index: number; count: number; near: boolean; children?: ReactNode }) {
  const whole = useRef<HTMLCanvasElement>(null);
  const part = useRef<HTMLCanvasElement>(null);
  const scale = useView((v) => v.painted);
  const rest = useView((v) => v.rest);
  const { w, h } = picture?.pages[index] ?? A4;
  const fine = Math.sqrt(ROOM / (w * h)) / scale;
  const big = fine < devicePixelRatio;

  useLayoutEffect(() => {
    if (picture && whole.current) paintPage(whole.current, picture, index, scale, Math.min(fine, devicePixelRatio));
  }, [picture, index, scale, near]);

  // A large page gets its sharp paint only where people look.
  useLayoutEffect(() => {
    const canvas = part.current;
    if (!canvas || !picture) return;
    canvas.hidden = !big;
    if (!big) return;
    const paper = canvas.parentElement!.getBoundingClientRect();
    const view = canvas.closest(".pg-scroll")!.getBoundingClientRect();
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
    paintPage(canvas, picture, index, scale, devicePixelRatio, { x, y, w: width, h: height });
  }, [picture, index, scale, near, rest, big]);

  return (
    <div className="pg-paper" data-page={index}>
      <CropMarks />
      {count > 1 && <span className="pg-number">Page {index + 1}</span>}
      {near && <canvas ref={whole} role="img" aria-label={`Page ${index + 1}`} />}
      {near && <canvas ref={part} className="pg-part" aria-hidden="true" hidden />}
      {children}
    </div>
  );
}
