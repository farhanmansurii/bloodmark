/** A colour: its swatch, its number, and a window with the colours that the document already uses. */

import { useId, useRef, useState, type CSSProperties, type KeyboardEvent, type PointerEvent, type ReactNode } from "react";
import type { Json } from "@bloodmark/editor";
import { Button } from "./ui";
import { coloursIn, cssOf, readHex, toHex, toHsv, type Hsv } from "./color.ts";
import { between } from "./geometry.ts";
import { useNow, useSession } from "./session.ts";

type Props = {
  /** Stands inside the field. */
  name?: string;
  label: string;
  /** `null` when the selected elements differ, `undefined` when there is no colour. */
  value: Json | undefined;
  /** What "no colour" is called. Without it, a colour is needed. */
  none?: string;
  onChange: (value: string, done: boolean) => void;
  /** A number at the right end of the field, such as the opacity. */
  children?: ReactNode;
};

/** The size of the picker, with the space around it. */
const WIDE = 236;
const HIGH = 364;
const hexOf = (value: Json | undefined) => (typeof value === "string" ? readHex(value) : null);

/** A swatch that opens the picker. */
export function ColorButton({ label, value, none, onChange, tip }: Omit<Props, "name" | "children"> & { tip?: boolean }) {
  const { t } = useSession();
  const id = useId();
  const swatch = useRef<HTMLButtonElement>(null);
  const card = useRef<HTMLDivElement>(null);
  const [open, setOpen] = useState(false);
  const css = cssOf(value);

  function place() {
    const own = swatch.current!;
    const at = own.getBoundingClientRect();
    const put = (style: Partial<CSSStyleDeclaration>) => Object.assign(card.current!.style, { top: "auto", bottom: "auto" }, style);
    // Beside the panel, so its labels and the page both stay in view.
    const beside = (own.closest(".ed-panel")?.getBoundingClientRect().left ?? 0) - WIDE - 8;
    if (beside > 8) return put({ left: `${beside}px`, top: `${between(at.top - 47, 60, Math.max(60, innerHeight - HIGH))}px`, transformOrigin: "top right" });
    // At a text it goes below the words or above them, because people look at the words while they pick.
    const words = (own.closest(".ed-paper")?.querySelector(".ed-type") ?? own).getBoundingClientRect();
    const [high, low] = [Math.min(at.top, words.top) - 8, Math.max(at.bottom, words.bottom) + 8];
    const left = `${between(at.left - 8, 8, innerWidth - WIDE - 8)}px`;
    if (low + HIGH <= innerHeight) put({ left, top: `${low}px`, transformOrigin: "top left" });
    else put({ left, bottom: `${innerHeight - Math.max(high, HIGH)}px`, transformOrigin: "bottom left" });
  }
  return (
    <>
      <button ref={swatch} type="button" className="ed-swatch" popoverTarget={id} aria-label={`${label}. ${t("Pick a colour")}`} aria-expanded={open} data-tip={tip ? label : undefined} data-none={css || value === null ? undefined : ""} style={{ background: css }} />
      <div
        id={id} ref={card} popover="auto" role="dialog" aria-label={label} className="ed-picker"
        onBeforeToggle={(e) => { if (e.newState === "open") place(); }} onToggle={(e) => setOpen(e.newState === "open")}
      >{open && <Picker {...{ label, hex: hexOf(value), none, onChange }} />}</div>
    </>
  );
}

export function ColorField({ name, label, value, none, onChange, children }: Props) {
  const { t } = useSession();
  const [draft, setDraft] = useState<string | null>(null);
  const hex = hexOf(value);
  const text = hex ? hex.slice(1).toUpperCase() : value === null ? "" : cssOf(value) ? t("Blend") : none ?? "";

  const save = () => {
    const next = draft === null ? null : readHex(draft);
    setDraft(null);
    if (next && next !== hex) onChange(next, true);
  };
  return (
    <div className="ed-well">
      {name && <span className="ed-name-in">{name}</span>}
      <ColorButton {...{ label, value, none, onChange }} />
      <input
        type="text" autoComplete="off" spellCheck={false} enterKeyHint="done" aria-label={label} placeholder={value === null ? t("Mixed") : undefined}
        value={draft ?? text} onFocus={(e) => e.currentTarget.select()} onChange={(e) => setDraft(e.target.value)} onBlur={save}
        onKeyDown={(e) => {
          if (e.key === "Enter") { save(); e.currentTarget.select(); }
          if (e.key === "Escape") setDraft(null);
        }}
      />
      {children && <div className="ed-tail">{children}</div>}
    </div>
  );
}

export function Picker({ label, hex: value, none, onChange }: { label: string; hex: string | null; none?: string; onChange: Props["onChange"] }) {
  const session = useSession();
  const { t } = session;
  // The page shows the colour under the pointer. The picker itself stays still meanwhile.
  const [pointed, setPointed] = useState<{ hex: string | null } | null>(null);
  const hex = pointed ? pointed.hex : value;
  const show = (colour: string) => ({
    onPointerEnter: (e: PointerEvent) => { if (e.pointerType === "mouse") { setPointed({ hex }); onChange(colour, false); } },
    onPointerLeave: () => { if (pointed) { setPointed(null); session.cancel(); } },
    onClick: () => { setPointed(null); onChange(colour, true); },
  });
  // Black and white have no hue of their own, so the last one stays here.
  const [hsv, setHsv] = useState<Hsv>(() => toHsv(hex ?? "#4b5563"));
  const mine = useRef(hex);
  if (hex && hex !== mine.current) {
    mine.current = hex;
    setHsv(toHsv(hex));
  }
  const doc = useNow((s) => s.doc);
  const [used] = useState(() => coloursIn(doc).slice(0, 24));

  function set(change: Partial<Hsv>, done: boolean) {
    const next = { ...hsv, ...change };
    setHsv(next);
    mine.current = toHex(next);
    onChange(mine.current, done);
  }
  /** A field that people can drag in and move through with the arrow keys. */
  const slide = (read: (x: number, y: number) => Partial<Hsv>, keys: (dx: number, dy: number) => Partial<Hsv>) => ({
    tabIndex: 0,
    onPointerDown(event: PointerEvent<HTMLElement>) {
      if (event.button) return;
      const area = event.currentTarget;
      const box = area.getBoundingClientRect();
      const at = (e: { clientX: number; clientY: number }) => read(between((e.clientX - box.left) / box.width, 0, 1), between((e.clientY - box.top) / box.height, 0, 1));
      let now = at(event);
      area.setPointerCapture(event.pointerId);
      set(now, false);
      const move = (e: globalThis.PointerEvent) => set((now = at(e)), false);
      area.addEventListener("pointermove", move);
      area.addEventListener("lostpointercapture", () => {
        area.removeEventListener("pointermove", move);
        set(now, true);
      }, { once: true });
    },
    onKeyDown(event: KeyboardEvent) {
      const step = event.shiftKey ? 10 : 1;
      const dx = event.key === "ArrowRight" ? step : event.key === "ArrowLeft" ? -step : 0;
      const dy = event.key === "ArrowDown" ? step : event.key === "ArrowUp" ? -step : 0;
      if (!dx && !dy) return;
      event.preventDefault();
      set(keys(dx, dy), true);
    },
  });

  return (
    <>
      <div
        className="ed-shade" role="slider" aria-label={t("Strength and brightness")} aria-valuenow={Math.round(hsv.s * 100)} aria-valuetext={`${Math.round(hsv.s * 100)}%, ${Math.round(hsv.v * 100)}%`}
        style={{ "--hue": `hsl(${hsv.h} 100% 50%)` } as CSSProperties}
        {...slide((x, y) => ({ s: x, v: 1 - y }), (dx, dy) => ({ s: between(hsv.s + dx / 100, 0, 1), v: between(hsv.v - dy / 100, 0, 1) }))}
      ><i style={{ left: `${hsv.s * 100}%`, top: `${(1 - hsv.v) * 100}%`, background: toHex(hsv) }} /></div>
      <div
        className="ed-hue" role="slider" aria-label={t("Colour tone")} aria-valuemin={0} aria-valuemax={360} aria-valuenow={Math.round(hsv.h)}
        {...slide((x) => ({ h: x * 359.9 }), (dx, dy) => ({ h: (hsv.h + dx - dy + 360) % 360 }))}
      ><i style={{ left: `${(hsv.h / 360) * 100}%`, background: `hsl(${hsv.h} 100% 50%)` }} /></div>
      {used.length > 0 && (
        <>
          <h4>{t("In this document")}</h4>
          <div className="ed-used" role="group" aria-label={t("In this document")}>
            {used.map((colour) => (
              <button key={colour} type="button" className="ed-swatch" aria-label={colour.toUpperCase()} aria-pressed={colour === hex} data-tip={colour.toUpperCase()} style={{ background: colour }} {...show(colour)} />
            ))}
          </div>
        </>
      )}
      {none && <Button size="s" aria-label={`${label}: ${none}`} {...show("none")}>{none}</Button>}
    </>
  );
}
