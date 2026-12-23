import { useLayoutEffect, useRef, useState } from "react";
import type { Problem } from "@bloodmark/core";
import { Button, type IconName } from "@bloodmark/react/ui";
import { boxOnDesk, seen } from "./desk";
import { between, type Size } from "./layout";
import type { Place } from "./places";
import { inWords } from "./problems";
import { get, set, useStore, type Pane } from "./store";
import { look, show, useView } from "./view";

/** The marks around an element reach 10 pixels out of it. */
const SPACE = 14;
/** Room for a note at the edge of the page */
const NOTE = 26;

/** The actions for the selected element. They stand beside the paper when the desk has room for them, and never lie on the element. */
export function Tools({ page, place, others, value, problems, instant }: { page: Size; place: Place; /** All prints of the element on this page. */ others: Place[]; /** The data that a person can change here. */ value?: string; problems: Problem[]; instant: boolean }) {
  const { box } = place;
  const ref = useRef<HTMLDivElement>(null);
  const [side, setSide] = useState<"beside" | "above" | "below" | "edge">("beside");
  const pane = useStore((s) => s.pane);
  // Look for room again when the pages come to rest at another place, and when the panel covers more of them.
  useView((v) => v.rest);
  useView((v) => v.open);

  const actions: { label: string; icon: IconName; pane: Pane }[] = [];
  // With the data open a click goes to the value by itself, but the arrow keys only mark the place.
  if (value && (pane !== "data" || instant)) actions.push({ label: "Edit value", icon: "pencil", pane: "data" });
  if (pane !== "template") actions.push({ label: "Show in template", icon: "code", pane: "template" });

  useLayoutEffect(() => {
    const tools = ref.current;
    if (!tools) return;
    const { style } = tools;
    const { scale } = look();
    const view = seen();
    const paper = boxOnDesk(place.page, { ...box, x: 0, y: 0, w: page.w, h: page.h });
    const edge = paper.x + paper.w + SPACE + (problems.length ? NOTE : 0);
    const free = view.right - edge - 8;
    const roomy = free >= 156;
    style.maxWidth = roomy ? `${Math.min(300, free)}px` : "";
    const { offsetWidth: wide, offsetHeight: high } = tools;
    const share = (x: number, y: number) => Object.assign(style, { left: `${((x - paper.x) / paper.w) * 100}%`, top: `${((y - paper.y) / paper.h) * 100}%` });

    const center = box.x + box.w / 2;
    const reach = wide / 2 / scale;
    // The bars of a chart stand side by side. The tools leave the ones next to it free too.
    const row = others.map((one) => one.box).filter((one) => one.y < box.y + box.h && one.y + one.h > box.y && one.x < center + reach && one.x + one.w > center - reach && (one.x >= box.x + box.w || one.x + one.w <= box.x));
    const start = Math.min(box.y, ...row.map((one) => one.y));
    const end = Math.max(box.y + box.h, ...row.map((one) => one.y + one.h));
    const { y, h } = boxOnDesk(place.page, { ...box, y: start, h: end - start });
    const above = y - SPACE - high >= view.top + 6;
    const below = y + h + SPACE + high <= view.bottom - 6;
    if (roomy || (!above && !below)) {
      const own = boxOnDesk(place.page, box);
      setSide(roomy ? "beside" : "edge");
      share(roomy ? edge : Math.min(edge, view.right - wide - 8), between(own.y + own.h / 2, view.top + high / 2 + 8, view.bottom - high / 2 - 8));
      style.translate = "0 -50%";
      return;
    }
    setSide(above ? "above" : "below");
    const middle = paper.x + center * scale;
    share(middle, above ? y : y + h);
    style.translate = `calc(-50% + ${between(middle, view.left + wide / 2 + 8, view.right - wide / 2 - 8) - middle}px) ${above ? `calc(-100% - ${SPACE}px)` : `${SPACE}px`}`;
  });

  if (!actions.length && !problems.length) return null;
  return (
    <div ref={ref} className="pg-tools" role="group" aria-label="Selected element" data-side={side} data-instant={instant || undefined}>
      {problems.length > 0 && <p>{problems.map(inWords).join(" ")}</p>}
      {actions.map((action) => (
        <Button
          key={action.pane} size="s" kind="ghost" icon={action.icon} data-tip={side === "edge" ? action.label : undefined}
          onClick={() => {
            const data = action.pane === "data";
            set({ pane: action.pane, field: data ? value : null, selected: data ? null : box.id, jump: get().jump + 1 });
            show({ stop: "half" });
          }}
        ><span>{action.label}</span></Button>
      ))}
    </div>
  );
}
