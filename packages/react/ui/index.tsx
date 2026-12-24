/** The controls that the playground, the editor and the docs share. Import `ui.css` once and put class="bm" on the root. */

import { useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore, type ComponentProps, type CSSProperties, type ReactNode, type RefObject } from "react";
import { createPortal } from "react-dom";
import { Icon, type IconName } from "./icons";
import { arrows, place, type Kind } from "./layers";

export { Icon, type IconName };
export * from "./layers";
export * from "./papers";

/** The command key as people see it on their keyboard. */
export const mod = typeof navigator !== "undefined" && /Mac|iP/.test(navigator.platform) ? "⌘" : "Ctrl ";

export function Button({ kind = "secondary", size, icon, busy, children, className = "", ...rest }: ComponentProps<"button"> & { kind?: Kind; size?: "s"; icon?: IconName; busy?: boolean }) {
  return (
    <button type="button" className={`bm-btn ${className}`} data-kind={kind} data-size={size} data-busy={busy || undefined} aria-busy={busy || undefined} {...rest}>
      <span className="bm-btn-label">{icon && <Icon name={icon} />}{children}</span>
    </button>
  );
}

export function IconButton({ label, shortcut, icon, kind = "ghost", size, className = "", ...rest }: Omit<ComponentProps<"button">, "children"> & { label: string; shortcut?: string; icon: IconName; kind?: Kind; size?: "s" }) {
  return (
    <button type="button" className={`bm-btn ${className}`} data-square="" data-kind={kind} data-size={size} aria-label={label} data-tip={label} data-key={shortcut} {...rest}>
      <Icon name={icon} />
    </button>
  );
}

/** Tabs whose highlight slides. The text changes colour exactly at the edge, because the top row is a clipped copy. */
export function Tabs<T extends string>({ label, value, options, onChange, controls, kind }: { label: string; value: T; options: { value: T; label: ReactNode }[]; onChange: (value: T) => void; controls?: string; kind?: "line" }) {
  const root = useRef<HTMLDivElement>(null);
  const top = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const place = () => {
      const row = root.current!.firstElementChild as HTMLElement;
      const on = row.querySelector<HTMLElement>('[aria-selected="true"]');
      if (!on) return;
      const left = on.offsetLeft - row.offsetLeft;
      top.current!.style.setProperty("--left", `${left}px`);
      top.current!.style.setProperty("--right", `${row.offsetWidth - left - on.offsetWidth}px`);
    };
    place();
    const watch = new ResizeObserver(place);
    watch.observe(root.current!);
    return () => watch.disconnect();
  }, [value]);
  useEffect(() => {
    const frame = requestAnimationFrame(() => top.current?.setAttribute("data-moving", ""));
    return () => cancelAnimationFrame(frame);
  }, []);
  return (
    <div className="bm-seg" data-kind={kind} ref={root}>
      <div className="bm-seg-row" role="tablist" aria-label={label} onKeyDown={(e) => arrows(e, [...e.currentTarget.children] as HTMLElement[], "ArrowLeft", "ArrowRight")?.click()}>
        {options.map((o) => (
          <button key={o.value} type="button" role="tab" className="bm-seg-item" aria-selected={o.value === value} aria-controls={controls} tabIndex={o.value === value ? 0 : -1} onClick={() => onChange(o.value)}>{o.label}</button>
        ))}
      </div>
      <div className="bm-seg-top" ref={top} aria-hidden="true">
        <div className="bm-seg-row">{options.map((o) => <span key={o.value} className="bm-seg-item">{o.label}</span>)}</div>
      </div>
    </div>
  );
}

/** A value between two ends, where the eye decides. `done` comes when people let go. */
export function Slider({ label, value, min = 0, max = 100, step = 1, onChange }: { label: string; value: number; min?: number; max?: number; step?: number; onChange: (value: number, done: boolean) => void }) {
  const input = useRef<HTMLInputElement>(null);
  const send = useRef(onChange);
  send.current = onChange;
  useEffect(() => {
    // React has one event for "moves" and "let go", the browser has two.
    const own = input.current!;
    const keep = () => send.current(own.valueAsNumber, true);
    own.addEventListener("change", keep);
    return () => own.removeEventListener("change", keep);
  }, []);
  return <input ref={input} type="range" className="bm-range" aria-label={label} {...{ value, min, max, step }} style={{ "--at": `${((value - min) / (max - min)) * 100}%` } as CSSProperties} onChange={(e) => send.current(e.target.valueAsNumber, false)} />;
}

export function Switch({ checked, onChange, children }: { checked: boolean; onChange: (checked: boolean) => void; children: ReactNode }) {
  return (
    <label className="bm-switch">
      <input type="checkbox" role="switch" checked={checked} onChange={(e) => onChange(e.target.checked)} />
      <i aria-hidden="true" />
      <span>{children}</span>
    </label>
  );
}

/** A window in front of the page. `instant` is for windows that open from the keyboard many times a day. */
export function Dialog({ open, onClose, title, width, instant, head, children }: { open: boolean; onClose: () => void; title: string; width?: number; instant?: boolean; head?: ReactNode; children: ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const dialog = ref.current!;
    if (open && !dialog.open) dialog.showModal();
    if (!open && dialog.open) dialog.close();
  }, [open]);
  return (
    <dialog
      ref={ref} className="bm-dialog" aria-label={title} data-instant={instant || undefined}
      style={width ? ({ "--width": `${width}px` } as CSSProperties) : undefined}
      onClose={onClose}
      onPointerDown={(e) => { if (e.target === e.currentTarget) onClose(); }}
    >
      {head === undefined ? (
        <header className="bm-dialog-head">
          <h2>{title}</h2>
          <IconButton label="Close" shortcut="Esc" icon="close" size="s" onClick={onClose} />
        </header>
      ) : head}
      {children}
    </dialog>
  );
}

type Toast = {
  id: number; title: string; note?: string; tone?: "problem"; action?: { label: string; run: () => void }; leaving?: boolean;
  /** The message went away, and nobody took its action. */
  gone?: () => void;
};
let toasts: Toast[] = [];
let lastToast = 0;
const watchers = new Set<() => void>();
function setToasts(next: Toast[]) {
  toasts = next;
  for (const watcher of watchers) watcher();
}

export function toast(title: string, options: Omit<Toast, "id" | "title" | "leaving"> = {}): number {
  lastToast += 1;
  for (const old of toasts.slice(0, -2)) if (!old.leaving) old.gone?.();
  setToasts([...toasts.slice(-2), { id: lastToast, title, ...options }]);
  return lastToast;
}
export function dismissToast(id: number, taken = false) {
  const own = toasts.find((t) => t.id === id);
  if (!own || own.leaving) return;
  if (!taken) own.gone?.();
  setToasts(toasts.map((t) => (t.id === id ? { ...t, leaving: true } : t)));
  setTimeout(() => setToasts(toasts.filter((t) => t.id !== id)), 200);
}

function ToastCard({ toast: t }: { toast: Toast }) {
  const [held, setHeld] = useState(false);
  useEffect(() => {
    if (held || t.leaving) return;
    let timer = 0;
    // A message that nobody could see must not disappear.
    const run = () => {
      clearTimeout(timer);
      if (!document.hidden) timer = window.setTimeout(() => dismissToast(t.id), t.action || t.tone ? 7000 : 4000);
    };
    run();
    document.addEventListener("visibilitychange", run);
    return () => {
      clearTimeout(timer);
      document.removeEventListener("visibilitychange", run);
    };
  }, [held, t.leaving, t.id, t.action, t.tone]);
  // A press leaves the focus where people work, because the message soon goes away.
  return (
    <div onMouseDown={(e) => e.preventDefault()} className="bm-toast" data-leaving={t.leaving || undefined} data-tone={t.tone} onPointerEnter={() => setHeld(true)} onPointerLeave={() => setHeld(false)} onFocus={() => setHeld(true)} onBlur={() => setHeld(false)}>
      <Icon name={t.tone === "problem" ? "problem" : "check"} />
      <p>{t.title}{t.note && <small>{t.note}</small>}</p>
      {t.action && <Button size="s" onClick={() => { t.action!.run(); dismissToast(t.id, true); }}>{t.action.label}</Button>}
      <IconButton label="Dismiss" icon="close" size="s" onClick={() => dismissToast(t.id)} />
    </div>
  );
}

export function Toaster() {
  const list = useSyncExternalStore((watcher) => { watchers.add(watcher); return () => watchers.delete(watcher); }, () => toasts, () => toasts);
  const ref = useRef<HTMLDivElement>(null);
  const [front, setFront] = useState<Element | null>(null);
  useEffect(() => {
    // An open window makes all that is outside of it dead, also a message. So the messages go into the window in front.
    const next = [...document.querySelectorAll("dialog:modal")].at(-1) ?? null;
    const back = () => setFront(null);
    setFront(next);
    next?.addEventListener("close", back);
    return () => next?.removeEventListener("close", back);
  }, [list.length]);
  useEffect(() => {
    // Open it again for each message, so it sits in front of a window that opened in between.
    ref.current?.hidePopover();
    if (list.length) ref.current?.showPopover();
  }, [list.length, front]);
  const messages = (
    <div ref={ref} popover="manual" className="bm-toasts" role="status" aria-live="polite">
      {list.map((t) => <ToastCard key={t.id} toast={t} />)}
    </div>
  );
  // A window can go away without closing first.
  return front?.isConnected ? createPortal(messages, front) : messages;
}

/** One tooltip for the whole page. Any element with `data-tip` gets it, `data-key` adds a shortcut. */
export function Tooltips() {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const tip = ref.current!;
    let timer = 0;
    let warmUntil = 0;
    let current: HTMLElement | null = null;

    function show(target: HTMLElement, instant: boolean) {
      // The tip would lie on the menu that the button has opened.
      if (target.matches("[aria-expanded=true]")) return;
      const key = target.dataset.key;
      tip.textContent = target.dataset.tip ?? "";
      if (key) tip.append(Object.assign(document.createElement("kbd"), { textContent: key }));
      tip.toggleAttribute("data-instant", instant);
      tip.hidePopover();
      tip.showPopover();
      // Under a bar that stands above something, it would cover just that.
      place(tip, target.getBoundingClientRect(), target.closest("[data-side=above]") ? "top" : "bottom", "center");
      void tip.offsetWidth;
      tip.setAttribute("data-open", "");
    }
    function hide() {
      clearTimeout(timer);
      current = null;
      if (!tip.hasAttribute("data-open")) return;
      warmUntil = performance.now() + 300;
      tip.removeAttribute("data-open");
      tip.hidePopover();
    }
    function over(event: PointerEvent) {
      if (event.pointerType !== "mouse") return;
      const target = (event.target as Element).closest<HTMLElement>("[data-tip]");
      if (target === current) return;
      hide();
      if (!target) return;
      current = target;
      const warm = performance.now() < warmUntil;
      timer = window.setTimeout(() => show(target, warm), warm ? 0 : 450);
    }
    function focus(event: FocusEvent) {
      const target = (event.target as Element).closest<HTMLElement>("[data-tip]");
      if (!target?.matches(":focus-visible")) return;
      // A panel gives the focus back while it closes, and nothing can open during that.
      clearTimeout(timer);
      timer = window.setTimeout(() => show(target, true));
    }
    const events: [string, EventListener][] = [
      ["pointerover", over as EventListener], ["focusin", focus as EventListener],
      ["pointerdown", hide], ["focusout", hide], ["keydown", hide], ["scroll", hide],
    ];
    for (const [name, run] of events) document.addEventListener(name, run, true);
    return () => { for (const [name, run] of events) document.removeEventListener(name, run, true); };
  }, []);
  return <div ref={ref} popover="manual" className="bm-tip" role="presentation" />;
}

/** The logo: a paragraph mark that lets a drop fall, the same as `docs/logo.json`. `off` slides a red print of it out of place: something is wrong. */
export function Mark({ off = false, size = 20 }: { off?: boolean; size?: number }) {
  const sign = <path d="M82 14H184V36H170V126H148V36H128V186H106V110H82A48 48 0 0 1 82 14Z" />;
  const drop = <path d="M159 134C159 134 141 156 141 170A18 18 0 0 0 177 170C177 156 159 134 159 134Z" />;
  return (
    <svg className="bm-mark" data-off={off || undefined} width={size} height={size} viewBox="19 11 180 180" aria-hidden="true">
      <g>{sign}</g>
      {sign}
      <g>{drop}</g>
    </svg>
  );
}

export function CropMarks() {
  return <div className="bm-crop" aria-hidden="true"><i /><i /><i /><i /></div>;
}

/** Changes the width of a pane. It writes the CSS variable on `target`, so a drag does not render React. */
export function Splitter({ label, target, name, initial, min, max }: { label: string; target: RefObject<HTMLElement | null>; name: `--${string}`; initial: number; min: number; max: number }) {
  const key = `bloodmark:${name}`;
  const width = useRef(initial);
  const [now, setNow] = useState(initial);
  const set = (value: number) => {
    width.current = Math.round(Math.min(max, Math.max(min, value)));
    target.current?.style.setProperty(name, `${width.current}px`);
  };
  const keep = () => {
    setNow(width.current);
    localStorage.setItem(key, String(width.current));
  };
  useLayoutEffect(() => {
    set(Number(localStorage.getItem(key)) || initial);
    setNow(width.current);
  }, []);
  return (
    <div
      className="bm-split" role="separator" aria-orientation="vertical" aria-label={label} tabIndex={0}
      aria-valuenow={now} aria-valuemin={min} aria-valuemax={max}
      onDoubleClick={() => { set(initial); keep(); }}
      onKeyDown={(e) => {
        const step = e.key === "ArrowLeft" ? -24 : e.key === "ArrowRight" ? 24 : 0;
        if (!step) return;
        e.preventDefault();
        set(width.current + step);
        keep();
      }}
      onPointerDown={(e) => {
        if (e.button) return;
        const handle = e.currentTarget;
        const from = e.clientX - width.current;
        handle.setPointerCapture(e.pointerId);
        handle.setAttribute("data-drag", "");
        const move = (event: PointerEvent) => set(event.clientX - from);
        const stop = () => {
          handle.removeAttribute("data-drag");
          handle.removeEventListener("pointermove", move);
          handle.removeEventListener("lostpointercapture", stop);
          keep();
        };
        handle.addEventListener("pointermove", move);
        handle.addEventListener("lostpointercapture", stop);
      }}
    />
  );
}
