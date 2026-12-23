import type { CSSProperties } from "react";
import type { Problem } from "@bloodmark/core";
import { Icon } from "@bloodmark/react/ui";
import { between, type Size } from "./layout";
import type { Place } from "./places";
import { inWords } from "./problems";
import type { Area } from "./words";

/** A box in shares of the page, so it stays in place while the page grows. */
const onPage = ({ x, y, w, h }: Area, page: Size): CSSProperties => ({ inset: [y / page.h, 1 - (x + w) / page.w, 1 - (y + h) / page.h, x / page.w].map((share) => `${share * 100}%`).join(" ") });
const isCell = ({ spot }: Place) => spot.column !== undefined || undefined;

/** Something that is printed differently since the last key. */
export type Fresh = { key: number; page: number; box: Area; at: number };

/** Blue pencil on the page: what just changed, what the pointer is on, and what is selected. It never prints. An element that prints many times gets its lines once. */
export function Outlines({ page, lit, picked, fresh }: { page: Size; lit: Place[]; picked: Place[]; fresh: Fresh[] }) {
  const isPicked = ({ box }: Place) => picked.some((one) => one.box.x === box.x && one.box.y === box.y && one.box.w === box.w && one.box.h === box.h);
  return (
    <div className="pg-pencil" aria-hidden="true">
      {fresh.map(({ key, box }) => <i key={key} className="pg-fresh" style={onPage(box, page)} />)}
      {lit.filter((place) => !isPicked(place)).map((place, i) => <i key={i} className="pg-hover" data-cell={isCell(place)} style={onPage(place.box, page)} />)}
      {picked.map((place, i) => <i key={i} className={picked.findIndex((one) => one.box.id === place.box.id) === i ? "pg-pick" : "pg-also"} data-cell={isCell(place)} style={onPage(place.box, page)} />)}
    </div>
  );
}

export type Note = { place: Place; problems: Problem[] };

/** Notes at the edge of the page, next to the places with a problem. */
export function Notes({ page, scale, notes, onPick }: { page: Size; scale: number; notes: Note[]; onPick: (place: Place) => void }) {
  let free = -Infinity;
  const middle = ({ place: { box } }: Note) => between(box.y + box.h / 2, 0, page.h);
  return notes.toSorted((a, b) => middle(a) - middle(b)).map((note) => {
    const { place, problems } = note;
    const top = Math.max(middle(note) * scale, free);
    free = top + 26;
    const error = problems.some((problem) => problem.level === "error");
    const text = problems.map(inWords).join(" ");
    return (
      <button
        key={JSON.stringify(place.spot)} type="button" className="pg-note" data-level={error ? "error" : "warning"} style={{ top: `${(top / (page.h * scale)) * 100}%` }}
        aria-label={`${error ? "Error" : "Warning"}: ${text}`} data-tip={text} onClick={() => onPick(place)}
      ><Icon name={error ? "problem" : "warning"} /></button>
    );
  });
}
