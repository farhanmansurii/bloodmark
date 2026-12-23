/** The tab Insert: everything that people can put on a page, as small true pictures. A click puts it in free space, a drag brings it to its place. */

import { memo, useId, useMemo, useRef, useState, type KeyboardEvent, type MouseEvent, type PointerEvent, type ReactNode } from "react";
import type { Block, BlockGroup } from "../blocks.ts";
import { useSession } from "../session.ts";
import { Icon, IconButton } from "../ui";
import { beside } from "./beside.ts";
import { dragBlock } from "./drag.ts";
import { findBlocks } from "./find.ts";
import { insertBlock } from "./put.ts";
import { lately } from "./lately.ts";
import { BlockPicture } from "./Picture";

/** `says`: texts that say their own name in their real look. `dense`: only pictures, the name is a tip. `lately`: the same for things of any shape. `named`: a picture with its name below. `rows`: beside it. */
type Kind = "says" | "dense" | "lately" | "wide" | "named" | "rows";
const SIZES: Record<Kind, [number, number]> = { says: [89, 28], dense: [22, 22], lately: [31, 24], wide: [40, 18], named: [88, 56], rows: [36, 26] };
/** These two are too large for half of the panel. */
const LARGE: Record<string, number> = { title: 40, heading: 26 };

const SECTIONS: { group: BlockGroup; title: string; kind: Kind }[] = [
  { group: "text", title: "Text", kind: "says" },
  { group: "shapes", title: "Shapes", kind: "dense" },
  { group: "lines", title: "Lines", kind: "wide" },
  { group: "images", title: "Images", kind: "named" },
  { group: "data", title: "Tables and graphs", kind: "named" },
  { group: "blocks", title: "Blocks", kind: "named" },
  { group: "icons", title: "Icons", kind: "dense" },
];

const Tile = memo(function Tile({ block, kind, name, first }: { block: Block; kind: Kind; name: string; first: boolean }) {
  const says = kind === "says" && typeof block.data?.text === "string";
  const large = says ? LARGE[block.id] : undefined;
  const [w, h] = large ? [196, large] : SIZES[kind];
  const named = kind === "named" || kind === "rows";
  return (
    <button type="button" className="ed-tile" data-block={block.id} data-large={large ? "" : undefined} tabIndex={first ? 0 : -1} aria-label={name} data-tip={named || says ? undefined : name}>
      <BlockPicture block={block} w={w} h={h} says={says ? name : undefined} />
      {named && <span>{name}</span>}
    </button>
  );
});

function Section({ title, children }: { title: string; children: ReactNode }) {
  const id = useId();
  return <section aria-labelledby={id}><h3 id={id}>{title}</h3>{children}</section>;
}

export function Insert() {
  const session = useSession();
  const { t, blocks } = session;
  const [query, setQuery] = useState("");
  const [used, setUsed] = useState(lately);
  const [current, setCurrent] = useState("");
  const panel = useRef<HTMLDivElement>(null);
  const field = useRef<HTMLInputElement>(null);
  const found = useMemo(() => findBlocks(blocks, query, t), [query, blocks.length]);
  const known = useMemo(() => new Map(blocks.map((block) => [block.id, block])), [blocks.length]);
  const recent = used.flatMap((id) => known.get(id) ?? []);
  const searching = query.trim() !== "";
  const first = current || (searching ? found[0]?.id : recent[0]?.id ?? blocks[0]?.id);

  const tilesOf = () => [...panel.current!.querySelectorAll<HTMLElement>("[data-block]")];
  const blockAt = (event: { target: EventTarget }) => {
    const tile = (event.target as HTMLElement).closest<HTMLElement>("[data-block]");
    return tile ? { tile, block: known.get(tile.dataset.block!)! } : null;
  };
  function put(block: Block) {
    (panel.current!.closest("[popover]") as HTMLElement | null)?.hidePopover();
    session.desk.focus();
    void insertBlock(session, block, undefined, {}, true);
  }
  const grid = (list: Block[], kind: Kind) => (
    <div className="ed-tiles" data-kind={kind}>
      {list.map((block) => <Tile key={block.id} block={block} kind={kind} name={t(block.name)} first={block.id === first} />)}
    </div>
  );

  function onSearchKey(event: KeyboardEvent<HTMLInputElement>) {
    if (event.nativeEvent.isComposing) return;
    if (event.key === "Enter" && searching && found[0]) put(found[0]);
    else if (event.key === "Escape" && query) { event.stopPropagation(); setQuery(""); }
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
      // The row of used things changes when the pointer is away. Under it, everything below would jump.
      onPointerLeave={() => setUsed(lately())}
    >
      <div className="ed-seek"><label className="ed-well">
        <Icon name="search" />
        <input ref={field} type="text" inputMode="search" autoComplete="off" spellCheck={false} enterKeyHint="go" placeholder={t("Arrow, date, QR code…")} aria-label={t("Search what you can insert")} value={query} onChange={(event) => { setQuery(event.target.value); setCurrent(""); }} onKeyDown={onSearchKey} />
        {query && <IconButton icon="close" size="s" label={t("Clear the search")} onClick={() => { setQuery(""); field.current!.focus(); }} />}
      </label></div>
      {searching ? (
        found.length ? grid(found, "rows") : <p className="ed-none">{t("Nothing has this name. Try another word, such as line, box or star.")}</p>
      ) : (
        <>
          {recent.length > 0 && <Section title={t("Used lately")}>{grid(recent, "lately")}</Section>}
          {SECTIONS.map(({ group, title, kind }) => {
            const own = blocks.filter((block) => block.group === group);
            return own.length > 0 && <Section key={group} title={t(title)}>{grid(own, kind)}</Section>;
          })}
        </>
      )}
    </div>
  );
}
