/** Typing right on the page. The engine prints the words, and a field in front of them takes the keys. It has the same letters in the same places, but nobody sees them there. */

import { useEffect, useId, useLayoutEffect, useRef, useState, type CSSProperties, type KeyboardEvent } from "react";
import { filterMentions, findMentionQuery, mentionsIn, plainText, type Block, type MentionItem, type TextRun } from "@bloodmark/editor";
import type { Drawn, Frame } from "./draw.ts";
import { faceOf, riseOf } from "./faces.ts";
import { boxesOf, drawWords, letterAt, placeOf, placeRows, selectedIn } from "./field.ts";
import { map, number } from "./geometry.ts";
import { Mentions } from "./Mentions";
import { useNow, useSession, useView } from "./session.ts";
import { familyOf, layOut, paragraphsOf, patchOf, sizeOf, widthOf, wordAt, type Row } from "./words.ts";
import { Writer } from "./writer.ts";
import { Format } from "./writing/Format";
import { Print } from "./writing/Print";

export function Typing({ index }: { index: number }) {
  const session = useSession();
  const id = useNow((s) => s.typing);
  useNow((s) => s.doc);
  const [frame] = id === null ? [] : session.framesOn(index, [id]);
  return frame ? <Field key={id} index={index} page={session.page(index)!} frame={frame} /> : null;
}

function Field({ index, page, frame }: { index: number; page: Drawn; frame: Frame }) {
  const session = useSession();
  const { t, editor } = session;
  const scale = useView((v) => v.scale);
  const field = useRef<HTMLDivElement>(null);
  const chosen = useRef<SVGPathElement>(null);
  const lines = useRef<Row[]>([]);
  const [writer, setWriter] = useState<Writer | null>(null);
  const [asks, setAsks] = useState(false);
  const [asked, setAsked] = useState<ReturnType<typeof findMentionQuery>>(null);
  const [found, setFound] = useState<MentionItem[]>([]);
  const [active, setActive] = useState(0);
  const popup = useId();
  const { el, m } = frame;
  const size = sizeOf(el);
  const own = faceOf(familyOf(el.font), false, session.now.doc, session.now.files);

  const settle = () => placeRows(field.current!, lines.current, session.desk.view.now.scale);
  useLayoutEffect(settle, [scale]);

  /** Keeps the words and goes back to the pages. */
  function leave() {
    field.current!.closest<HTMLElement>(".ed-scroll")!.focus({ preventScroll: true });
    session.endTyping();
  }

  useLayoutEffect(() => {
    const face = (font: unknown = familyOf(el.font), bold?: boolean) => faceOf(font, bold, session.now.doc, session.now.files);
    /** A text without a width has no edges to line up with, so it gets the ones that it has now. */
    const patch = (blocks: Block[]) => ({ ...patchOf(el, blocks), ...(!widthOf(el) && blocks.some(({ align }) => align && align !== "left") ? { max_width: Math.max(80, Math.ceil(frame.w)) } : {}) });
    let begun = false;
    let had: TextRun[] = [];
    const next = new Writer(field.current!, paragraphsOf(el), {
      marks: ["bold", "italic", "underline", "strike"],
      draw(blocks) {
        // The engine says where the letters stand, so it gets the words first.
        if (begun) session.typed(patch(blocks));
        begun = true;
        const { el: now = el, printed = [] } = session.frameOf(el.id!) ?? {};
        const laid = layOut(now, blocks, printed);
        drawWords(field.current!, blocks, laid, sizeOf(now), face);
        lines.current = laid.flatMap((rows, i) => {
          const [{ font = familyOf(el.font), bold, size: own = sizeOf(now) }] = blocks[i].runs;
          return rows.map((row) => ({ ...row, low: row.low ?? row.top + riseOf(font, face(font, bold)) * own }));
        });
        settle();
      },
      onCompose: (blocks) => session.typed(patch(blocks)),
      onChange(blocks) {
        const left = mentionsIn(blocks);
        for (const { kind, id, label } of had) if (!left.some((run) => run.id === id)) editor.noteMentionRemove({ kind: kind!, id: id!, label: label!, elementId: el.id! });
        had = left;
        session.store.set({ canUndo: next.canUndo || editor.past.length > 0, canRedo: next.canRedo });
        ask(next);
      },
      onLook: (look) => session.store.set({ look }),
      onSelect(from, to) {
        const boxes = from < to ? boxesOf(field.current!, lines.current, from, to, session.desk.view.now.scale) : [];
        // The letters stand at the top of their line. Around them it looks better.
        const up = (Math.min(...lines.current.map((row) => row.high)) - size) / 2;
        chosen.current!.setAttribute("d", boxes.map(({ x, y, w, h }) => `M${x} ${y - up}h${w}v${h}h${-w}z`).join(""));
      },
      onLink: () => setAsks(true),
      onUndone: () => { leave(); session.undo(); },
    });
    had = mentionsIn(next.blocks);
    session.writer = next;
    setWriter(next);
    const words = plainText(next.blocks);
    const at = session.typingAt && letterAt(field.current!, session.typingAt);
    next.select(...(typeof at === "number" ? wordAt(words, at) : [0, words.length] as [number, number]));
    // The page can go out of view, and the field with it.
    return () => { next.stop(); session.endTyping(); };
  }, []);

  /* Mentions */

  /** Looks for an "@" before the caret. */
  function ask({ blocks }: Writer) {
    const [from, to] = selectedIn(field.current!);
    setAsked(editor.mentionProvider && from === to ? findMentionQuery(plainText(blocks), to, editor.mentionTriggers) : null);
  }
  useEffect(() => {
    let late = false;
    setActive(0);
    if (!asked) setFound([]);
    else void Promise.resolve(editor.mentionProvider!(asked.query, asked.kind)).catch(() => []).then((items) => { if (!late) setFound(filterMentions(items, asked.query).slice(0, 50)); });
    return () => { late = true; };
  }, [asked?.start, asked?.kind, asked?.query]);
  function pick({ kind, id, label, data }: MentionItem) {
    const { start, trigger, query } = asked!;
    setAsked(null);
    if (editor.noteMentionInsert({ kind, id, label, elementId: el.id! }) === false) return;
    const url = (data as { url?: unknown } | null | undefined)?.url;
    writer!.put([{ runs: [{ type: "mention", kind, id, label, ...(typeof url === "string" ? { link: url } : {}) }] }], start, start + trigger.length + query.length);
  }
  const place = asked && found.length ? boxOf(field.current!, asked.start) : null;

  function onKeyDown(event: KeyboardEvent) {
    if (event.nativeEvent.isComposing || event.defaultPrevented) return;
    const key = event.key.toLowerCase();
    const done = (run: () => void) => { event.preventDefault(); run(); };
    if (place) {
      if (key === "arrowdown" || key === "arrowup") return done(() => setActive((active + (key === "arrowdown" ? 1 : found.length - 1)) % found.length));
      if (key === "enter" || key === "tab") return done(() => pick(found[active]));
      if (key === "escape") return done(() => setAsked(null));
    }
    // Escape closes the colours first.
    if (key === "escape" && field.current!.closest(".ed-paper")!.querySelector(".ed-format :popover-open")) return;
    if (key === "escape" || key === "tab" || ((event.metaKey || event.ctrlKey) && key === "enter")) done(leave);
  }

  const at = map(m, frame);
  const upright = Math.abs(m[1]) < 1e-6 && Math.abs(m[0] - 1) < 1e-6;
  const letters = { ...own, "--pt": `${scale}px`, fontSize: `calc(var(--pt) * ${size})` } as CSSProperties;
  return (
    <>
      <Print index={index} page={page} frame={frame} />
      <div
        className="ed-type" data-words="" data-align={widthOf(el) ? String(el.align) : undefined}
        style={{
          ...letters, left: `${(at.x / page.w) * 100}%`, top: `${(at.y / page.h) * 100}%`, width: frame.w * scale,
          transform: upright ? undefined : `matrix(${m.slice(0, 4).join()}, 0, 0)`, "--words": String(el.color ?? "#000000"),
        } as CSSProperties}
      >
        <svg className="ed-chosen" aria-hidden="true"><path ref={chosen} transform={`scale(${scale})`} /></svg>
        <div
          ref={field} className="ed-field" contentEditable suppressContentEditableWarning spellCheck={false}
          role="textbox" aria-multiline="true" aria-label={t("Text on the page")} style={{ "--empty": JSON.stringify(t("Type the text")) } as CSSProperties}
          aria-controls={place ? popup : undefined} aria-activedescendant={place ? `${popup}-${active}` : undefined}
          onKeyDown={onKeyDown} onKeyUp={(e) => { if (/^(Arrow|Home|End)/.test(e.key)) ask(writer!); }} onPointerUp={() => ask(writer!)}
          onFocus={() => setAsks(false)} onBlur={() => { if (document.hasFocus() && session.now.look?.chosen) writer!.mark(true); }}
        />
      </div>
      {writer && <Format writer={writer} frame={frame} asks={asks} onAsk={setAsks} />}
      {place && <Mentions id={popup} items={found} active={active} place={place} onPoint={setActive} onPick={pick} />}
    </>
  );
}

function boxOf(field: HTMLElement, at: number): DOMRect {
  const range = document.createRange();
  range.setStart(...placeOf(field, at));
  range.setEnd(...placeOf(field, at + 1));
  return range.getBoundingClientRect();
}
