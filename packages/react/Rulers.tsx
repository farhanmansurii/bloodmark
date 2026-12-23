/** Rulers in millimetres on two sides of a page. Everything is a share of the page, so the ticks stay exact and sharp while it grows. */

import { memo } from "react";
import { meets, MM, round } from "./geometry.ts";
import { boxAround, useNow, useSession, useView } from "./session.ts";

type Axis = "x" | "y";

/** Which ticks there is room for, in mm. `from` is the size of one millimetre on the screen, in pixels. */
const STEPS = [
  { from: 5.5, short: 1, middle: 5, long: 10 },
  { from: 1.2, short: 5, middle: 10, long: 50 },
  { from: 0, short: 10, middle: 50, long: 50 },
];

const Ticks = memo(function Ticks({ axis, length, step }: { axis: Axis; length: number; step: number }) {
  const { short, middle, long } = STEPS[step];
  let path = "";
  for (let mm = 0; mm * MM <= length + 0.01; mm += short) {
    const at = round(mm * MM, 3);
    const size = mm % long ? (mm % middle ? 4 : 7) : 12;
    path += axis === "x" ? `M${at} 12v-${size}` : `M12 ${at}h-${size}`;
  }
  return <svg viewBox={axis === "x" ? `0 0 ${length} 12` : `0 0 12 ${length}`} preserveAspectRatio="none"><path d={path} vectorEffect="non-scaling-stroke" /></svg>;
});

/** The part of the ruler that the selection covers. While a drag runs, the place of both ends stands beside it. */
function Ruler({ axis, length, step, part }: { axis: Axis; length: number; step: number; part: { from: number; size: number; ends: boolean } | null }) {
  const { desk } = useSession();
  const { long } = STEPS[step];
  const share = (at: number) => `${(at / length) * 100}%`;
  const numbers: number[] = [];
  for (let mm = axis === "x" ? 0 : long; mm * MM <= length; mm += long) numbers.push(mm);
  const [start, size] = axis === "x" ? ["left", "width"] : ["top", "height"];
  /** Two numbers on one place cannot be read. The moving one wins. */
  const covered = (mm: number) => {
    if (!part?.ends) return false;
    const { scale } = desk.view.now;
    const [at, before, after] = [mm * MM * scale, part.from * scale, (part.from + part.size) * scale];
    const own = axis === "x" ? { x: at + 2, y: 0, w: 24, h: 1 } : { x: at - 16, y: 0, w: 16, h: 1 };
    const room = axis === "x" ? 40 : 16;
    return meets(own, { x: before - room, y: 0, w: room, h: 1 }) || meets(own, { x: after, y: 0, w: room, h: 1 });
  };
  return (
    <div className="ed-ruler" data-axis={axis}>
      <Ticks axis={axis} length={length} step={step} />
      {numbers.map((mm) => <span key={mm} style={{ [start]: share(mm * MM) }} hidden={covered(mm)}>{mm}</span>)}
      {part && (
        <i style={{ [start]: share(part.from), [size]: share(part.size) }}>
          {part.ends && <><b>{(part.from / MM).toFixed(1)}</b><b>{((part.from + part.size) / MM).toFixed(1)}</b></>}
        </i>
      )}
    </div>
  );
}

export function Rulers({ index }: { index: number }) {
  const session = useSession();
  const page = useNow((s) => s.doc.pages[index]);
  useNow((s) => s.photos);
  useNow((s) => s.ready);
  const selection = useNow((s) => s.selection);
  const ends = useNow((s) => s.acting !== null && s.acting !== "pick" && s.acting !== "order");
  const step = useView((v) => STEPS.findIndex(({ from }) => v.scale * MM >= from));
  const { w, h } = session.sizeOf(page);
  const drawn = session.page(index);
  const picked = drawn ? selection.flatMap((id) => drawn.frames.get(id) ?? []) : [];
  const box = picked.length ? boxAround(picked) : null;
  return (
    <div className="ed-rulers" aria-hidden="true">
      <Ruler axis="x" length={w} step={step} part={box && { from: box.x, size: box.w, ends }} />
      <Ruler axis="y" length={h} step={step} part={box && { from: box.y, size: box.h, ends }} />
    </div>
  );
}
