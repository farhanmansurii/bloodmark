/** Everything that opens in front of the pages: menus, small panels, lists at the caret. One function puts all of them in place. */

import { useEffect, useId, useLayoutEffect, useRef, useState, type ComponentProps, type KeyboardEvent, type PointerEvent, type ReactNode, type RefObject } from "react";
import { Icon, type IconName } from "./icons";

export type Kind = "primary" | "secondary" | "ghost";
export type Side = "bottom" | "top" | "right" | "left";
export type Align = "start" | "center" | "end";
export type At = Pick<DOMRect, "left" | "top" | "right" | "bottom">;

/**
 * Puts an open layer next to a place on the screen, or on the other side when there is no room. All of it stays in view, also above the keyboard of a phone.
 * `free` is something that people look at meanwhile. The layer opens away from it, or beside it, and covers it only when nothing else has room.
 */
export function place(layer: HTMLElement, at: At, side: Side = "bottom", align: Align = "start", gap = 6, free?: At | null) {
  if (free) side = at.top >= free.bottom ? "bottom" : "top";
  const { width, height, offsetLeft, offsetTop } = visualViewport!;
  const [left, top, right, bottom] = [offsetLeft + 8, offsetTop + 8, offsetLeft + width - 8, offsetTop + height - 8];
  layer.style.setProperty("--room", `${height - 16}px`);
  const { offsetWidth: w, offsetHeight: h } = layer;

  const fit = (want: number, low: number, high: number) => Math.max(low, Math.min(high, want));
  const along = (from: number, to: number, long: number) => (align === "start" ? from : align === "end" ? to - long : (from + to - long) / 2);
  function beside(from: number, to: number, long: number, low: number, high: number, after: boolean) {
    const [roomBefore, roomAfter] = [from - gap - low, high - to - gap];
    const wanted = after ? roomAfter : roomBefore;
    const isAfter = long <= wanted || wanted >= Math.max(roomBefore, roomAfter) ? after : !after;
    return isAfter ? to + gap : from - gap - long;
  }
  const isUpright = side === "bottom" || side === "top";
  let x = fit(isUpright ? along(at.left, at.right, w) : beside(at.left, at.right, w, left, right, side === "right"), left, right - w);
  const y = fit(isUpright ? beside(at.top, at.bottom, h, top, bottom, side === "bottom") : along(at.top, at.bottom, h), top, bottom - h);
  if (free && x < free.right && x + w > free.left && y < free.bottom && y + h > free.top) {
    const [after, before] = [free.right + 12, free.left - 12 - w];
    x = after + w <= right ? after : before >= left ? before : x;
  }
  layer.style.left = `${x}px`;
  layer.style.top = `${y}px`;
  // It grows out of the place that it belongs to.
  layer.style.setProperty("--from", `${fit((at.left + at.right) / 2 - x, 0, w)}px ${fit((at.top + at.bottom) / 2 - y, 0, h)}px`);
}

/** Keeps an open layer in its place, also when its content grows. The browser asks for this before it paints. */
function usePlace(layer: RefObject<HTMLElement | null>, open: boolean, at: () => At, side?: Side, align?: Align, gap?: number, free?: () => At | null) {
  useLayoutEffect(() => {
    if (!open) return;
    const put = () => place(layer.current!, at(), side, align, gap, free?.());
    const watch = new ResizeObserver(put);
    watch.observe(layer.current!);
    visualViewport!.addEventListener("resize", put);
    return () => {
      watch.disconnect();
      visualViewport!.removeEventListener("resize", put);
    };
  });
}

/** What a key opens is there at once. Only a pointer gets motion. */
const calm = (layer: HTMLElement, trigger: HTMLElement) => layer.toggleAttribute("data-instant", trigger.matches(":focus-visible"));

/** Moves the focus along a row of controls with two arrow keys, Home and End. */
export function arrows(event: KeyboardEvent<HTMLElement>, items: HTMLElement[], back: string, next: string): HTMLElement | undefined {
  const at = items.indexOf(document.activeElement as HTMLElement);
  const to = event.key === next ? at + 1 : event.key === back ? (at < 0 ? items.length : at) - 1 : event.key === "Home" ? 0 : event.key === "End" ? items.length - 1 : null;
  if (to === null || !items.length) return;
  event.preventDefault();
  const item = items[(to + items.length) % items.length];
  item.focus();
  return item;
}

export type MenuItem =
  | "-"
  | { title: string }
  | {
      label: string;
      note?: string;
      icon?: IconName;
      /** Stands in place of the icon: a colour, a line, a word in its font. */
      face?: ReactNode;
      shortcut?: string;
      checked?: boolean;
      /** Makes the item a switch. The menu stays open when it flips. */
      on?: boolean;
      disabled?: boolean;
      href?: string;
      /** While the pointer or an arrow key is on the item, to show the choice on the page. `onLeave` of the menu takes it back. */
      onPoint?: () => void;
      onSelect?: () => void;
    };

function MenuItems({ items, close }: { items: MenuItem[]; close: () => void }) {
  return items.map((item, i) => {
    if (item === "-") return <hr key={i} />;
    if ("title" in item) return <p key={i} className="bm-menu-title">{item.title}</p>;
    const body = (
      <>
        {item.face ?? (item.icon && <Icon name={item.icon} />)}
        <span className="bm-menu-label">{item.label}{item.note && <small>{item.note}</small>}</span>
        {item.checked && <Icon name="check" />}
        {item.on !== undefined && <span className="bm-switch" aria-hidden="true"><i data-on={item.on || undefined} /></span>}
        {item.shortcut && <kbd className="bm-kbd">{item.shortcut}</kbd>}
      </>
    );
    if (item.href) return <a key={i} role="menuitem" className="bm-menu-item" href={item.href} onClick={close}>{body}</a>;
    return (
      <button
        key={i} type="button" className="bm-menu-item" tabIndex={-1}
        role={item.on !== undefined ? "menuitemcheckbox" : item.checked === undefined ? "menuitem" : "menuitemradio"} aria-checked={item.on ?? item.checked} aria-disabled={item.disabled || undefined}
        onFocus={item.onPoint} onClick={() => { if (item.disabled) return; if (item.on === undefined) close(); item.onSelect?.(); }}
      >{body}</button>
    );
  });
}

/** The keys and the pointer of a menu. The item under the pointer has the focus. */
const inMenu = (close: () => void) => ({
  role: "menu",
  tabIndex: -1,
  onKeyDown(event: KeyboardEvent<HTMLElement>) {
    if (!event.metaKey && !event.ctrlKey) event.stopPropagation();
    if (event.key === "Tab") close();
    const items = [...event.currentTarget.querySelectorAll<HTMLElement>("[role^=menuitem]:not([aria-disabled=true])")];
    if (arrows(event, items, "ArrowUp", "ArrowDown") || event.key.length > 1 || event.key === " " || event.metaKey || event.ctrlKey || event.altKey) return;
    // A letter goes to the next item that begins with it.
    const at = items.indexOf(document.activeElement as HTMLElement) + 1;
    [...items.slice(at), ...items.slice(0, at)].find((item) => item.querySelector(".bm-menu-label")!.textContent!.toLowerCase().startsWith(event.key.toLowerCase()))?.focus();
  },
  onPointerMove(event: PointerEvent<HTMLElement>) {
    const item = (event.target as Element).closest<HTMLElement>("[role^=menuitem]");
    if (event.pointerType === "mouse" && item && item !== document.activeElement) item.focus({ preventScroll: true });
  },
});

/** A button that opens a list of actions. The list grows out of the button. A function makes the items each time it opens. */
export function Menu({ items: given, side, align = "start", children, label, kind = "ghost", size, square, onLeave }: { items: MenuItem[] | (() => MenuItem[]); side?: Side; align?: Align; children: ReactNode; label?: string; kind?: Kind; size?: "s"; square?: boolean; onLeave?: () => void }) {
  const id = useId();
  const trigger = useRef<HTMLButtonElement>(null);
  const menu = useRef<HTMLDivElement>(null);
  const [open, setOpen] = useState(false);
  const [made, setMade] = useState<MenuItem[]>([]);
  const items = typeof given === "function" ? made : given;
  usePlace(menu, open, () => trigger.current!.getBoundingClientRect(), side, align);
  const close = () => menu.current?.hidePopover();
  return (
    <>
      <button ref={trigger} type="button" className="bm-btn" data-kind={kind} data-size={size} data-square={square ? "" : undefined} data-on={open || undefined} popoverTarget={id} aria-haspopup="menu" aria-expanded={open} aria-label={label} data-tip={square ? label : undefined}>
        {square ? children : <span className="bm-btn-label">{children}</span>}
      </button>
      <div
        ref={menu} id={id} popover="auto" aria-label={label} className="bm-menu" {...inMenu(close)}
        onBeforeToggle={(e) => {
          const opens = e.newState === "open";
          setOpen(opens);
          if (!opens) return onLeave?.();
          calm(menu.current!, trigger.current!);
          if (typeof given === "function") setMade(given());
        }}
        onToggle={(e) => {
          if (e.newState !== "open") return;
          // A list of choices opens at the one that is chosen. With keys, any other list opens at its first item.
          const all = menu.current!;
          const chosen = all.querySelector<HTMLElement>("[role=menuitemradio][aria-checked=true]");
          (chosen ?? (trigger.current!.matches(":focus-visible") ? all.querySelector<HTMLElement>("[role^=menuitem]") : null) ?? all).focus();
        }}
      ><MenuItems {...{ items, close }} /></div>
    </>
  );
}

/** A menu at a point, such as the one of a right-click. It is open while it is rendered. */
export function MenuAt({ x, y, label, items, onClose }: { x: number; y: number; label: string; items: MenuItem[]; onClose: () => void }) {
  return <Float at={{ left: x, right: x, top: y, bottom: y }} gap={2} label={label} className="bm-menu" onClose={onClose} {...inMenu(onClose)}><MenuItems items={items} close={onClose} /></Float>;
}

/**
 * A button with a small panel: colours, a font, the numbers of a graph. Esc or a press outside closes it.
 * It takes no focus, so text on the page stays selected. An element inside with `data-focus` gets it.
 */
export function Pop({ label, shortcut, icon, face, side, align, free, kind = "ghost", size, disabled, className = "", onLeave, children }: {
  label: string; shortcut?: string; icon?: IconName;
  /** What the button shows, when an icon is not enough. */
  face?: ReactNode;
  side?: Side; align?: Align; kind?: Kind; size?: "s"; disabled?: boolean; className?: string;
  /** What has to stay in sight, such as the element that the panel changes. */
  free?: () => At | null;
  /** The panel closes. The place to take back what only the pointer showed. */
  onLeave?: () => void;
  children: ReactNode | ((close: () => void) => ReactNode);
}) {
  const id = useId();
  const trigger = useRef<HTMLButtonElement>(null);
  const panel = useRef<HTMLDivElement>(null);
  const [open, setOpen] = useState(false);
  const [filled, setFilled] = useState(false);
  usePlace(panel, open, () => trigger.current!.getBoundingClientRect(), side, align, undefined, free);
  // The content stays until the panel has faded.
  useEffect(() => {
    if (open) return;
    const timer = setTimeout(() => setFilled(false), 160);
    return () => clearTimeout(timer);
  }, [open]);
  return (
    <>
      <button ref={trigger} type="button" className={`bm-btn ${className}`} data-kind={kind} data-size={size} data-square={face ? undefined : ""} data-on={open || undefined} disabled={disabled} popoverTarget={id} aria-haspopup="dialog" aria-expanded={open} aria-label={label} data-tip={label} data-key={shortcut}>
        {face ?? <Icon name={icon!} />}
      </button>
      <div
        ref={panel} id={id} popover="auto" role="dialog" aria-label={label} className="bm-pop"
        onKeyDown={(e) => { if (!e.metaKey && !e.ctrlKey) e.stopPropagation(); }}
        onBeforeToggle={(e) => { const opens = e.newState === "open"; setOpen(opens); if (opens) { calm(panel.current!, trigger.current!); setFilled(true); } else onLeave?.(); }}
        onToggle={(e) => { if (e.newState === "open") panel.current!.querySelector<HTMLElement>("[data-focus]")?.focus(); }}
      >{filled && (typeof children === "function" ? children(() => panel.current?.hidePopover()) : children)}</div>
    </>
  );
}

/**
 * A layer at any place on the screen, open while it is rendered. Esc, a press outside and a scroll ask to close it.
 * With `hold` it takes no focus and asks nothing: for a list that a text field drives. `onClose` gets the event, so a layer can stay when people scroll.
 */
export function Float({ at, side, align, gap, hold = false, label, className = "bm-pop", onClose, children, ...rest }: Omit<ComponentProps<"div">, "popover"> & { at: At; side?: Side; align?: Align; gap?: number; hold?: boolean; label: string; onClose?: (event?: Event) => void }) {
  const layer = useRef<HTMLDivElement>(null);
  const leave = useRef(onClose);
  leave.current = onClose;
  usePlace(layer, true, () => at, side, align, gap);
  useLayoutEffect(() => {
    const own = layer.current!;
    const before = document.activeElement as HTMLElement | null;
    own.togglePopover(true);
    if (hold) return;
    own.focus({ preventScroll: true });
    const close = (event: Event) => leave.current?.(event);
    const outside = (event: Event) => { if (!own.contains(event.target as Node)) close(event); };
    const escape = (event: globalThis.KeyboardEvent) => {
      if (event.key !== "Escape" || event.isComposing) return;
      event.preventDefault();
      event.stopPropagation();
      close(event);
    };
    addEventListener("pointerdown", outside, true);
    addEventListener("wheel", outside, { capture: true, passive: true });
    addEventListener("keydown", escape, true);
    addEventListener("blur", close);
    return () => {
      removeEventListener("pointerdown", outside, true);
      removeEventListener("wheel", outside, true);
      removeEventListener("keydown", escape, true);
      removeEventListener("blur", close);
      if (own.contains(document.activeElement) || document.activeElement === document.body) before?.focus({ preventScroll: true });
    };
  }, [hold]);
  return <div ref={layer} popover="manual" data-instant="" aria-label={label} className={className} tabIndex={hold ? undefined : -1} {...rest}>{children}</div>;
}
