import type { ReactNode } from "react";

/** Labels that take turns in one button. The button is as wide as the longest one, so nothing next to it moves. */
export function Turns({ now, children }: { now: number; children: ReactNode[] }) {
  return (
    <span className="pg-turns">
      {children.map((child, i) => <span key={i} data-on={i === now || undefined} aria-hidden={i !== now}>{child}</span>)}
    </span>
  );
}
