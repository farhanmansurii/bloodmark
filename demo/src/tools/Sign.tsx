import { useEffect, useRef, useState, type KeyboardEvent, type PointerEvent } from "react";
import { Button, Dialog, IconButton, toast } from "@bloodmark/react/ui";
import { chooseFiles } from "../playground/files";
import { lettersOf, pathOf, PEN, penOf, type Mark, type Pdf, type Sheet } from "./desk";
import { Page } from "./Page";

type Sign = Pick<Mark, "strokes" | "src"> & { ratio: number };
const clamp = (value: number, least: number, most: number) => Math.min(Math.max(value, least), Math.max(least, most));

/** The part of the paper that has ink on it. */
function cut(strokes: [number, number][][]): Sign | null {
  const all = strokes.flat();
  if (all.length < 4) return null;
  const xs = all.map(([x]) => x), ys = all.map(([, y]) => y);
  const [x, y] = [Math.min(...xs), Math.min(...ys)], w = Math.max(Math.max(...xs) - x, 8), h = Math.max(Math.max(...ys) - y, 8);
  return { ratio: w / h, strokes: strokes.map((points) => points.map(([a, b]) => [(a - x) / w, (b - y) / h])) };
}

function Pad({ onDone }: { onDone: (sign: Sign) => void }) {
  const [strokes, setStrokes] = useState<[number, number][][]>([]);
  const box = useRef<SVGSVGElement>(null);
  const at = (event: { clientX: number; clientY: number }): [number, number] => {
    const paper = box.current!.getBoundingClientRect();
    return [event.clientX - paper.left, event.clientY - paper.top];
  };
  const start = (event: PointerEvent<SVGSVGElement>) => {
    if (event.button) return;
    event.currentTarget.setPointerCapture(event.pointerId);
    const first = at(event);
    // A dot is a very short line.
    setStrokes((old) => [...old, [first, [first[0] + 0.1, first[1]]]]);
  };
  const move = (event: PointerEvent<SVGSVGElement>) => {
    if (!event.currentTarget.hasPointerCapture(event.pointerId)) return;
    const more = (event.nativeEvent.getCoalescedEvents?.() ?? []).map(at);
    if (!more.length) more.push(at(event));
    setStrokes((old) => [...old.slice(0, -1), [...old.at(-1)!, ...more]]);
  };
  const ready = cut(strokes);
  const upload = async () => {
    const [file] = await chooseFiles("image/png,image/jpeg,image/webp");
    if (!file) return;
    try {
      const photo = await createImageBitmap(file), canvas = document.createElement("canvas"), scale = Math.min(1, 1200 / photo.width);
      [canvas.width, canvas.height] = [Math.round(photo.width * scale), Math.round(photo.height * scale)];
      canvas.getContext("2d")!.drawImage(photo, 0, 0, canvas.width, canvas.height);
      onDone({ src: canvas.toDataURL("image/png"), ratio: canvas.width / canvas.height });
    } catch {
      toast("This picture cannot be read", { tone: "problem", note: "Use a PNG or a JPEG file." });
    }
  };
  return (
    <div className="bm-dialog-body tl-pad">
      <svg ref={box} onPointerDown={start} onPointerMove={move} role="img" aria-label="Write your signature here with a mouse, a pen or a finger">
        <path d={pathOf({ x: 0, y: 0, w: 1, h: 1, strokes })} fill="none" stroke={PEN} strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" />
        {!strokes.length && <text x="50%" y="46%" textAnchor="middle">Write here</text>}
      </svg>
      <p>This puts a picture of your signature on the page. It is not a certificate signature, which proves who signed.</p>
      <footer>
        <Button icon="image" onClick={upload}>Use a picture</Button>
        <Button disabled={!strokes.length} onClick={() => setStrokes([])}>Clear</Button>
        <Button kind="primary" disabled={!ready} onClick={() => onDone(ready!)}>Put it on the page</Button>
      </footer>
    </div>
  );
}

const ruler = document.createElement("canvas").getContext("2d")!;
/** A text mark as wide as its letters. The browser and the engine use letters of the same width here. */
const typed = (mark: Mark, text = mark.text!): Mark => {
  ruler.font = "100px Helvetica, Arial, sans-serif";
  return { ...mark, text, w: Math.max(ruler.measureText(text).width / 100, 1.2) * lettersOf(mark) };
};
const nameOf = (mark: Mark) => mark.cover ? "Black box" : mark.text !== undefined ? "Text" : "Signature";

/** Kept until the page closes, and nowhere else. */
let last: Sign | null = null;

export function SignDialog({ sheet, pdf, onDone, onClose }: { sheet: Sheet; pdf: Pdf; onDone: (marks: Mark[]) => void; onClose: () => void }) {
  const page = pdf.pages[sheet.page];
  const first = (sign: Sign): Mark => {
    const w = Math.min(page.w * 0.32, page.h * 0.12 * sign.ratio);
    return { x: page.w * 0.6 - w / 2, y: page.h * 0.8, w, h: w / sign.ratio, strokes: sign.strokes, src: sign.src };
  };
  const [marks, setMarks] = useState<Mark[]>(() => sheet.marks);
  const [writing, setWriting] = useState(false);
  const fresh = useRef(false);
  const paper = useRef<HTMLDivElement>(null);
  // A page is higher than the window, and the line for a signature is mostly near its end.
  useEffect(() => {
    if (writing || !marks.length) return;
    const own = paper.current!.querySelector<HTMLElement>(".tl-mark:last-of-type");
    own?.scrollIntoView({ block: "center" });
    if (fresh.current) (own?.querySelector("input") ?? own)?.focus({ preventScroll: true });
    fresh.current = false;
  }, [writing, marks.length]);
  /** A new mark stands in the part of the page that people look at. */
  const add = (mark: Partial<Mark> & { w: number; h: number }) => {
    const seen = paper.current!.getBoundingClientRect(), room = paper.current!.closest("dialog")!.getBoundingClientRect(), unit = page.w / seen.width;
    const middle = ((Math.max(seen.top, room.top) + Math.min(seen.bottom, room.bottom)) / 2 - seen.top) * unit;
    fresh.current = true;
    const x = (page.w - mark.w) / 2;
    let y = middle - mark.h / 2;
    // It goes under the marks that are there already, not on top of them.
    for (const old of [...marks].sort((a, b) => a.y - b.y)) if (y < old.y + old.h && y + mark.h > old.y && x < old.x + old.w && x + mark.w > old.x) y = old.y + old.h + 8;
    setMarks([...marks, { ...mark, x, y: clamp(y, 0, page.h - mark.h) }]);
  };
  const change = (i: number, next: Partial<Mark>) => setMarks((old) => old.map((mark, k) => {
    if (k !== i) return mark;
    if (next.text !== undefined) return typed(mark, next.text);
    const { w, h } = { ...mark, ...next };
    return { ...mark, w, h, x: clamp(next.x ?? mark.x, 0, page.w - w), y: clamp(next.y ?? mark.y, 0, page.h - h) };
  }));
  const grow = (mark: Mark, w: number, h = mark.h) => { if (mark.cover) return { w: clamp(w, 6, page.w - mark.x), h: clamp(h, 6, page.h - mark.y) }; const to = clamp(w, mark.text !== undefined ? mark.w / mark.h * 7 : 24, Math.min(page.w - mark.x, (page.h - mark.y) * mark.w / mark.h)); return { w: to, h: to * mark.h / mark.w }; };

  const drag = (event: PointerEvent<HTMLElement>, i: number, size: boolean) => {
    if (event.button) return;
    event.preventDefault();
    event.stopPropagation();
    const target = event.currentTarget, unit = page.w / paper.current!.clientWidth, mark = marks[i], from = [event.clientX, event.clientY];
    target.closest<HTMLElement>(".tl-mark")!.focus();
    target.setPointerCapture(event.pointerId);
    target.onpointermove = (now) => {
      const [dx, dy] = [(now.clientX - from[0]) * unit, (now.clientY - from[1]) * unit];
      change(i, size ? grow(mark, mark.w + dx, mark.h + dy) : { x: mark.x + dx, y: mark.y + dy });
    };
    target.onpointerup = target.onpointercancel = (end) => {
      target.onpointermove = null;
      if (!size && Math.hypot(end.clientX - from[0], end.clientY - from[1]) < 4) target.querySelector("input")?.focus();
    };
  };
  const key = (event: KeyboardEvent, i: number) => {
    if (event.target instanceof HTMLInputElement) return;
    const step = event.shiftKey ? 10 : 1, move = { ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, -step], ArrowDown: [0, step] }[event.key], mark = marks[i];
    if (move) change(i, { x: mark.x + move[0], y: mark.y + move[1] });
    else if (event.key === "+" || event.key === "-") change(i, grow(mark, mark.w * (event.key === "+" ? 1.1 : 0.9), mark.h * (event.key === "+" ? 1.1 : 0.9)));
    else if (event.key === "Delete" || event.key === "Backspace") setMarks(marks.filter((_, k) => k !== i));
    else return;
    event.preventDefault();
  };

  return (
    <Dialog open onClose={onClose} title={writing ? "Your signature" : "Write on this page"} width={writing ? 560 : 760}>
      {writing ? <Pad onDone={(sign) => { last = sign; setMarks([...marks, first(sign)]); setWriting(false); }} /> : (
        <div className="bm-dialog-body tl-sign">
          <div ref={paper} className="tl-sign-page">
            <Page picture={pdf.picture} index={sheet.page} w={page.w} h={page.h}>
              {marks.map((mark, i) => (
                <div
                  key={i} className="tl-mark" tabIndex={0} role="group" aria-label={`${nameOf(mark)}. Move it with the arrow keys, and change its size with plus and minus.`}
                  style={{ left: `${mark.x / page.w * 100}%`, top: `${mark.y / page.h * 100}%`, width: `${mark.w / page.w * 100}%`, height: `${mark.h / page.h * 100}%`, zIndex: mark.cover ? 1 : undefined }}
                  onPointerDown={(event) => drag(event, i, false)} onKeyDown={(event) => key(event, i)}
                >
                  {mark.text === undefined ? <Ink mark={mark} /> : <input value={mark.text} placeholder="Type" aria-label="Text" style={{ fontSize: `${lettersOf(mark) / page.w * 100}cqw` }} onChange={(event) => change(i, { text: event.target.value })} onPointerDown={(event) => { if (document.activeElement === event.currentTarget) event.stopPropagation(); }} />}
                  <IconButton label={`Remove this ${nameOf(mark).toLowerCase()}`} icon="close" size="s" kind="secondary" onPointerDown={(event) => event.stopPropagation()} onClick={() => setMarks(marks.filter((_, k) => k !== i))} />
                  <i onPointerDown={(event) => drag(event, i, true)} aria-hidden="true" />
                </div>
              ))}
            </Page>
          </div>
          <footer>
            <Button icon="signature" onClick={() => setWriting(true)}>Signature</Button>
            <Button icon="text" onClick={() => add(typed({ x: 0, y: 0, w: 0, h: 14.4, text: "" }))}>Text</Button>
            <Button icon="eye-off" onClick={() => add({ cover: true, w: page.w * 0.25, h: 16 })}>Black out</Button>
            <span>{marks.some((mark) => mark.cover) ? "This page becomes a picture, so nothing stays under the black." : ""}</span>
            <Button kind="primary" onClick={() => onDone(marks.filter((mark) => mark.text === undefined || mark.text.trim()))}>Done</Button>
          </footer>
        </div>
      )}
    </Dialog>
  );
}

/** A mark as it prints. */
export function Ink({ mark }: { mark: Mark }) {
  if (mark.cover) return <b className="tl-cover" />;
  if (mark.text !== undefined) return <svg viewBox={`0 0 ${mark.w} ${mark.h}`} aria-hidden="true"><text y={lettersOf(mark) * 0.95} fontSize={lettersOf(mark)} fontFamily="Helvetica, Arial, sans-serif">{mark.text}</text></svg>;
  if (mark.src) return <img src={mark.src} alt="" draggable={false} />;
  const own = { ...mark, x: 0, y: 0 };
  return <svg viewBox={`0 0 ${mark.w} ${mark.h}`} aria-hidden="true"><path d={pathOf(own)} fill="none" stroke={PEN} strokeWidth={penOf(mark)} strokeLinecap="round" strokeLinejoin="round" /></svg>;
}
