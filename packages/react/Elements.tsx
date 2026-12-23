/** The list of everything on the page in front, in the order of the document. What stands lower in the list lies in front. */

import { memo, useLayoutEffect, useRef, useState, type CSSProperties, type KeyboardEvent, type MouseEvent, type PointerEvent, type SyntheticEvent } from "react";
import type { Element } from "@bloodmark/editor";
import { Icon, IconButton, type IconName } from "./ui";
import { paintOf } from "./color.ts";
import { isGroup } from "./draw.ts";
import { manyOf, nameOf } from "./names.ts";
import { pullRow, type Gap } from "./reorder.ts";
import { doorsOf, doorsTo, rowsOf, type Row } from "./rows.ts";
import { useNow, useSession, useSettled, useView } from "./session.ts";

const ICONS: Record<string, IconName> = { text: "text", image: "image", line: "line", star: "star", path: "curve", table: "table", group: "group", g: "group", ellipse: "ellipse", circle: "ellipse", qr: "qr", barcode: "qr" };
const PAINTED = ["rect", "ellipse", "circle", "star", "polygon"];
const idsOf = (row: Row) => row.els.map((el) => el.id!);

/** The colours of the elements themselves, so people find "the orange bar". Several lie on a small pile. */
export function Sign({ els }: { els: Element[] }) {
  const [{ type }] = els;
  const icon = <Icon name={type === "polygon" ? "triangle" : ICONS[type] ?? "rect"} />;
  const paints = PAINTED.includes(type) ? [...new Set(els.flatMap((el) => paintOf(el.fill) ?? []))].slice(0, 3) : [];
  if (!paints.length) return icon;
  const pile = els.length > 1 && paints.length === 1 ? [paints[0], paints[0]] : paints;
  return <span className="ed-pile" data-many={els.length > 1 || undefined}>{pile.map((paint, i) => <i key={i} style={{ "--paint": paint, "--n": i } as CSSProperties}>{icon}</i>)}</span>;
}

export function Elements() {
  const session = useSession();
  const { t } = session;
  const doc = useSettled();
  const selection = useNow((s) => s.selection);
  const front = Math.min(useView((v) => v.page), doc.pages.length - 1);
  const [open, setOpen] = useState<Set<string>>(new Set());
  const [shown, setShown] = useState<string | null>(null);
  const [pulled, setPulled] = useState<{ keys: string[]; gap: Gap; depth: number } | null>(null);
  const list = useRef<HTMLUListElement>(null);
  const clicked = useRef(false);
  const [chosen] = selection;
  // The list follows the selection to another page, and opens what is around it.
  const page = chosen ? Math.max(0, session.pageOf(chosen)) : front;
  const { elements } = doc.pages[page];
  const only = selection.length === 1 ? chosen : null;
  if (only !== shown) {
    setShown(only);
    const doors = (only && doorsTo(elements, only)) || [];
    if (doors.some((door) => !open.has(door))) setOpen(new Set([...open, ...doors]));
  }
  const rows = rowsOf(elements, open);

  useLayoutEffect(() => {
    // A click in the list must not move the list.
    if (chosen && !clicked.current) list.current?.children[rows.findLastIndex((row) => idsOf(row).includes(chosen))]?.scrollIntoView({ block: "nearest" });
    clicked.current = false;
  }, [chosen]);

  const rowAt = (event: SyntheticEvent) => rows.find((row) => row.key === (event.target as HTMLElement).closest<HTMLElement>("[data-key]")?.dataset.key);

  function select(event: MouseEvent, row: Row) {
    const from = rows.findLastIndex((one) => idsOf(one).includes(chosen));
    const to = rows.indexOf(row);
    clicked.current = true;
    if (event.shiftKey && from >= 0) {
      // Only what lies in the same group, or a group and its own elements would move twice.
      const between = rows.slice(Math.min(from, to), Math.max(from, to) + 1).filter((one) => one.parent === row.parent);
      session.select([...new Set(between.flatMap(idsOf))]);
    } else session.select(idsOf(row), event.metaKey || event.ctrlKey);
    session.show(...idsOf(row));
  }
  function toggle(row: Row, isOpen = !row.open) {
    const doors = doorsOf(row.els);
    setOpen(new Set(isOpen ? [...open, ...doors] : [...open].filter((door) => !doors.includes(door))));
  }
  function onClick(event: MouseEvent) {
    const row = rowAt(event);
    const what = (event.target as HTMLElement).closest("button");
    if (!row || !what) return;
    if (what.className === "ed-fold") toggle(row);
    else if (what.className === "ed-name") select(event, row);
    else if (row.els.every((el) => el.locked)) session.unlock(idsOf(row));
    else session.patch({ locked: true }, true, idsOf(row));
  }
  function onKeyDown(event: KeyboardEvent<HTMLElement>) {
    const buttons = [...list.current!.querySelectorAll<HTMLElement>(".ed-name")];
    const at = buttons.indexOf(document.activeElement as HTMLElement);
    const row = rows[at];
    if (!row) return;
    const { key } = event;
    if (event.altKey && (key === "ArrowUp" || key === "ArrowDown")) {
      event.preventDefault();
      return session.order(key === "ArrowUp" ? "backward" : "forward");
    }
    if (row.open !== undefined && key === (row.open ? "ArrowLeft" : "ArrowRight")) {
      event.preventDefault();
      return toggle(row);
    }
    const to = key === "ArrowDown" ? at + 1 : key === "ArrowUp" ? at - 1 : key === "Home" ? 0 : key === "End" ? buttons.length - 1 : -1;
    if (!buttons[to]) return;
    event.preventDefault();
    buttons[to].focus();
    buttons[to].click();
  }
  function onPointerDown(event: PointerEvent) {
    const row = rowAt(event);
    if (event.button || !row || !(event.target as HTMLElement).closest(".ed-grip")) return;
    event.preventDefault();
    // A row that is part of the selection takes the others from its group along.
    const own = idsOf(row);
    const beside = selection.filter((id) => rows.some((one) => one.parent === row.parent && idsOf(one).includes(id)));
    const ids = own.every((id) => beside.includes(id)) ? beside : own;
    const items = [...list.current!.children] as HTMLElement[];
    const near = rows.flatMap((one, i) => (one.parent === row.parent ? [{ y: items[i].offsetTop, index: one.at }] : []));
    const last = rows.findLastIndex((one) => one.parent === row.parent);
    const end = rows.findIndex((one, i) => i > last && one.depth < row.depth);
    const bottom = items[(end < 0 ? rows.length : end) - 1];
    near.push({ y: bottom.offsetTop + bottom.offsetHeight, index: rows[last].at + rows[last].els.length });
    if (session.refuses(ids)) return;
    pullRow(event.nativeEvent, list.current!, near, (gap) => {
      setPulled(gap && { keys: ids, gap, depth: row.depth });
      if (gap) session.place(ids, gap.index, false);
      else session.cancel();
    }, (index) => session.place(ids, index));
  }
  if (!rows.length) return <p className="ed-none">{t("This page is empty. Every text, shape and image you add shows up here.")}</p>;
  return (
    <ul
      className="ed-list" ref={list} data-pulling={pulled ? "" : undefined} onClick={onClick} onKeyDown={onKeyDown} onPointerDown={onPointerDown}
      onPointerOver={(event) => { const row = event.pointerType === "mouse" && rowAt(event); if (row) session.hover(...idsOf(row)); }} onPointerLeave={() => session.hover()}
    >
      {rows.map((row) => {
        const ids = idsOf(row);
        const count = ids.filter((id) => selection.includes(id)).length;
        const name = ids.length > 1 ? `${ids.length} ${t(manyOf(row.els[0]))}` : nameOf(row.els[0], t);
        return <ElementRow key={row.key} row={row} name={name} selected={count === ids.length ? "all" : count && !row.open ? "some" : undefined} pulled={pulled?.keys.includes(ids[0]) || undefined} />;
      })}
      {pulled && <li className="ed-drop" role="presentation" style={{ top: pulled.gap.y, left: 12 + pulled.depth * 14 }} />}
    </ul>
  );
}

type RowProps = { row: Row; name: string; selected?: "all" | "some"; pulled?: boolean };

const ElementRow = memo(function ElementRow({ row, name, selected, pulled }: RowProps) {
  const { t } = useSession();
  const { els, depth, open } = row;
  const hovered = useNow((s) => els.some((el) => s.hover.includes(el.id!)));
  const locked = els.every((el) => el.locked);
  const isRun = els.length > 1;
  return (
    <li className="ed-item" data-key={row.key} data-away={els.every((el) => el.hidden) || undefined} data-selected={selected} data-hover={hovered || undefined} data-pulled={pulled} style={{ paddingLeft: 12 + depth * 14 }}>
      {open !== undefined && (
        <button type="button" className="ed-fold" aria-expanded={open} aria-label={isRun ? `${t(open ? "Close" : "Open")}: ${name}` : t(open ? "Close the group" : "Open the group")}><Icon name="right" size={12} /></button>
      )}
      <button type="button" className="ed-name" aria-current={selected === "all" || undefined} title={name.length > 24 ? name : undefined}>
        <Sign els={els} /><span>{name}</span>
      </button>
      <IconButton className="ed-lock" size="s" icon={locked ? "lock" : "unlock"} label={t(locked ? "Unlock" : "Lock")} data-on={locked ? "" : undefined} />
      <span className="ed-grip" aria-hidden="true"><Icon name="grip" /></span>
    </li>
  );
}, (a, b) => a.name === b.name && a.selected === b.selected && a.pulled === b.pulled && lookOf(a.row) === lookOf(b.row));

/** Everything in a row that people can see. */
const lookOf = ({ els, depth, open }: Row) => JSON.stringify([depth, open, els.map((el) => [el.id, el.type, el.locked, el.hidden, paintOf(el.fill)])]);
