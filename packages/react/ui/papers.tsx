/** Small pages that stand on the desk, all in one scale, so a ticket is small next to a poster. */

import { useEffect, useRef, useState, type CSSProperties, type KeyboardEvent, type ReactNode } from "react";
import { paintPage, type Picture } from "@bloodmark/core";
import { arrows } from "./layers";

const A4: [number, number] = [595.28, 841.89];

/** Left and right go to the next paper, up and down to the closest one in the next row. */
function walk(event: KeyboardEvent<HTMLElement>) {
  const papers = [...event.currentTarget.querySelectorAll<HTMLElement>(".bm-standing")];
  const way = event.key === "ArrowDown" ? 1 : event.key === "ArrowUp" ? -1 : 0;
  if (!way) return void arrows(event, papers, "ArrowLeft", "ArrowRight");
  const place = (paper: HTMLElement) => { const { left, bottom, width } = paper.getBoundingClientRect(); return { x: left + width / 2, y: bottom * way }; };
  const from = place(document.activeElement as HTMLElement);
  const beyond = papers.map((paper) => ({ paper, ...place(paper) })).filter(({ y }) => y > from.y + 4);
  const row = Math.min(...beyond.map(({ y }) => y));
  const [next] = beyond.filter(({ y }) => y < row + 4).sort((a, b) => Math.abs(a.x - from.x) - Math.abs(b.x - from.x));
  if (!next) return;
  event.preventDefault();
  next.paper.focus();
}

/** A row of papers that stand on one line, or more rows when there are many. */
export function Papers({ label, className = "", children }: { label: string; className?: string; children: ReactNode }) {
  return <div className={`bm-papers ${className}`} role="group" aria-label={label} onKeyDown={walk}>{children}</div>;
}

/** One paper to begin with. `draw` gives the picture of its page, `onTake` gets the paper itself, so that it can grow into the large page. */
export function Standing({ name, note, size: [w, h] = A4, draw, turned, focus, onTake, children }: {
  name: string; note?: ReactNode; size?: [number, number]; draw?: () => Promise<Picture | null>;
  /** Lies on its long side. Only for a paper with nothing on it. */
  turned?: boolean;
  /** Has the focus when the row appears. */
  focus?: boolean;
  onTake: (paper: HTMLElement) => void; children?: ReactNode;
}) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  const [ready, setReady] = useState(false);
  useEffect(() => {
    if (focus) button.current!.focus({ preventScroll: true });
    let gone = false;
    draw?.().then((picture) => {
      if (gone || !picture) return;
      // At least two pixels for each one on the screen, because the paper grows when people take it.
      paintPage(canvas.current!, picture, 0, canvas.current!.clientWidth / picture.pages[0].w, Math.max(2, devicePixelRatio));
      setReady(true);
    }, () => undefined);
    return () => { gone = true; };
  }, []);
  return (
    <button ref={button} type="button" className="bm-standing" data-turned={turned || undefined} style={{ "--w": w, "--h": h } as CSSProperties} onClick={() => onTake(button.current!.firstElementChild as HTMLElement)}>
      <span className="bm-small" data-ready={ready || undefined}>{draw ? <canvas ref={canvas} /> : children}</span>
      <b>{name}</b>
      <small>{note}</small>
    </button>
  );
}

const nextTurn = () => new Promise((next) => { setTimeout(next); });
/** A small paper grows into the large one while the page around it changes, so it is clear where it went. */
export async function grow(from: HTMLElement, to: () => HTMLElement | null, change: () => unknown) {
  if (!document.startViewTransition || matchMedia("(prefers-reduced-motion: reduce)").matches) return void (await change());
  const name = (paper: HTMLElement | null, value: string) => paper?.style.setProperty("view-transition-name", value);
  name(from, "sheet");
  const move = document.startViewTransition(async () => {
    name(from, "none");
    await change();
    await nextTurn();
    name(to(), "sheet");
  });
  await move.finished.catch(() => undefined);
  name(to(), "none");
}
