/** The spaces of a row, a column or a grid. Pull one, and all follow. */

import type { CSSProperties } from "react";
import type { Frame } from "../draw.ts";
import { MM } from "../geometry.ts";
import { boxAround, useNow, useView } from "../session.ts";
import { gapOf } from "./tidy.ts";
import { standOf } from "./together.ts";

/** In pixels. A shorter side has no room for the mark, but it can be pulled too. */
const ROOM = 28;

export function Spaces({ frames, page }: { frames: Frame[]; page: { w: number; h: number } }) {
  const acting = useNow((s) => s.acting);
  const scale = useView((v) => v.scale);
  const pulled = acting === "space";
  const stand = acting && !pulled ? null : standOf(frames);
  if (!stand?.isTidy) return null;
  const all = boxAround(frames);
  return (["x", "y"] as const).flatMap((axis) => {
    const tracks = stand.order[axis];
    const gap = gapOf(tracks) ?? 0;
    const [long, across, down] = axis === "x" ? [all.h, page.w, page.h] : [all.w, page.h, page.w];
    const [at, size, from, to, cross] = axis === "x" ? ["left", "width", "top", "height", "y"] as const : ["top", "height", "left", "width", "x"] as const;
    // The mark stands between two elements, and not where the spaces of a grid cross.
    const beside = stand.order[cross];
    const middle = beside[(beside.length - 1) >> 1];
    return tracks.slice(1).map((track, i) => (
      <b
        key={`${axis}${i}`} className="ed-between" data-handle={`gap-${axis}-${i}`} data-axis={axis} data-on={pulled || undefined} data-quiet={long * scale < ROOM || undefined}
        style={{ "--mark": `${((middle.at + middle.size / 2 - all[cross]) / long) * 100}%`, [at]: `${((track.at - gap) / across) * 100}%`, [size]: `${(gap / across) * 100}%`, [from]: `${(all[cross] / down) * 100}%`, [to]: `${(long / down) * 100}%` } as CSSProperties}
      ><small>{(gap / MM).toFixed(1)}</small></b>
    ));
  });
}
