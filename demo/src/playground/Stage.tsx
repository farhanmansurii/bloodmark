import { useEffect, useLayoutEffect, useMemo, useRef, useState, type KeyboardEvent, type MouseEvent, type PointerEvent } from "react";
import type { Picture } from "@bloodmark/core";
import { Button } from "@bloodmark/react/ui";
import { A4, attach, boxAt, boxOnDesk, reveal, seen, setPages, zoomHere } from "./desk";
import { Insert } from "./Insert";
import { nextBox } from "./layout";
import { Notes, Outlines, type Fresh, type Note } from "./Marks";
import { Paper } from "./Paper";
import { placesIn, type Place, type Places, type Spot } from "./places";
import { elementOf } from "./problems";
import "./stage.css";
import { get, selectElement, set, useStore } from "./store";
import { Tools } from "./Tools";
import { calm, look, phone, show, useView } from "./view";
import { changed, meet } from "./words";

const ARROWS = ["ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight"];
const NONE: never[] = [];
const dataOf = ({ prints, uses }: Place) => [...prints, ...uses];
const FADE = 900;

/** Scrolls the panel to the first row that is lit, when it is not in view. */
function findLit() {
  const row = document.querySelector(".pg-form [data-over]");
  if (!row || phone.matches) return;
  const list = row.closest(".pg-form")!.getBoundingClientRect();
  const { top, bottom } = row.getBoundingClientRect();
  if (top < list.top || bottom > list.bottom) row.scrollIntoView({ block: "start", behavior: calm.matches ? "instant" : "smooth" });
}

/** Which data stands where on the pages on screen. */
function usePlaces(picture: Picture | null): Places | null {
  return useMemo(() => {
    const { drawn, boxes } = get();
    return picture && placesIn(drawn.template, drawn.data, boxes, picture);
  }, [picture]);
}

let count = 0;
/** What is printed differently since the last key. It fades, and the next change starts a new mark. */
function useFresh(picture: Picture | null, first: number, last: number): Fresh[] {
  const files = useStore((s) => s.files);
  const [seen, setSeen] = useState<{ picture: Picture | null; files: object; marks: Fresh[] }>({ picture, files, marks: NONE });
  if (picture === seen.picture) return seen.marks;
  const now = performance.now();
  // Other work comes with other files. Then everything is new, and nothing needs a mark.
  const typed = picture && seen.picture && files === seen.files;
  const next = !typed ? [] : picture.pages.slice(first, last + 1).flatMap((page, i) => {
    const old = seen.picture!.pages[first + i];
    return old && old !== page ? changed(old, page).map((box): Fresh => ({ key: ++count, page: first + i, box, at: now })) : [];
  });
  const isUnder = (mark: Fresh) => next.some(({ page, box }) => page === mark.page && meet(box, mark.box));
  const marks = typed ? [...seen.marks.filter((mark) => mark.at > now - FADE && !isUnder(mark)), ...next] : NONE;
  setSeen({ picture, files, marks });
  return marks;
}

/** On an empty sheet: the next step. */
const Empty = () => (
  <div className="pg-empty">
    <p>Nothing on the page yet. Insert something, or let an agent do it.</p>
    <div>
      <Insert />
      <Button kind="ghost" size="s" icon="agent" onClick={() => show({ window: "agent" })}>Build with an agent</Button>
    </div>
  </div>
);

/** The pages on the desk, and everything that lies on them. */
export function Stage() {
  const picture = useStore((s) => s.picture);
  const boxes = useStore((s) => s.boxes);
  const problems = useStore((s) => s.problems);
  const selected = useStore((s) => s.selected);
  const field = useStore((s) => s.field);
  const files = useStore((s) => s.files);
  // With the data open a click goes to one value. Next to the template it goes to the whole element.
  const exact = useStore((s) => s.pane === "data");
  const first = useView((v) => v.first);
  const last = useView((v) => v.last);
  const scale = useView((v) => v.painted);
  const open = useView((v) => v.open);
  const under = useView((v) => v.under);
  const aim = useView((v) => v.aim);
  const scroller = useRef<HTMLDivElement>(null);
  const [hover, setHover] = useState<Spot | null>(null);
  const [spot, setSpot] = useState<Spot | null>(null);
  const [byKey, setByKey] = useState(false);

  const pages = picture?.pages ?? [A4];
  const places = usePlaces(picture);
  const fresh = useFresh(picture, first, last);
  const at = (one: Spot | null): Place | undefined => (one && places ? (exact ? places.find(one) : places.whole(one)) : undefined);
  const clicked = useMemo(() => at(spot), [places, exact, spot]);
  const hovered = useMemo(() => at(hover), [places, exact, hover]);
  const picked = useMemo(() => {
    if (!places) return NONE;
    if (field) return places.of(field);
    // What someone clicked stays marked when the focus leaves the field.
    const id = selected ?? spot?.id;
    const all = id ? places.all(id) : NONE;
    if (!clicked || clicked.box.id !== id) return all;
    return exact ? [clicked] : [clicked, ...all.filter((one) => one !== clicked)];
  }, [places, field, selected, exact, spot]);
  const aimed = useMemo(() => (aim && places ? places.of(aim) : NONE), [places, aim]);
  const chosen = field ? (clicked?.prints.includes(field) ? clicked : undefined) : picked[0];
  useLayoutEffect(() => show({ pick: picked[0]?.box.id ?? null, made: picked.flatMap((place) => places!.madeOf(place)) }), [picked]);
  // The panel lights up the rows of the place under the pointer, or of a marked place that has no field with the focus.
  const light = hovered ?? (chosen && !field && (byKey || !chosen.prints.length) ? chosen : undefined);
  useLayoutEffect(() => show({ over: light ? dataOf(light) : NONE }), [light]);

  const notes = useMemo(() => {
    const found = new Map<string, Note>();
    for (const problem of problems) {
      const place = problem.in === "data" ? places?.of(problem.path)[0] : places?.all(elementOf(problem.path))[0];
      if (!place) continue;
      const key = JSON.stringify(place.spot);
      if (!found.has(key)) found.set(key, { place, problems: [] });
      found.get(key)!.problems.push(problem);
    }
    return [...found.values()];
  }, [problems, places]);

  useLayoutEffect(() => attach(scroller.current!), []);
  useLayoutEffect(() => setPages(picture?.pages ?? [A4]), [picture]);
  // The place where a field prints comes into view, and it stays there when the panel covers more of the page.
  useEffect(() => {
    const place = chosen ?? picked[0];
    if (place) reveal(place.page, place.box);
  }, [field, open]);
  useEffect(() => {
    if (selected && selected !== spot?.id && picked[0]) reveal(picked[0].page, picked[0].box);
  }, [selected]);
  // The click is over when someone goes to another place in the panel, types, or opens other work.
  useEffect(() => { if (spot && (field ? !clicked?.prints.includes(field) : selected && selected !== spot.id)) setSpot(null); }, [field, selected]);
  useEffect(() => { if (field) setSpot(null); }, [picture]);
  useEffect(() => setSpot(null), [files]);

  /** Marks a place. The panel goes to the value that prints there, or to the lines of the template. */
  function pick(place: Place | null, key = false) {
    setHover(null);
    setByKey(key);
    setSpot(place?.spot ?? null);
    if (!place || !look().hint) return;
    localStorage.setItem("bloodmark:hint", "seen");
    show({ hint: false });
  }
  function go(place: Place, key = false) {
    pick(place, key);
    if (!exact) return selectElement(place.box.id);
    const [value] = place.prints;
    // Nobody can type in a sum or in a fixed text. The panel shows the rows that a sum is made from.
    set(value ? { field: value, selected: null, jump: get().jump + 1 } : { selected: place.box.id, field: null });
    if (!value) requestAnimationFrame(findLit);
  }

  const hasData = (place: Place) => dataOf(place).length > 0;
  /** A frame, a pattern or a photo: large and without data. It is ground, not something that people point at. */
  const isGround = (place: Place) => !hasData(place) && place.box.w * place.box.h > pages[place.page].w * pages[place.page].h * 0.2;
  const isOnPaper = (event: MouseEvent) => !(event.target as Element).closest("button, .pg-tools, [popover]");
  function placeAt(event: MouseEvent, reach: number): Place | null {
    const found = places && isOnPaper(event) ? boxAt(boxes, event.clientX, event.clientY, reach) : null;
    return found && places!.at(found, found.x, found.y);
  }
  function point(found: Place | null) {
    // With the data open, only what comes from the data lights up.
    const place = found && (exact ? hasData(found) : !isGround(found)) ? found : null;
    if (JSON.stringify(place?.spot) === JSON.stringify(hover ?? undefined)) return;
    setHover(place?.spot ?? null);
  }
  function onClick(event: MouseEvent) {
    if (!isOnPaper(event)) return;
    const mouse = (event.nativeEvent as globalThis.PointerEvent).pointerType === "mouse";
    const place = placeAt(event, mouse ? 3 : 12);
    if (place && !(exact && isGround(place))) return go(place);
    pick(null);
    selectElement(null);
  }
  function onDoubleClick(event: MouseEvent) {
    if (!isOnPaper(event)) return;
    const place = placeAt(event, 3);
    if (!place || isGround(place)) zoomHere(event.clientX, event.clientY);
  }
  function onKeyDown(event: KeyboardEvent) {
    if (event.metaKey || event.ctrlKey || event.altKey) return;
    if (event.key === "Escape" && picked.length) {
      pick(null);
      selectElement(null);
      scroller.current!.focus({ preventScroll: true });
    } else if (event.target === scroller.current && event.key === "Enter" && chosen) {
      go(chosen, true);
    } else if (event.target === scroller.current && ARROWS.includes(event.key) && places) {
      const all = places.every(exact).map((place) => ({ ...boxOnDesk(place.page, place.box), place }));
      const { left, top, right } = seen();
      // The first key goes to the first place in view.
      const place = (chosen ? nextBox(boxOnDesk(chosen.page, chosen.box), all, event.key) : nextBox({ x: left, y: top, w: right - left, h: 0 }, all, "ArrowDown"))?.place;
      // At the last one the keys scroll the pages.
      if (!place) return;
      event.preventDefault();
      pick(place, true);
      // No `jump`: the focus stays on the pages, so the next arrow key works too.
      set({ selected: place.box.id, field: null });
      reveal(place.page, place.box);
    }
  }

  const lit = hovered ? [hovered, ...aimed] : aimed;
  const on = (page: number) => (place: { page: number }) => place.page === page;
  // The line that someone types in has its marks already. The tint is for what follows from it.
  const news = field ? fresh.filter((mark) => !picked.some(({ page, box, prints }) => page === mark.page && prints.includes(field) && meet(box, mark.box))) : fresh;
  return (
    <main className="pg-stage">
      <div
        className="pg-scroll" ref={scroller} tabIndex={0} role="group" aria-label="Pages. Arrow keys move between the elements."
        onClick={onClick} onDoubleClick={onDoubleClick} onKeyDown={onKeyDown}
        onPointerMove={(e) => { if (e.pointerType === "mouse") point(placeAt(e, 3)); }} onPointerLeave={() => point(null)} onScroll={() => point(null)}
      >
        <div className="pg-space">
          <div className="pg-desk" data-empty={!picture || undefined}>
            {pages.map((page, i) => {
              const near = i >= first && i <= last;
              return (
                <Paper key={i} picture={picture} index={i} count={pages.length} near={near}>
                  {near && <Outlines page={page} lit={lit.filter(on(i))} picked={picked.filter(on(i))} fresh={news.filter(on(i))} />}
                  {i === 0 && picture && !boxes.some((list) => list.length) && <Empty />}
                  {near && <Notes page={page} scale={scale} notes={notes.filter(({ place }) => place.page === i)} onPick={go} />}
                  {near && chosen?.page === i && (
                    <Tools
                      key={JSON.stringify(chosen.spot)} page={page} place={chosen} others={places!.all(chosen.box.id).filter(on(i))} instant={byKey}
                      value={(spot && places?.find(spot)?.prints[0]) ?? chosen.prints[0]} problems={notes.find(({ place }) => place.box.id === chosen.box.id)?.problems ?? NONE}
                    />
                  )}
                </Paper>
              );
            })}
          </div>
        </div>
      </div>
      <div className="pg-shade" data-on={under || undefined} />
      <p className="bm-hidden" aria-live="polite">{byKey && chosen && [chosen.type, chosen.prints.length && `prints ${chosen.prints.join(", ")}`, chosen.uses.length && `made from ${chosen.uses.join(", ")}`].filter(Boolean).join(", ")}</p>
    </main>
  );
}
