import { useEffect, useLayoutEffect, useRef, type MouseEvent, type ReactNode } from "react";
import { attachSheet, meet, openTo, STOPS } from "./drawer";
import { followKeyboard } from "./keyboard";
import { Notice } from "./Notice";
import "./sheet.css";
import { phone, useMedia, useView } from "./view";
import { Zoom } from "./Zoom";

const NEXT = {
  low: { stop: "half", label: "Open the panel" },
  half: { stop: "full", label: "Open the panel fully" },
  full: { stop: "low", label: "Close the panel" },
} as const;

/** Holds the panel. On a phone it is a sheet at the foot of the screen, and what floats over the pages rides on it. */
export function Sheet({ children }: { children: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  const small = useMedia(phone);
  const stop = useView((v) => v.stop);
  useEffect(() => followKeyboard(ref.current!.parentElement!), []);
  useLayoutEffect(() => (small ? attachSheet(ref.current!) : undefined), [small]);
  useLayoutEffect(() => { if (small) meet(stop); }, [small, stop]);

  // The tabs and the problems are in view when the sheet is closed. A tap on them opens it.
  function onClick(event: MouseEvent) {
    const button = (event.target as Element).closest(".pg-head button, button.pg-status");
    if (!small || stop !== "low" || !button) return;
    // The list of problems is still open in there, and this tap must not close it.
    if (button.getAttribute("aria-expanded") === "true") event.stopPropagation();
    openTo("half");
  }
  return (
    <div className="pg-sheet" ref={ref} data-stop={stop} onClickCapture={onClick}>
      {small && (
        <button
          type="button" className="pg-handle" aria-label={NEXT[stop].label} aria-expanded={stop !== "low"}
          onClick={() => openTo(NEXT[stop].stop)}
          onKeyDown={(e) => {
            const next = STOPS[STOPS.indexOf(stop) + (e.key === "ArrowUp" ? 1 : e.key === "ArrowDown" ? -1 : NaN)];
            if (!next) return;
            e.preventDefault();
            openTo(next, false);
          }}
        />
      )}
      {children}
      <div className="pg-float"><Notice /><Zoom /></div>
    </div>
  );
}
