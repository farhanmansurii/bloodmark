/** The pages as pictures, in a column or in rows. Choose, drag, copy, name, delete. */

import { memo, useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type KeyboardEvent, type MouseEvent, type PointerEvent, type RefObject } from "react";
import { paintPage, type Picture } from "@bloodmark/core";
import { pressed as keyOf } from "../actions.ts";
import { copyNow } from "../clipboard.ts";
import type { Rect } from "../geometry.ts";
import { useNow, useSession, useSettled, useView } from "../session.ts";
import { Icon, IconButton, MenuAt, mod, type MenuItem } from "../ui";
import { usePages } from "./list.ts";
import { slide } from "./motion.ts";
import { pull } from "./pull.ts";

type Size = { w: number; h: number };

/** Is a tile near the part that people see? The first ones are at once, so nothing flashes. */
function useNear(ref: RefObject<HTMLElement | null>, first: boolean): boolean {
  const [near, setNear] = useState(first);
  useEffect(() => {
    const watch = new IntersectionObserver(([entry]) => setNear(entry.isIntersecting), { root: ref.current!.closest(".ed-body, .ed-spread"), rootMargin: "60%" });
    watch.observe(ref.current!);
    return () => watch.disconnect();
  }, []);
  return near;
}

/** Pages draw one after the other, and only for a part of each frame. So many new ones do not hold up a scroll. */
const waiting = new Set<() => void>();
function work() {
  const until = performance.now() + 8;
  for (const paint of waiting) {
    waiting.delete(paint);
    paint();
    if (performance.now() > until) break;
  }
  if (waiting.size) requestAnimationFrame(work);
}
function soon(paint: () => void) {
  if (!waiting.size) requestAnimationFrame(work);
  waiting.add(paint);
}

/** The true picture of a page. While people work on it, it waits until their hands rest. */
const Paint = memo(function Paint({ index, w, h, scale }: Size & { index: number; scale: number }) {
  const session = useSession();
  const canvas = useRef<HTMLCanvasElement>(null);
  const painted = useRef<{ picture: Picture; scale: number } | null>(null);
  const near = useNear(canvas, index < 12);
  const page = useSettled().pages[index];
  const photos = useNow((s) => s.photos);
  const ready = useNow((s) => s.ready);
  useLayoutEffect(() => {
    if (!near) {
      // A canvas far away gives its memory back.
      canvas.current!.width = 0;
      painted.current = null;
      return;
    }
    const paint = () => {
      const picture = session.page(index)?.picture;
      if (!picture || (painted.current?.picture === picture && painted.current.scale === scale)) return;
      paintPage(canvas.current!, picture, 0, scale, devicePixelRatio);
      painted.current = { picture, scale };
    };
    const timer = painted.current && setTimeout(() => soon(paint), 160);
    if (!timer) soon(paint);
    return () => { clearTimeout(timer!); waiting.delete(paint); };
  }, [near, page, index, photos, ready, scale]);
  return <canvas ref={canvas} aria-hidden="true" style={{ width: w * scale, height: h * scale }} />;
});

function Name({ id, name }: { id: string; name: string }) {
  const { t, pages } = useSession();
  const left = useRef(false);
  const end = (to?: string) => {
    if (left.current) return;
    left.current = true;
    if (to !== undefined) pages.rename(id, to.trim());
    pages.state.set({ naming: null });
  };
  return (
    <input
      className="bm-field" aria-label={t("Name of this page")} placeholder={t("Name")} defaultValue={name} autoFocus spellCheck={false} autoComplete="off" enterKeyHint="done" maxLength={80}
      onFocus={(e) => e.target.select()} onBlur={(e) => end(e.target.value)}
      onKeyDown={(e) => {
        if (e.nativeEvent.isComposing || (e.key !== "Enter" && e.key !== "Escape")) return;
        e.preventDefault();
        e.stopPropagation();
        const list = e.currentTarget.closest<HTMLElement>(".ed-thumbs");
        end(e.key === "Enter" ? e.currentTarget.value : undefined);
        list?.focus({ preventScroll: true });
      }}
    />
  );
}

/** The place between two pages. Point at it, and it offers a new one. */
function Between({ gap }: { gap: number }) {
  const { t } = useSession();
  return (
    // A press leaves the focus where the keys work. The menu of a page has the same for them.
    <span className="ed-between" aria-hidden="true" onMouseDown={(e) => e.preventDefault()}>
      <span>
        <button type="button" tabIndex={-1} data-gap={gap} data-tip={t("New page")}><Icon name="plus" /></button>
        <button type="button" tabIndex={-1} data-gap={gap} data-twin="" data-tip={`${t("Copy of page")} ${Math.max(1, gap)}`}><Icon name="copy" /></button>
      </span>
    </span>
  );
}

type TileProps = Size & { id: string; index: number; name: string; scale: number; chosen: boolean; front: boolean; naming: boolean; pulled: boolean };

const Thumb = memo(function Thumb({ id, index, name, w, h, scale, chosen, front, naming, pulled }: TileProps) {
  const { t } = useSession();
  return (
    <li data-id={id} role="option" aria-selected={chosen} aria-label={[`${t("Page")} ${index + 1}`, name].filter(Boolean).join(", ")} data-front={front || undefined} data-pulled={pulled || undefined}>
      {index === 0 && <Between gap={0} />}
      <span className="ed-thumb">
        <Paint index={index} w={w} h={h} scale={scale} />
        <IconButton className="ed-thumb-more" size="s" icon="more" label={t("More")} tabIndex={-1} />
      </span>
      {naming ? <Name id={id} name={name} /> : <span className="ed-thumb-name"><b>{index + 1}</b>{name && <i>{name}</i>}</span>}
      <Between gap={index + 1} />
    </li>
  );
});

export function Thumbs({ kind, scale }: { kind: "list" | "rows"; scale: number }) {
  const session = useSession();
  const { t, pages: list } = session;
  const { pages } = useSettled();
  const front = Math.min(useView((v) => v.page), pages.length - 1);
  const many = usePages(session, (s) => s.many);
  const naming = usePages(session, (s) => s.naming);
  useNow((s) => s.ready);
  const [pulled, setPulled] = useState<{ ids: string[]; line: Rect | null } | null>(null);
  const [menu, setMenu] = useState<{ x: number; y: number } | null>(null);
  const root = useRef<HTMLOListElement>(null);
  const across = kind === "rows";
  const { chosen, cursor } = list;

  const byPress = useRef(false);
  // The list follows the page in front. A press in the list must not move the list.
  useEffect(() => {
    // When pages change places, the desk learns it after the list. A moment later both agree.
    const frame = requestAnimationFrame(() => {
      if (!byPress.current) root.current!.children[list.cursor]?.scrollIntoView({ block: "nearest" });
      byPress.current = false;
    });
    return () => cancelAnimationFrame(frame);
  }, [pages[cursor]?.id, cursor]);
  useEffect(() => {
    // A finger that holds a page must not scroll. The browser asks for this answer in an event that React cannot stop.
    const own = root.current!;
    const still = (event: TouchEvent) => { if (own.hasAttribute("data-pulling")) event.preventDefault(); };
    own.addEventListener("touchmove", still, { passive: false });
    return () => own.removeEventListener("touchmove", still);
  }, []);

  const tileAt = (event: { target: EventTarget }) => (event.target as Element).closest<HTMLElement>("[data-id]");
  const indexOf = (tile: HTMLElement) => pages.findIndex((page) => page.id === tile.dataset.id);
  /** What a pointer changes moves softly. What a key changes is there at once. */
  const byHand = (change: () => void) => slide(root.current!, change);
  const holds = (event: MouseEvent) => (mod === "⌘" ? event.metaKey : event.ctrlKey);

  function press(index: number) {
    byPress.current = index !== cursor;
    list.go(index);
  }
  function onPointerDown(event: PointerEvent<HTMLElement>) {
    const tile = tileAt(event);
    if (event.button || !tile || (event.target as Element).closest("button, input")) return;
    const { id } = tile.dataset;
    const index = indexOf(tile);
    const isPlain = !event.shiftKey && !holds(event);
    // A press shows the page at once. One of several that are chosen may start a drag of all of them.
    if (event.pointerType === "mouse" && isPlain && !many.includes(id!)) press(index);
    if (!isPlain) return;
    pull(event.nativeEvent, {
      list: root.current!, tile, across,
      start: () => {
        if (!list.chosen.includes(id!)) press(index);
        return list.chosen;
      },
      show: setPulled,
      drop: (ids, gap, from) => slide(root.current!, () => list.move(ids, gap), { id: id!, from }),
    });
  }
  function onClick(event: MouseEvent<HTMLElement>) {
    const add = (event.target as Element).closest<HTMLElement>("[data-gap]");
    if (add) {
      root.current!.focus({ preventScroll: true });
      const gap = Number(add.dataset.gap);
      return byHand(() => (add.dataset.twin === undefined ? list.add(gap) : list.duplicate([pages[Math.max(0, gap - 1)].id!], gap)));
    }
    const tile = tileAt(event);
    if (!tile || (event.target as Element).closest("input")) return;
    const index = indexOf(tile);
    const more = (event.target as Element).closest(".ed-thumb-more");
    if (more) {
      const { left, bottom } = more.getBoundingClientRect();
      if (!chosen.includes(tile.dataset.id!)) press(index);
      setMenu({ x: left, y: bottom });
    } else if (event.shiftKey) list.reach(index);
    else if (holds(event)) list.toggle(index);
    else if (many.length || index !== front) press(index);
    // A finger has no double-click: the first tap chooses, the next one goes in.
    else if ((event.nativeEvent as globalThis.PointerEvent).pointerType === "touch") list.enter(tile.dataset.id);
  }
  function onDoubleClick(event: MouseEvent<HTMLElement>) {
    const tile = tileAt(event);
    if (!tile || (event.target as Element).closest("button, input")) return;
    if ((event.target as Element).closest(".ed-thumb-name")) list.state.set({ naming: tile.dataset.id! });
    else list.enter(tile.dataset.id);
  }
  function onKeyDown(event: KeyboardEvent<HTMLElement>) {
    if ((event.target as Element).closest("input")) return;
    const name = keyOf(event.nativeEvent);
    const [key, longer] = [name.replace("shift+", ""), name.startsWith("shift+")];
    const row = across ? pages.findIndex((_, i) => i > 0 && (root.current!.children[i] as HTMLElement).offsetTop > (root.current!.children[0] as HTMLElement).offsetTop) : 1;
    const by: Record<string, number> = { arrowup: -row, arrowdown: row, home: -pages.length, end: pages.length, ...(across ? { arrowleft: -1, arrowright: 1 } : {}) };
    const does: Record<string, () => void> = {
      enter: () => list.enter(), f2: () => list.state.set({ naming: chosen[0] }), delete: () => list.remove(), backspace: () => list.remove(),
      "mod+a": () => list.all(), "mod+d": () => list.duplicate(), "alt+arrowup": () => list.shift(-1), "alt+arrowdown": () => list.shift(1),
      ...(many.length ? { escape: () => list.go(cursor) } : across ? { escape: () => list.enter() } : {}),
    };
    if (by[key] === undefined && !does[name]) return;
    event.preventDefault();
    event.stopPropagation();
    if (does[name]) return does[name]();
    const to = Math.max(0, Math.min(pages.length - 1, cursor + by[key]));
    if (longer) list.reach(to);
    else if (to !== cursor || many.length) list.go(to);
  }

  const some = chosen.length > 1;
  const take = (cut: boolean) => () => copyNow(session, cut, (to) => list.take(to, cut));
  const items: MenuItem[] = [
    { label: t("New page after it"), onSelect: () => byHand(() => list.add()) },
    { label: t("Duplicate"), shortcut: `${mod}D`, onSelect: () => byHand(() => list.duplicate()) },
    ...(some ? [] : [{ label: t("Rename"), shortcut: "F2", onSelect: () => list.state.set({ naming: chosen[0] }) }]),
    "-",
    { label: t("Cut"), shortcut: `${mod}X`, disabled: !list.canRemove, onSelect: take(true) },
    { label: t("Copy"), shortcut: `${mod}C`, onSelect: take(false) },
    { label: t("Paste after it"), shortcut: `${mod}V`, disabled: !list.canPut, onSelect: () => void list.put() },
    "-",
    { label: t("Move up"), shortcut: mod === "⌘" ? "⌥⌘↑" : "Ctrl Alt ↑", disabled: list.step(-1) === null, onSelect: () => byHand(() => list.shift(-1)) },
    { label: t("Move down"), shortcut: mod === "⌘" ? "⌥⌘↓" : "Ctrl Alt ↓", disabled: list.step(1) === null, onSelect: () => byHand(() => list.shift(1)) },
    "-",
    { label: t(some ? "Delete these pages" : "Delete"), shortcut: "⌫", disabled: !list.canRemove, onSelect: () => byHand(() => list.remove()) },
  ];
  const sizes = pages.map(session.sizeOf);
  return (
    <ol
      className="ed-thumbs" ref={root} role="listbox" aria-multiselectable="true" aria-label={t("Pages")} tabIndex={0} data-kind={kind}
      style={across ? { "--wide": `${Math.max(...sizes.map(({ w }) => w)) * scale + 28}px` } as CSSProperties : undefined}
      onPointerDown={onPointerDown} onClick={onClick} onDoubleClick={onDoubleClick} onKeyDown={onKeyDown}
      onContextMenu={(event) => {
        const tile = tileAt(event);
        if (!tile || (event.target as Element).closest("input")) return;
        event.preventDefault();
        if (root.current!.hasAttribute("data-pulling")) return;
        if (!chosen.includes(tile.dataset.id!)) press(indexOf(tile));
        setMenu({ x: event.clientX, y: event.clientY });
      }}
    >
      {pages.map((page, i) => {
        const { w, h } = sizes[i];
        return <Thumb key={page.id} id={page.id!} index={i} name={typeof page.name === "string" ? page.name : ""} {...{ w, h, scale }} chosen={chosen.includes(page.id!)} front={i === front} naming={naming === page.id} pulled={pulled?.ids.includes(page.id!) ?? false} />;
      })}
      {pulled?.line && <li className="ed-drop" role="presentation" data-across={across || undefined} style={{ left: pulled.line.x, top: pulled.line.y, ...(across ? { height: pulled.line.h } : { width: pulled.line.w }) }} />}
      {menu && <li role="presentation"><MenuAt {...menu} label={t("Page")} items={items} onClose={() => setMenu(null)} /></li>}
    </ol>
  );
}
