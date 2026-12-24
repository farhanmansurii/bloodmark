/** The tab Insert: everything that people can put on a page, as small true pictures. A click puts it in free space, a drag brings it to its place. */

import { memo, useLayoutEffect, useMemo, useRef, useState, type KeyboardEvent, type MouseEvent, type PointerEvent } from "react";
import type { Block } from "../blocks.ts";
import { useSession } from "../session.ts";
import { Icon, IconButton } from "../ui";
import { beside } from "./beside.ts";
import { dragBlock } from "./drag.ts";
import { findBlocks } from "./find.ts";
import { insertBlock } from "./put.ts";
import { lately } from "./lately.ts";
import { BlockPicture } from "./Picture";
import { partsOf, SECTIONS, type Kind } from "./sections.ts";

const SIZES: Record<Kind, [number, number]> = { says: [212, 24], dense: [24, 24], named: [100, 56], rows: [44, 28] };
/** So many of a section stand on the first view: whole rows of its grid. */
const FIRST: Record<Kind, number> = { says: 3, dense: 10, named: 4, rows: 4 };
/** The large texts need more height. */
const LARGE: Record<string, number> = { title: 38, heading: 28 };

const Tile = memo(function Tile({ block, kind, name, first }: { block: Block; kind: Kind; name: string; first: boolean }) {
  const says = kind === "says" && typeof block.data?.text === "string";
  const [w, normal] = SIZES[kind];
  const h = (says && LARGE[block.id]) || normal;
  const named = kind === "named" || kind === "rows";
  return (
    <button type="button" className="ed-tile" data-block={block.id} tabIndex={first ? 0 : -1} aria-label={name} data-tip={named || says ? undefined : name}>
      {kind === "named" ? <span className="ed-ground"><BlockPicture block={block} w={w} h={h} /></span> : <BlockPicture block={block} w={w} h={h} says={says ? name : undefined} />}
      {named && <span>{name}</span>}
    </button>
  );
});

export function Insert() {
  const session = useSession();
  const { t, blocks } = session;
  const [query, setQuery] = useState("");
  const [used, setUsed] = useState(lately);
  const [current, setCurrent] = useState("");
  /** The section that people opened as a whole. Without one, the panel shows the start of each. */
  const [section, setSection] = useState<string | null>(null);
  const place = useRef(0);
  const panel = useRef<HTMLDivElement>(null);
  const field = useRef<HTMLInputElement>(null);
  const things = useRef<HTMLDivElement>(null);
  const found = useMemo(() => findBlocks(blocks, query, t), [query, blocks.length]);
  const known = useMemo(() => new Map(blocks.map((block) => [block.id, block])), [blocks.length]);
  const recent = used.flatMap((id) => known.get(id) ?? []);
  const searching = query.trim() !== "";
  const sections: { id: string; title: string; kind: Kind; only?: string; parts: { title: string; list: Block[] }[] }[] = useMemo(() =>
    SECTIONS.map((one) => ({ id: one.group as string, title: one.title, kind: one.kind, only: one.only, parts: partsOf(one, blocks) })).filter(({ parts }) => parts.length), [blocks.length]);
  const whole = sections.find(({ id }) => id === section);
  const starts = useMemo(() => sections.map((one) => { const list = one.parts.flatMap((part) => part.list).filter(({ id }) => !one.only || id === one.only); return { ...one, count: list.length, list: list.slice(0, FIRST[one.kind]) }; }), [sections]);
  const shown = searching ? found : whole ? whole.parts.flatMap(({ list }) => list) : [...recent, ...starts.flatMap(({ list }) => list)];
  const first = shown.some(({ id }) => id === current) ? current : shown[0]?.id;

  function open(id: string | null) {
    if (id) place.current = things.current!.scrollTop;
    setQuery("");
    setCurrent("");
    setSection(id);
  }
  // Back on the first view, people are where they left it.
  useLayoutEffect(() => { things.current!.scrollTop = section || searching ? 0 : place.current; }, [section, searching]);
  const tilesOf = () => [...panel.current!.querySelectorAll<HTMLElement>("[data-block]")].filter((tile) => tile.offsetParent);
  const blockAt = (event: { target: EventTarget }) => {
    const tile = (event.target as HTMLElement).closest<HTMLElement>("[data-block]");
    return tile ? { tile, block: known.get(tile.dataset.block!)! } : null;
  };
  function put(block: Block) {
    (panel.current!.closest("[popover]") as HTMLElement | null)?.hidePopover();
    session.desk.focus();
    void insertBlock(session, block, undefined, {}, true);
  }
  // On the first view a thing can stand twice: in its section, and among the ones used lately.
  let isFirst = true;
  const isStop = (id: string) => { const is = isFirst && id === first; if (is) isFirst = false; return is; };
  const grid = (list: Block[], kind: Kind) => (
    <div className="ed-tiles" data-kind={kind}>
      {list.map((block) => <Tile key={block.id} block={block} kind={kind} name={t(block.name)} first={isStop(block.id)} />)}
    </div>
  );

  function onSearchKey(event: KeyboardEvent<HTMLInputElement>) {
    if (event.nativeEvent.isComposing) return;
    if (event.key === "Enter" && searching && found[0]) put(found[0]);
    else if (event.key === "Escape" && (query || section)) { event.stopPropagation(); if (query) setQuery(""); else open(null); }
    else if (event.key === "ArrowDown") tilesOf()[0]?.focus();
    else return;
    event.preventDefault();
  }
  function onTileKey(event: KeyboardEvent<HTMLElement>) {
    const own = blockAt(event);
    if (!own || !/^(?:Arrow|Home|End)/.test(event.key) || event.metaKey || event.ctrlKey || event.altKey) return;
    event.preventDefault();
    event.stopPropagation();
    (beside(tilesOf(), own.tile, event.key) ?? (event.key === "ArrowUp" ? field.current! : own.tile)).focus();
  }
  return (
    <div
      className="ed-insert" ref={panel} onKeyDown={onTileKey}
      onPointerDown={(event: PointerEvent) => { const own = blockAt(event); if (own && !event.button && event.isPrimary && session.now.ready) dragBlock(session, own.block, event.nativeEvent, own.tile); }}
      onClick={(event: MouseEvent) => { const own = blockAt(event); if (own) put(own.block); }}
      onFocus={(event) => { const own = blockAt(event); if (own) setCurrent(own.block.id); }}
      // The list of used things changes when the pointer is away, so nothing moves under it.
      onPointerLeave={() => setUsed(lately())}
    >
      <div className="ed-seek"><label className="ed-well">
        <Icon name="search" />
        <input ref={field} type="text" inputMode="search" autoComplete="off" spellCheck={false} enterKeyHint="go" placeholder={t("Arrow, date, QR code…")} aria-label={t("Search what you can insert")} value={query} onChange={(event) => { setQuery(event.target.value); setCurrent(""); }} onKeyDown={onSearchKey} />
        {query && <IconButton icon="close" size="s" label={t("Clear the search")} onClick={() => { setQuery(""); field.current!.focus(); }} />}
      </label></div>
      <div className="ed-things" ref={things}>
        {searching ? (found.length ? grid(found, "rows") : <p className="ed-none">{t("Nothing has this name. Try another word, such as line, box or star.")}</p>)
          : whole ? (
            <>
              <button type="button" className="ed-back" onClick={() => open(null)}><Icon name="left" />{t(whole.title)}</button>
              {whole.parts.map((part) => <section key={part.title} aria-label={t(part.title || whole.title)}>{part.title && <h4>{t(part.title)}</h4>}{grid(part.list, whole.kind)}</section>)}
            </>
          ) : (
            <>
              {recent.length > 0 && <section aria-label={t("Used lately")}><header><h3>{t("Used lately")}</h3></header>{grid(recent.slice(0, 5), "dense")}</section>}
              {starts.map(({ id, title, kind, list, count }) => (
                <section key={id} aria-label={t(title)}>
                  <header><h3>{t(title)}</h3>{count > list.length && <button type="button" className="ed-all" aria-label={`${t("Show all")}: ${t(title)}`} onClick={() => open(id)}>{t("All")} {count}<Icon name="right" size={12} /></button>}</header>
                  {id === "text" ? <button type="button" className="ed-tile ed-rich" data-block="text" tabIndex={isStop("text") ? 0 : -1}><Icon name="text" /><span><b>{t("Text box")}</b><small>{t("Titles, lists, tables and sums")}</small></span></button> : grid(list, kind)}
                </section>
              ))}
            </>
          )}
      </div>
    </div>
  );
}
