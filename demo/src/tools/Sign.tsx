import { useEffect, useRef, useState, type KeyboardEvent, type PointerEvent } from "react";
import { Button, Dialog, IconButton, toast } from "@bloodmark/react/ui";
import { chooseFiles } from "../playground/files";
import { pathOf, PEN, penOf, type Mark, type Pdf, type Sheet } from "./desk";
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

/** Kept until the page closes, and nowhere else. */
let last: Sign | null = null;

export function SignDialog({ sheet, pdf, onDone, onClose }: { sheet: Sheet; pdf: Pdf; onDone: (marks: Mark[]) => void; onClose: () => void }) {
  const page = pdf.pages[sheet.page];
  const first = (sign: Sign): Mark => {
    const w = Math.min(page.w * 0.32, page.h * 0.12 * sign.ratio);
    return { x: page.w * 0.6 - w / 2, y: page.h * 0.8, w, h: w / sign.ratio, strokes: sign.strokes, src: sign.src };
  };
  const [marks, setMarks] = useState<Mark[]>(() => sheet.marks.length ? sheet.marks : last ? [first(last)] : []);
  const [writing, setWriting] = useState(!marks.length);
  const paper = useRef<HTMLDivElement>(null);
  // A page is higher than the window, and the line for a signature is mostly near its end.
  useEffect(() => { if (!writing) paper.current!.querySelector(".tl-mark:last-of-type")?.scrollIntoView({ block: "center" }); }, [writing]);
  const change = (i: number, next: Partial<Mark>) => setMarks((old) => old.map((mark, k) => {
    if (k !== i) return mark;
    const { w, h } = { ...mark, ...next };
    return { ...mark, w, h, x: clamp(next.x ?? mark.x, 0, page.w - w), y: clamp(next.y ?? mark.y, 0, page.h - h) };
  }));
  const grow = (mark: Mark, w: number) => { const to = clamp(w, 24, Math.min(page.w - mark.x, (page.h - mark.y) * mark.w / mark.h)); return { w: to, h: to * mark.h / mark.w }; };

  const drag = (event: PointerEvent<HTMLElement>, i: number, size: boolean) => {
    if (event.button) return;
    event.preventDefault();
    event.stopPropagation();
    const target = event.currentTarget, unit = page.w / paper.current!.clientWidth, mark = marks[i], from = [event.clientX, event.clientY];
    target.closest<HTMLElement>(".tl-mark")!.focus();
    target.setPointerCapture(event.pointerId);
    target.onpointermove = (now) => {
      const [dx, dy] = [(now.clientX - from[0]) * unit, (now.clientY - from[1]) * unit];
      change(i, size ? grow(mark, mark.w + dx) : { x: mark.x + dx, y: mark.y + dy });
    };
    target.onpointerup = target.onpointercancel = () => { target.onpointermove = null; };
  };
  const key = (event: KeyboardEvent, i: number) => {
    const step = event.shiftKey ? 10 : 1, move = { ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, -step], ArrowDown: [0, step] }[event.key], mark = marks[i];
    if (move) change(i, { x: mark.x + move[0], y: mark.y + move[1] });
    else if (event.key === "+" || event.key === "-") change(i, grow(mark, mark.w * (event.key === "+" ? 1.1 : 0.9)));
    else if (event.key === "Delete" || event.key === "Backspace") setMarks(marks.filter((_, k) => k !== i));
    else return;
    event.preventDefault();
  };

  return (
    <Dialog open onClose={onClose} title={writing ? "Your signature" : `Sign page ${sheet.page + 1}`} width={writing ? 560 : 760}>
      {writing ? <Pad onDone={(sign) => { last = sign; setMarks([...marks, first(sign)]); setWriting(false); }} /> : (
        <div className="bm-dialog-body tl-sign">
          <div ref={paper} className="tl-sign-page">
            <Page picture={pdf.picture} index={sheet.page} w={page.w} h={page.h}>
              {marks.map((mark, i) => (
                <div
                  key={i} className="tl-mark" tabIndex={0} role="group" aria-label="Signature. Move it with the arrow keys, and change its size with plus and minus."
                  style={{ left: `${mark.x / page.w * 100}%`, top: `${mark.y / page.h * 100}%`, width: `${mark.w / page.w * 100}%`, height: `${mark.h / page.h * 100}%` }}
                  onPointerDown={(event) => drag(event, i, false)} onKeyDown={(event) => key(event, i)}
                >
                  <Ink mark={mark} />
                  <IconButton label="Remove this signature" icon="close" size="s" kind="secondary" onPointerDown={(event) => event.stopPropagation()} onClick={() => setMarks(marks.filter((_, k) => k !== i))} />
                  <i onPointerDown={(event) => drag(event, i, true)} aria-hidden="true" />
                </div>
              ))}
            </Page>
          </div>
          <footer>
            <Button icon="plus" onClick={() => setWriting(true)}>New signature</Button>
            <span>Drag it to its line.</span>
            <Button kind="primary" onClick={() => onDone(marks)}>Done</Button>
          </footer>
        </div>
      )}
    </Dialog>
  );
}

/** A mark as it prints. */
export function Ink({ mark }: { mark: Mark }) {
  if (mark.src) return <img src={mark.src} alt="" draggable={false} />;
  const own = { ...mark, x: 0, y: 0 };
  return <svg viewBox={`0 0 ${mark.w} ${mark.h}`} aria-hidden="true"><path d={pathOf(own)} fill="none" stroke={PEN} strokeWidth={penOf(mark)} strokeLinecap="round" strokeLinejoin="round" /></svg>;
}
