/** The windows for page numbers, a watermark and passwords, and how the first two look on a page. */

import { useState, type FormEvent, type ReactNode } from "react";
import { Button, Dialog, Slider, Switch, Tabs } from "@bloodmark/react/ui";
import type { Stamps } from "./desk";
import { numberElement, watermarkElement, type Numbers, type Watermark } from "./stamp";

/** The window puts the cursor here when it opens. React keeps its own `autoFocus` from the browser. */
const first = (field: HTMLElement | null) => field?.setAttribute("autofocus", "");

const Form = ({ title, ok, off, onOk, onOff, onClose, children }: { title: string; ok: string; off?: string; onOk: () => void; onOff?: () => void; onClose: () => void; children: ReactNode }) => (
  <Dialog open onClose={onClose} title={title} width={440}>
    <form className="bm-dialog-body tl-form" onSubmit={(event: FormEvent) => { event.preventDefault(); onOk(); }}>
      {children}
      <footer>{off && <Button type="button" onClick={onOff}>{off}</Button>}<Button type="submit" kind="primary">{ok}</Button></footer>
    </form>
  </Dialog>
);

export function NumbersDialog({ now, pages, onDone, onClose }: { now?: Numbers; pages: number; onDone: (numbers?: Numbers) => void; onClose: () => void }) {
  const [own, setOwn] = useState<Numbers>(now ?? { place: "center", top: false, from: 1, style: "1" });
  const last = own.from + pages - 1;
  return (
    <Form title="Page numbers" ok={now ? "Change them" : "Add them"} off={now && "Remove them"} onOff={() => onDone()} onOk={() => onDone(own)} onClose={onClose}>
      <Tabs label="Side" value={own.place} onChange={(place) => setOwn({ ...own, place })} options={[{ value: "left", label: "Left" }, { value: "center", label: "Middle" }, { value: "right", label: "Right" }]} />
      <Tabs label="End of the page" value={own.top ? "top" : "bottom"} onChange={(end) => setOwn({ ...own, top: end === "top" })} options={[{ value: "bottom", label: "At the bottom" }, { value: "top", label: "At the top" }]} />
      <Tabs label="Look" value={own.style} onChange={(style) => setOwn({ ...own, style })} options={[{ value: "1", label: `${own.from}` }, { value: "1 / 9", label: `${own.from} / ${last}` }, { value: "Page 1 of 9", label: `Page ${own.from} of ${last}` }]} />
      <label>Number of the first page<input className="bm-field" type="number" min={0} max={99999} value={own.from} onChange={(event) => setOwn({ ...own, from: Math.min(99999, Math.max(0, Math.round(Number(event.target.value)) || 0)) })} /></label>
    </Form>
  );
}

export function WatermarkDialog({ now, onDone, onClose }: { now?: Watermark; onDone: (watermark?: Watermark) => void; onClose: () => void }) {
  const [own, setOwn] = useState<Watermark>(now ?? { text: "Draft", color: "#c02626", opacity: 0.2, slanted: true });
  return (
    <Form title="Watermark" ok={now ? "Change it" : "Add it"} off={now && "Remove it"} onOff={() => onDone()} onOk={() => onDone(own.text.trim() ? own : undefined)} onClose={onClose}>
      <label>Words<input className="bm-field" value={own.text} maxLength={60} ref={first} onChange={(event) => setOwn({ ...own, text: event.target.value })} /></label>
      <Slider label="Strength" min={5} max={100} value={Math.round(own.opacity * 100)} onChange={(value) => setOwn({ ...own, opacity: value / 100 })} />
      <Tabs label="Colour" value={own.color} onChange={(color) => setOwn({ ...own, color })} options={[{ value: "#c02626", label: "Red" }, { value: "#1d3fb0", label: "Blue" }, { value: "#444444", label: "Grey" }]} />
      <Switch checked={own.slanted} onChange={(slanted) => setOwn({ ...own, slanted })}>Slanted</Switch>
    </Form>
  );
}

/** Asks for the password of a locked file, or for the one of a new file. `check` says what is wrong with it. */
export function PasswordDialog({ title, note, ok, fresh, onDone, onClose }: { title: string; note: string; ok: string; fresh?: boolean; onDone: (word: string) => Promise<string | void> | string | void; onClose: () => void }) {
  const [word, setWord] = useState(""), [wrong, setWrong] = useState("");
  return (
    <Form title={title} ok={ok} onOk={async () => { if (word) setWrong((await onDone(word)) || ""); }} onClose={onClose}>
      <p>{note}</p>
      <label>Password<input className="bm-field" type={fresh ? "text" : "password"} value={word} ref={first} autoComplete="off" spellCheck={false} aria-invalid={!!wrong || undefined} onChange={(event) => { setWord(event.target.value); setWrong(""); }} /></label>
      {wrong && <p role="alert" className="tl-wrong">{wrong}</p>}
    </Form>
  );
}

/** The stamps on a small page of the desk. */
export function StampsOn({ stamps: { numbers, watermark }, index, total, w, h }: { stamps: Stamps; index: number; total: number; w: number; h: number }) {
  if (!numbers && !watermark) return null;
  const list = [...(watermark ? [watermarkElement(watermark, w, h)] : []), ...(numbers ? [numberElement(numbers, index, total, w, h)] : [])] as any[];
  return (
    <svg className="tl-stamps" viewBox={`0 0 ${w} ${h}`} aria-hidden="true">
      {list.map((el, i) => <text key={i} x={el.x + el.max_width * { left: 0, center: 0.5, right: 1 }[el.align as "left"]} y={el.y + el.font_size * 0.95} textAnchor={{ left: "start", center: "middle", right: "end" }[el.align as "left"] as "start"} fontSize={el.font_size} fill={el.color ?? "#000"} opacity={el.opacity} fontFamily="Helvetica, Arial, sans-serif" transform={el.transform && `rotate(${el.transform.rotate} ${w / 2} ${h / 2})`}>{el.text}</text>)}
    </svg>
  );
}
