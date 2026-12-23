/** The search: one field for every command, block, page and element. It has no motion, because people open it many times an hour. */

import { useEffect, useId, useLayoutEffect, useMemo, useRef, useState, type KeyboardEvent } from "react";
import { flushSync } from "react-dom";
import { pressed, type Action } from "../actions.ts";
import { Sign } from "../Elements";
import { between, round, type Rect } from "../geometry.ts";
import { BlockPicture } from "../insert/Picture";
import { boxAround, useNow, useSession, type Session } from "../session.ts";
import { Float, Icon } from "../ui";
import { choicesOf, findAll, inputOf, keep, start, type Find, type Section } from "./finds.ts";
import { inUnit, numberIn } from "./values.ts";

/** As in `command.css`. */
const CARD = { w: 460, h: 452 };

/** The top middle. When the card would lie on what is selected, another side, because people watch there what a choice does. */
function placeOf(session: Session): { x: number; y: number } {
  const all = session.root.getBoundingClientRect();
  const stage = session.root.querySelector(".ed-stage")!.getBoundingClientRect();
  const [middle, y] = [stage.left + (stage.width - CARD.w) / 2, stage.top + 60];
  const places = [{ x: middle, y }, { x: all.right - 10 - CARD.w, y }, { x: all.left + 10, y }, { x: middle, y: stage.bottom - 66 - CARD.h }];
  const { selection } = session.now;
  if (!selection.length) return places[0];
  const seen = session.desk.inWindow(session.pageOf(selection[0]), boxAround(session.framesOf(selection)));
  const shared = (a: number, long: number, b: number, other: number) => Math.max(0, Math.min(a + long, b + other) - Math.max(a, b));
  const covered = ({ x, y }: Pick<Rect, "x" | "y">) => shared(x - 12, CARD.w + 24, seen.x, seen.w) * shared(y - 12, CARD.h + 24, seen.y, seen.h);
  return places.reduce((best, one) => (covered(one) < covered(best) ? one : best));
}

export function Search() {
  return useNow((s) => s.window === "search") ? <Card /> : null;
}

function Card() {
  const session = useSession();
  const { t } = session;
  const id = useId();
  const field = useRef<HTMLInputElement>(null);
  const [{ x, y }] = useState(() => placeOf(session));
  const [query, setQuery] = useState("");
  /** The command that people give a value to, and what they had typed to find it. */
  const [asks, setAsks] = useState<{ action: Action; before: string } | null>(null);
  const [at, setAt] = useState(0);
  /** The page stays as it is until people type or walk through the list. */
  const [moved, setMoved] = useState<"typed" | "walked" | null>(null);
  const input = asks && inputOf(session, asks.action);
  const isList = !input || ["choice", "color", "switch"].includes(input.type);

  const sections = useMemo((): Section[] => (
    !isList ? [] : asks ? choicesOf(session, asks.action, query) : query.trim() ? findAll(session, query) : start(session)
  ), [query, asks]);
  const finds = sections.flatMap((section) => section.finds);
  // Enter never does something that people did not ask for.
  const chosen = sections[0]?.guess && moved !== "walked" ? -1 : at;
  const find = isList ? finds[chosen] : typedOf(session, asks!.action, query);

  useLayoutEffect(() => field.current!.focus(), []);
  // A new search starts at the top of its list.
  useLayoutEffect(() => { document.getElementById(id)?.scrollTo(0, 0); }, [query, asks]);
  useLayoutEffect(() => { document.getElementById(`${id}-${at}`)?.scrollIntoView({ block: "nearest" }); }, [at, asks]);
  // A number or a name stands ready to be typed over.
  useLayoutEffect(() => field.current!.select(), [asks]);
  useEffect(() => {
    if (!moved) return;
    // Someone who types "size 32" does not want to see the 3 first.
    const timer = setTimeout(() => {
      session.hover();
      if (find?.show) find.show();
      else session.cancel();
    }, moved === "typed" ? 120 : 0);
    return () => clearTimeout(timer);
  }, [query, asks, at, moved]);

  function go(next: { query?: string; asks?: typeof asks; at?: number; moved?: typeof moved }) {
    // The list tells what is true without the try-out on the page.
    if (next.query !== undefined || next.asks !== undefined) session.cancel();
    if (next.query !== undefined) setQuery(next.query);
    if (next.asks !== undefined) setAsks(next.asks);
    setAt(next.at ?? 0);
    setMoved(next.moved ?? null);
  }
  function close() {
    session.cancel();
    session.hover();
    session.store.set({ window: null });
  }
  function back() {
    go({ query: asks!.before, asks: null });
  }
  function take(find?: Find) {
    if (!find || find.off) return;
    const { asks: action } = find;
    if (action) {
      const next = inputOf(session, action)!;
      const now = action.value?.(session);
      const text = next.type === "number" ? (now === undefined ? "" : String(round(Number(now)))) : next.type === "text" ? String(now ?? "") : "";
      return go({ query: text, asks: { action, before: query }, at: Math.max(0, text ? 0 : choicesOf(session, action, "").flatMap(({ finds }) => finds).findIndex((one) => one.on)) });
    }
    // The card goes first, and the pages get the keys. A command can open something of its own.
    flushSync(close);
    session.desk.focus();
    keep(find.kept);
    void find.run();
  }
  function onKeyDown(event: KeyboardEvent<HTMLInputElement>) {
    if (event.nativeEvent.isComposing) return;
    event.stopPropagation();
    const name = pressed(event.nativeEvent);
    const way = name === "arrowdown" || name === "tab" ? 1 : name === "arrowup" || name === "shift+tab" ? -1 : name === "pagedown" ? 8 : name === "pageup" ? -8 : 0;
    if (name === "mod+k") close();
    else if (name === "enter") take(find);
    else if (name === "backspace" && asks && !query) back();
    else if (input?.type === "number" && /^(?:shift\+)?arrow(?:up|down)$/.test(name)) step(name.endsWith("up") ? 1 : -1, event.shiftKey);
    else if (way && finds.length) go({ at: Math.abs(way) > 1 ? between(chosen + way, 0, finds.length - 1) : (Math.max(chosen, way > 0 ? -1 : 0) + way + finds.length) % finds.length, moved: "walked" });
    else if (!way) return;
    event.preventDefault();
  }
  function step(way: 1 | -1, far: boolean) {
    if (input?.type !== "number") return;
    const { min = -Infinity, max = Infinity, step = 1 } = input;
    const from = Number(numberIn(query)?.number ?? asks!.action.value?.(session) ?? 0);
    go({ query: String(round(between(from + way * step * (far ? 10 : 1), min, max))), moved: "walked" });
  }

  let count = 0;
  return (
    <Float
      at={{ left: x, right: x + CARD.w, top: y, bottom: y }} gap={0} label={t("Search")} className="bm-pop ed-search" role="dialog"
      onClose={(event) => {
        // People scroll the pages to see more of what a choice does.
        if (event?.type === "wheel" || event?.type === "blur") return;
        if (event?.type === "keydown" && asks) back();
        else close();
      }}
    >
      <label className="ed-ask">
        <span className="ed-lead"><Icon name={asks?.action.icon ?? "search"} /></span>
        {asks && <span className="ed-asked">{t(asks.action.label)}</span>}
        <input
          ref={field} role="combobox" aria-label={asks ? t(asks.action.label) : t("Search")} aria-expanded={finds.length > 0} aria-controls={id} aria-activedescendant={finds[chosen] && `${id}-${chosen}`}
          placeholder={!asks ? hintOf(session) : input!.type === "color" ? t("A name, or #1D63D8") : isList ? t("Pick one, or type its name") : undefined} inputMode={input?.type === "number" ? "decimal" : undefined}
          value={query} spellCheck={false} autoComplete="off" autoCapitalize="off" enterKeyHint="go" onChange={(e) => go({ query: e.target.value, moved: "typed" })} onKeyDown={onKeyDown}
        />
        {input?.type === "number" && <small>{[input.unit, input.min !== undefined && input.max !== undefined && `${input.min} ${t("to")} ${input.max}`].filter(Boolean).join(", ")}</small>}
      </label>
      {finds.length > 0 && (
        <div id={id} className="ed-finds" role="listbox" aria-label={t("What fits")}>
          {sections.map(({ title, finds }) => (
            <div key={title ?? ""} role="group" aria-label={title}>
              {title && <p aria-hidden="true">{title}</p>}
              {finds.map((one) => {
                const i = count++;
                return <Row key={`${title} ${one.key}`} id={`${id}-${i}`} find={one} chosen={i === chosen} onPoint={() => { if (i !== chosen || !moved) go({ at: i, moved: "walked" }); }} onTake={() => take(one)} />;
              })}
            </div>
          ))}
        </div>
      )}
      {isList && !finds.length && <p className="ed-nothing" role="status">{t("Nothing fits")} “{query.trim()}”. {hintOf(session)}</p>}
    </Float>
  );
}

function Row({ id, find, chosen, onPoint, onTake }: { id: string; find: Find; chosen: boolean; onPoint: () => void; onTake: () => void }) {
  const { label, value, note, keys, icon, swatch, font, el, block, on, off } = find;
  return (
    <div
      id={id} role="option" aria-selected={chosen} aria-disabled={off || undefined} onClick={onTake}
      // The list moves under a pointer that rests. Only a pointer that moves chooses.
      onPointerMove={(e) => { if (e.pointerType === "mouse" && (e.movementX || e.movementY)) onPoint(); }}
    >
      {(swatch || el || block || icon) && (
        <span className="ed-lead">
          {swatch ? <i className="ed-swatch" data-none={swatch === "none" ? "" : undefined} style={{ background: swatch === "none" ? undefined : swatch }} /> : block ? <BlockPicture block={block} w={28} h={20} /> : el ? <Sign els={[el]} /> : <Icon name={icon!} />}
        </span>
      )}
      <span className="ed-label" style={{ fontFamily: font }}>{label}{value && <b> {value}</b>}</span>
      {note && <small>{note}</small>}
      {on && <Icon name="check" />}
      {keys && <kbd className="bm-kbd">{keys}</kbd>}
    </div>
  );
}

/** What someone typed for a command that takes a number or words. */
function typedOf(session: Session, action: Action, query: string): Find | undefined {
  const input = inputOf(session, action)!;
  const typed = numberIn(query);
  const number = input.type === "number" && typed ? inUnit(typed, input.unit) : null;
  const value = input.type === "number" ? (number === null ? undefined : between(number, input.min ?? -Infinity, input.max ?? Infinity)) : query.trim() || undefined;
  if (value === undefined) return;
  const fits = value === number || input.type !== "number";
  return { key: "typed", label: "", show: action.live && fits ? () => session.try(action, value) : undefined, run: () => action.run(session, value), kept: { id: action.id, input: value } };
}

/** An example that works right now. It teaches that a value can be typed next to its command. */
function hintOf(session: Session): string {
  const { t } = session;
  const can = (id: string) => session.actions.some((action) => action.id === id && (!action.when || action.when(session)));
  const [example] = [["size", "size 24"], ["fill", "fill yellow"], ["image-fit", "opacity 50"], ["color", "dark blue"]].find(([id]) => can(id))?.slice(1) ?? ["title Welcome"];
  return `${t("Try")} “${t(example)}” ${t("or")} “${t(session.now.selection.length ? "align left" : "arrow")}”`;
}
