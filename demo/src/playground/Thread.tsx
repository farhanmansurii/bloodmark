import { useEffect, useLayoutEffect, useRef } from "react";
import { get, useStore } from "./store";
import { phone, useMedia, useView } from "./view";
import { free } from "./words";

const BEND = 10;
/** The strip with the name of the file lies over the top of the pages. */
const STRIP = 52;

/** Along, around two soft corners, and along again. */
export function way(x: number, y: number, turn: number, toX: number, toY: number): string {
  const down = Math.sign(toY - y);
  const bend = Math.min(BEND, Math.abs(toY - y) / 2);
  return `M${x} ${y}H${turn - bend}Q${turn} ${y} ${turn} ${y + down * bend}V${toY - down * bend}Q${turn} ${toY} ${turn + bend} ${toY}H${toX}`;
}

/** The row in the form for a piece of data, and the part of the form that is in view. */
function rowFor(field: string | null, root: Element) {
  const at = field && root.querySelector(`.pg-form [data-path="${CSS.escape(field)}"]`);
  if (!at) return;
  const row = (at.closest(".pg-row, .pg-line") ?? at).getBoundingClientRect();
  const view = at.closest(".pg-form")!.getBoundingClientRect();
  // A long text may be in view only in part.
  const top = Math.max(row.top, view.top);
  const bottom = Math.min(row.bottom, view.bottom);
  return bottom - top > 8 ? (top + bottom) / 2 : undefined;
}

/** A blue line from the field with the focus to the place where it prints. It joins the lower or the upper line of the mark there, where it crosses no other words. */
export function Thread() {
  const small = useMedia(phone);
  const svg = useRef<SVGSVGElement>(null);
  const frame = useRef(0);
  // Typing, zooming and other pages all move one of its ends.
  useStore((s) => s);
  useView((v) => v);

  function draw() {
    const line = svg.current;
    if (!line) return;
    line.removeAttribute("data-on");
    const root = line.parentElement!;
    const y = rowFor(get().field, root);
    if (y === undefined) return;

    const desk = root.querySelector(".pg-scroll")!.getBoundingClientRect();
    const left = root.querySelector(".pg-panel")!.getBoundingClientRect().right + 7;
    for (const mark of root.querySelectorAll(".pg-pick")) {
      const box = mark.getBoundingClientRect();
      const holder = mark.closest<HTMLElement>(".pg-paper")!;
      const paper = holder.getBoundingClientRect();
      const page = get().picture?.pages[Number(holder.dataset.page)];
      const inPoints = page ? page.w / paper.width : 1;
      const clear = (edge: number) => !page || free(page, (edge - paper.top) * inPoints, 0, (box.left - paper.left) * inPoints - 1);
      const edges = [box.bottom + 3.5, box.top - 3.5];
      const turn = left + Math.max(BEND + 4, (paper.left - left) * 0.42);
      const to = { x: box.left - 10, y: edges.find(clear) ?? edges[0] };
      if (to.y < desk.top + STRIP || to.y > desk.bottom || to.x < turn + BEND || to.x > desk.right) continue;
      const { left: x0, top: y0 } = root.getBoundingClientRect();
      const [dot, sheet, ...lines] = line.querySelectorAll("circle, rect, path");
      const d = way(left - x0, y - y0, turn - x0, to.x - x0, to.y - y0);
      for (const path of lines) path.setAttribute("d", d);
      for (const [name, value] of Object.entries({ x: paper.left - x0, y: paper.top - y0, width: paper.width, height: paper.height })) sheet.setAttribute(name, String(value));
      dot.setAttribute("cx", String(left - x0));
      dot.setAttribute("cy", String(y - y0));
      line.setAttribute("data-on", "");
      return;
    }
  }
  function later() {
    cancelAnimationFrame(frame.current);
    frame.current = requestAnimationFrame(draw);
  }
  useLayoutEffect(later);
  useEffect(() => {
    if (small) return;
    const size = new ResizeObserver(later);
    for (const part of svg.current!.parentElement!.querySelectorAll(".pg-panel, .pg-scroll")) size.observe(part);
    document.addEventListener("scroll", later, true);
    return () => {
      size.disconnect();
      document.removeEventListener("scroll", later, true);
      cancelAnimationFrame(frame.current);
    };
  }, [small]);

  // On a phone the form covers the page.
  if (small) return null;
  return (
    <svg className="pg-thread" ref={svg} aria-hidden="true">
      <circle r="3" />
      <clipPath id="pg-thread-paper"><rect /></clipPath>
      <path />
      <g clipPath="url(#pg-thread-paper)"><path /><path /></g>
    </svg>
  );
}
