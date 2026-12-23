import { useEffect, useRef, useState, type CSSProperties } from "react";
import {
  Editor,
  findElement,
  newId,
  snapMove,
  unionBounds,
  type Bounds,
  type Command,
  type ConstraintPolicy,
  type Doc,
  type Element,
  type MentionHooks,
  type SelectionPolicy,
} from "../editor/index";
import { t } from "../editor/i18n";
import { themeVars, type EditorTheme } from "./theme";
import {
  MENTION_CLIPBOARD,
  applyStyle,
  clipboardPayload,
  elementParagraphs,
  filterMentions,
  findMentionQuery,
  insertMention,
  mentionAt,
  mentionsIn,
  parseMentionClipboard,
  plainText,
  reconcileMentions,
  type MentionItem,
  type MentionProvider,
  type MentionTrigger,
  type Paragraph,
} from "../editor/richtext";
import { allocCache, expandTemplate, hitTest, loadEngine, readBounds, readCaret, renderPacked, renderPdf, type Engine, type ImageCacheSlot } from "../../demo/src/engine";
import { paintPacked } from "../../demo/src/preview.js";

const PAGE_W = 595.28;
const PAGE_H = 841.89;

type Sample = { name: string; template: string; data: string; resolved?: boolean };

function download(name: string, bytes: BlobPart, type: string) {
  const url = URL.createObjectURL(new Blob([bytes], { type }));
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  a.click();
  URL.revokeObjectURL(url);
}

function blankDoc(): Doc {
  return {
    version: 1,
    pages: [{
      size: "A4",
      elements: [
        { type: "rect", id: newId("rect"), x: 0, y: 0, w: PAGE_W, h: PAGE_H, fill: "#f7f4ee" },
        { type: "text", id: newId("text"), x: 48, y: 64, text: "Untitled page", font: "Helvetica-Bold", font_size: 22, color: "#1c1917", wrap: false },
      ],
    }],
  };
}

const DEFAULT_MENTIONS: MentionItem[] = [
  { id: "u1", label: "Ada Lovelace", kind: "person", meta: "Editor" },
  { id: "u2", label: "Alan Turing", kind: "person", meta: "Reviewer" },
  { id: "t1", label: "invoice", kind: "tag" },
  { id: "t2", label: "proposal", kind: "tag" },
  { id: "customer.name", label: "customer.name", kind: "field", meta: "Data field" },
  { id: "customer.total", label: "customer.total", kind: "field", meta: "Data field" },
];

export type EditorAppProps = {
  document?: Doc;
  defaultDocument?: Doc;
  onChange?: (doc: Doc) => void;
  mentionProvider?: MentionProvider;
  mentionTriggers?: MentionTrigger[];
  mentionHooks?: MentionHooks;
  selectionPolicy?: SelectionPolicy;
  constraints?: ConstraintPolicy;
  theme?: EditorTheme;
  locale?: string;
  wasmUrl?: string;
};

export function EditorApp(props: EditorAppProps = {}) {
  const locale = props.locale || "en";
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const textRef = useRef<HTMLTextAreaElement>(null);
  const cacheRef = useRef<HTMLCanvasElement | null>(null);
  const engineRef = useRef<Engine | null>(null);
  const imageCacheRef = useRef<ImageCacheSlot | null>(null);
  const editorRef = useRef<Editor>(new Editor(props.document || props.defaultDocument || blankDoc()));
  const dragRef = useRef<null | {
    mode: "move" | "resize" | "rotate" | "marquee" | "pan";
    x: number;
    y: number;
    handle?: string;
    start?: Bounds;
    ids: string[];
  }>(null);
  const pinchRef = useRef<null | { dist: number; zoom: number }>(null);

  const [ready, setReady] = useState(false);
  const [sheet, setSheet] = useState<"tools" | "inspect" | null>(null);
  const tooltipWarm = useRef(false);
  const [tip, setTip] = useState<{ text: string; x: number; y: number; instant: boolean } | null>(null);
  const [tick, setTick] = useState(0);
  const [status, setStatus] = useState("Loading engine…");
  const [frameMs, setFrameMs] = useState(0);
  const [template, setTemplate] = useState<string | null>(null);
  const [dataText, setDataText] = useState("{\n  \n}");
  const [guides, setGuides] = useState<{ x?: number; y?: number }[]>([]);
  const [marquee, setMarquee] = useState<Bounds | null>(null);
  const [editing, setEditing] = useState<string | null>(null);
  const [caret, setCaret] = useState(0);
  const [anchor, setAnchor] = useState(0);
  const [mentionItems, setMentionItems] = useState<MentionItem[]>([]);
  const [mentionIndex, setMentionIndex] = useState(0);
  const [mentionOpen, setMentionOpen] = useState(false);
  const [mentionFrom, setMentionFrom] = useState(0);
  const [mentionPos, setMentionPos] = useState({ left: 24, top: 48 });
  const lastClick = useRef<{ id: string; at: number } | null>(null);

  const editor = editorRef.current;
  const refresh = () => setTick((n) => n + 1);

  const resolvedJson = JSON.stringify(editor.doc);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      const engine = await loadEngine(props.wasmUrl || "./engine.wasm");
      if (cancelled) return;
      engineRef.current = engine;
      imageCacheRef.current = allocCache(engine);
      setReady(true);
      setStatus("Ready");
    })().catch((err) => setStatus(String(err)));
    return () => { cancelled = true; };
  }, [props.wasmUrl]);

  useEffect(() => {
    const ed = editorRef.current;
    if (props.mentionProvider) ed.mentionProvider = props.mentionProvider;
    if (props.mentionTriggers) ed.mentionTriggers = props.mentionTriggers;
    if (props.mentionHooks) ed.mentionHooks = props.mentionHooks;
    if (props.selectionPolicy) ed.selectionPolicy = props.selectionPolicy;
    if (props.constraints) ed.constraints = props.constraints;
  }, [props.mentionProvider, props.mentionTriggers, props.mentionHooks, props.selectionPolicy, props.constraints, tick]);

  useEffect(() => {
    if (!props.document) return;
    const incoming = JSON.stringify(props.document);
    if (incoming === JSON.stringify(editorRef.current.doc)) return;
    const next = new Editor(props.document);
    next.zoom = editorRef.current.zoom;
    next.page = Math.min(editorRef.current.page, next.doc.pages.length - 1);
    editorRef.current = next;
    setTick((n) => n + 1);
  }, [props.document]);

  useEffect(() => {
    const engine = engineRef.current;
    if (!engine || !ready || !template) return;
    try {
      const resolved = expandTemplate(engine, template, dataText);
      const next = new Editor(JSON.parse(resolved) as Doc);
      next.zoom = editorRef.current.zoom;
      next.page = Math.min(editorRef.current.page, next.doc.pages.length - 1);
      editorRef.current = next;
      setTick((n) => n + 1);
    } catch (err) {
      setStatus(String(err));
    }
  }, [dataText, template, ready]);

  useEffect(() => {
    const fit = () => {
      const stage = document.querySelector(".stage");
      if (!stage) return;
      const avail = Math.max(240, stage.clientWidth - 24);
      const base = PAGE_W * (96 / 72);
      editorRef.current.zoom = base > avail ? avail / base : 1;
      setTick((n) => n + 1);
    };
    fit();
    window.addEventListener("resize", fit);
    return () => window.removeEventListener("resize", fit);
  }, [ready]);

  useEffect(() => {
    const engine = engineRef.current;
    const canvas = canvasRef.current;
    if (!engine || !canvas || !ready) return;
    const stage = canvas.parentElement;
    if (stage) {
      const avail = Math.max(240, stage.clientWidth - 24);
      const base = PAGE_W * (96 / 72);
      if (editor.zoom === 1 && base > avail) {
        editor.zoom = avail / base;
      }
    }
    const t0 = performance.now();
    try {
      const packed = renderPacked(engine, resolvedJson, imageCacheRef.current ?? undefined);
      const scale = (96 / 72) * editor.zoom;
      paintPacked(canvas, packed, editor.page, scale);
      const cache = document.createElement("canvas");
      cache.width = canvas.width;
      cache.height = canvas.height;
      cache.getContext("2d")!.drawImage(canvas, 0, 0);
      cacheRef.current = cache;
      drawOverlay(canvas, scale);
      const ms = performance.now() - t0;
      setFrameMs(ms);
      setStatus(`Page ${editor.page + 1}/${editor.doc.pages.length} · ${ms.toFixed(1)} ms`);
    } catch (err) {
      setStatus(String(err));
    }
  }, [resolvedJson, ready, tick]);

  function pagePoint(ev: { clientX: number; clientY: number }) {
    const canvas = canvasRef.current!;
    const rect = canvas.getBoundingClientRect();
    const scale = (96 / 72) * editor.zoom;
    return {
      x: (ev.clientX - rect.left) / scale,
      y: (ev.clientY - rect.top) / scale,
    };
  }

  function boundsNow(): Bounds[] {
    const engine = engineRef.current;
    if (!engine) return [];
    return readBounds(engine, resolvedJson, editor.page);
  }

  function drawOverlay(canvas: HTMLCanvasElement, scale: number) {
    const ctx = canvas.getContext("2d")!;
    const boxes = boundsNow().filter((b) => editor.selection.includes(b.id));
    const sel = unionBounds(boxes);
    ctx.save();
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.strokeStyle = "#0f6e56";
    ctx.lineWidth = 1.5;
    if (sel) {
      ctx.strokeRect(sel.x * scale, sel.y * scale, sel.w * scale, sel.h * scale);
      const handles = editor.handles(sel);
      ctx.fillStyle = "#fff";
      for (const h of handles) {
        if (h.name === "rotate") {
          ctx.beginPath();
          ctx.arc(h.x * scale, (sel.y * scale) - 18, 5, 0, Math.PI * 2);
          ctx.fill();
          ctx.stroke();
          continue;
        }
        ctx.fillRect(h.x * scale - 4, h.y * scale - 4, 8, 8);
        ctx.strokeRect(h.x * scale - 4, h.y * scale - 4, 8, 8);
      }
    }
    ctx.strokeStyle = "#db2777";
    for (const g of guides) {
      ctx.beginPath();
      if (g.x !== undefined) {
        ctx.moveTo(g.x * scale, 0);
        ctx.lineTo(g.x * scale, canvas.height);
      }
      if (g.y !== undefined) {
        ctx.moveTo(0, g.y * scale);
        ctx.lineTo(canvas.width, g.y * scale);
      }
      ctx.stroke();
    }
    if (marquee) {
      ctx.strokeStyle = "#2563eb";
      ctx.setLineDash([4, 3]);
      ctx.strokeRect(marquee.x * scale, marquee.y * scale, marquee.w * scale, marquee.h * scale);
    }
    if (editing && engineRef.current) {
      const box = readCaret(engineRef.current, resolvedJson, editing, caret);
      if (box) {
        ctx.strokeStyle = "#1d4ed8";
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.moveTo(box.x * scale, box.y * scale);
        ctx.lineTo(box.x * scale, (box.y + box.h) * scale);
        ctx.stroke();
      }
    }
    ctx.restore();
  }

  function redrawCached() {
    const canvas = canvasRef.current;
    const cache = cacheRef.current;
    if (!canvas || !cache) return;
    const ctx = canvas.getContext("2d")!;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.drawImage(cache, 0, 0);
    drawOverlay(canvas, (96 / 72) * editor.zoom);
  }

  function dispatch(cmd: Command) {
    editor.bounds = boundsNow();
    const ok = editor.dispatch(cmd);
    if (!ok) {
      setStatus("That change is locked");
      return;
    }
    setTemplate(null);
    props.onChange?.(editor.doc);
    refresh();
  }

  function onPointerDown(ev: React.PointerEvent) {
    (ev.target as HTMLElement).setPointerCapture?.(ev.pointerId);
    if (ev.pointerType === "touch" && pinchRef.current) return;
    const p = pagePoint(ev);
    const scale = (96 / 72) * editor.zoom;
    const boxes = boundsNow();
    const sel = unionBounds(boxes.filter((b) => editor.selection.includes(b.id)));
    if (sel) {
      const rotate = editor.handles(sel).find((h) => h.name === "rotate");
      if (rotate && Math.hypot(p.x - rotate.x, p.y - (sel.y - 18 / scale)) < 10 / scale) {
        dragRef.current = { mode: "rotate", x: p.x, y: p.y, start: sel, ids: [...editor.selection] };
        return;
      }
      for (const h of editor.handles(sel)) {
        if (h.name === "rotate") continue;
        if (Math.abs(p.x - h.x) < 8 / scale && Math.abs(p.y - h.y) < 8 / scale) {
          dragRef.current = { mode: "resize", x: p.x, y: p.y, handle: h.name, start: sel, ids: [...editor.selection] };
          return;
        }
      }
    }
    const engine = engineRef.current;
    const id = engine ? hitTest(engine, resolvedJson, editor.page, p.x, p.y) : "";
    const now = Date.now();
    const found = id ? findElement(editor.doc, id)?.el : null;
    if (id && found?.type === "text") {
      const engineCaret = engineRef.current;
      if (engineCaret) {
        const box = readCaret(engineCaret, resolvedJson, id, 0);
        if (box) {
          const hit = mentionAt(elementParagraphs(found), Math.max(0, Math.round(((p.x - box.x) / Math.max(box.h, 1)) * 2)));
          if (hit?.id) editor.mentionHooks.onMentionClick?.({ kind: String(hit.kind || ""), id: String(hit.id), label: String(hit.label || ""), elementId: id });
        }
      }
    }
    if (id && found?.type === "text" && lastClick.current && lastClick.current.id === id && now - lastClick.current.at < 400) {
      editor.select([id]);
      setEditing(id);
      const paras = elementParagraphs(found);
      const end = plainText(paras).length;
      setCaret(end);
      setAnchor(end);
      lastClick.current = null;
      requestAnimationFrame(() => textRef.current?.focus({ preventScroll: true }));
      refresh();
      return;
    }
    lastClick.current = id ? { id, at: now } : null;
    if (editing && id !== editing) setEditing(null);
    if (id) {
      editor.select([id], ev.shiftKey);
      dragRef.current = { mode: "move", x: p.x, y: p.y, ids: [...editor.selection] };
      refresh();
      return;
    }
    if (!ev.shiftKey) editor.clearSelection();
    dragRef.current = { mode: "marquee", x: p.x, y: p.y, ids: [] };
    refresh();
  }

  function onPointerMove(ev: React.PointerEvent) {
    const drag = dragRef.current;
    if (!drag) {
      const p = pagePoint(ev);
      const engine = engineRef.current;
      const id = engine ? hitTest(engine, resolvedJson, editor.page, p.x, p.y) : "";
      const found = id ? findElement(editor.doc, id)?.el : null;
      if (found?.type === "text") {
        const mentions = mentionsIn(elementParagraphs(found));
        const first = mentions[0];
        editor.mentionHooks.onMentionHover?.(first?.id ? { kind: String(first.kind || ""), id: String(first.id), label: String(first.label || ""), elementId: id } : null);
      } else {
        editor.mentionHooks.onMentionHover?.(null);
      }
      return;
    }
    const p = pagePoint(ev);
    if (drag.mode === "marquee") {
      setMarquee({
        id: "m",
        x: Math.min(drag.x, p.x),
        y: Math.min(drag.y, p.y),
        w: Math.abs(p.x - drag.x),
        h: Math.abs(p.y - drag.y),
      });
      redrawCached();
      return;
    }
    if (drag.mode === "move" && drag.start !== null) {
      let dx = p.x - drag.x;
      let dy = p.y - drag.y;
      const boxes = boundsNow();
      const moving = unionBounds(boxes.filter((b) => drag.ids.includes(b.id)));
      if (moving) {
        const others = boxes.filter((b) => !drag.ids.includes(b.id));
        const snapped = snapMove({ ...moving, x: moving.x + dx, y: moving.y + dy }, others, PAGE_W, PAGE_H, 4);
        dx += snapped.dx;
        dy += snapped.dy;
        setGuides(snapped.guides);
      }
      dragRef.current = { ...drag, handle: `${dx},${dy}` };
      const canvas = canvasRef.current;
      const cache = cacheRef.current;
      if (canvas && cache) {
        const ctx = canvas.getContext("2d")!;
        const scale = (96 / 72) * editor.zoom;
        ctx.setTransform(1, 0, 0, 1, 0, 0);
        ctx.drawImage(cache, 0, 0);
        // Live preview: shift the cached page is wrong for partial moves, so
        // redraw the overlay at the pending offset. The document commits on release.
        drawOverlay(canvas, scale);
        if (moving) {
          ctx.strokeStyle = "#2563eb";
          ctx.strokeRect((moving.x + dx) * scale, (moving.y + dy) * scale, moving.w * scale, moving.h * scale);
        }
      }
    }
  }

  function onPointerUp(ev: React.PointerEvent) {
    const drag = dragRef.current;
    dragRef.current = null;
    setGuides([]);
    if (!drag) return;
    const p = pagePoint(ev);
    if (drag.mode === "marquee") {
      const box = {
        x: Math.min(drag.x, p.x),
        y: Math.min(drag.y, p.y),
        w: Math.abs(p.x - drag.x),
        h: Math.abs(p.y - drag.y),
      };
      const hits = boundsNow().filter((b) => b.x < box.x + box.w && b.x + b.w > box.x && b.y < box.y + box.h && b.y + b.h > box.y);
      editor.select(hits.map((h) => h.id), ev.shiftKey);
      setMarquee(null);
      refresh();
      return;
    }
    if (drag.mode === "move") {
      const parts = (drag.handle || "0,0").split(",").map(Number);
      if (parts[0] || parts[1]) dispatch({ op: "move", ids: drag.ids, dx: parts[0], dy: parts[1] });
      else refresh();
      return;
    }
    if (drag.mode === "resize" && drag.start && drag.ids[0]) {
      const next = resizeBox(drag.start, drag.handle || "se", p.x, p.y, ev.shiftKey);
      dispatch({ op: "resize", id: drag.ids[0], ...next });
      return;
    }
    if (drag.mode === "rotate" && drag.start && drag.ids[0]) {
      const cx = drag.start.x + drag.start.w / 2;
      const cy = drag.start.y + drag.start.h / 2;
      const deg = (Math.atan2(p.y - cy, p.x - cx) * 180) / Math.PI + 90;
      dispatch({ op: "rotate", id: drag.ids[0], rotate: deg, origin_x: cx, origin_y: cy });
    }
  }

  function onWheel(ev: React.WheelEvent) {
    if (!ev.ctrlKey && !ev.metaKey) return;
    ev.preventDefault();
    editor.zoom = Math.min(3, Math.max(0.25, editor.zoom * (ev.deltaY > 0 ? 0.92 : 1.08)));
    refresh();
  }

  function onTouchStart(ev: React.TouchEvent) {
    if (ev.touches.length === 2) {
      const dx = ev.touches[0].clientX - ev.touches[1].clientX;
      const dy = ev.touches[0].clientY - ev.touches[1].clientY;
      pinchRef.current = { dist: Math.hypot(dx, dy), zoom: editor.zoom };
    }
  }
  function onTouchMove(ev: React.TouchEvent) {
    if (ev.touches.length === 2 && pinchRef.current) {
      ev.preventDefault();
      const dx = ev.touches[0].clientX - ev.touches[1].clientX;
      const dy = ev.touches[0].clientY - ev.touches[1].clientY;
      const dist = Math.hypot(dx, dy);
      editor.zoom = Math.min(3, Math.max(0.25, pinchRef.current.zoom * (dist / pinchRef.current.dist)));
      refresh();
    }
  }
  function onTouchEnd() {
    pinchRef.current = null;
  }

  async function loadSample(kind: "invoice" | "proposal" | "blank" | "stress") {
    if (kind === "blank") {
      editorRef.current = new Editor(blankDoc());
      setTemplate(null);
      setDataText("{\n}");
      requestAnimationFrame(() => refresh());
      return;
    }
    if (kind === "stress") {
      editorRef.current = new Editor(stressDoc());
      setTemplate(null);
      setDataText("{\n}");
      requestAnimationFrame(() => refresh());
      return;
    }
    const templateText = await (await fetch(`./${kind}.template.json`)).text();
    const data = await (await fetch(`./${kind}.data.json`)).text();
    const engine = engineRef.current!;
    const resolved = expandTemplate(engine, templateText, data);
    editorRef.current = new Editor(JSON.parse(resolved) as Doc);
    setTemplate(templateText);
    setDataText(data);
    requestAnimationFrame(() => {
      const stage = document.querySelector(".stage");
      if (stage) {
        const avail = Math.max(240, stage.clientWidth - 24);
        const base = PAGE_W * (96 / 72);
        editorRef.current.zoom = base > avail ? avail / base : 1;
      }
      refresh();
    });
  }

  function addShape(type: string) {
    const page = editor.page;
    const id = newId(type);
    let element: Element = { type, id, x: 72, y: 72, w: 120, h: 80, fill: "#0f766e" };
    if (type === "ellipse") element = { type, id, x: 80, y: 80, w: 90, h: 90, fill: "#d97706" };
    if (type === "line") element = { type, id, x1: 72, y1: 120, x2: 220, y2: 160, stroke: "#1c1917", stroke_width: 2 };
    if (type === "star") element = { type, id, cx: 140, cy: 140, r: 28, r2: 12, points: 5, fill: "#d97706" };
    if (type === "path") element = { type, id, d: "M 72 160 C 120 100, 180 200, 240 140", fill: "none", stroke: "#0f766e", stroke_width: 2 };
    if (type === "text") element = { type, id, x: 72, y: 96, text: "New text", font: "Helvetica", font_size: 16, color: "#1c1917", max_width: 240, wrap: true };
    dispatch({ op: "add", page, element });
    editor.select([id]);
  }

  async function addImage(file: File) {
    const data = await fileToDataUrl(file);
    const id = newId("image");
    dispatch({ op: "add", page: editor.page, element: { type: "image", id, x: 72, y: 72, w: 180, h: 120, data, fit: "cover" } });
    editor.select([id]);
  }

  const selected = editor.selection[0] ? findElement(editor.doc, editor.selection[0])?.el : null;
  const editingEl = editing ? findElement(editor.doc, editing)?.el ?? null : null;
  const editingParas = editingEl ? elementParagraphs(editingEl) : [];
  const editingText = plainText(editingParas);

  function commitParagraphs(id: string, paragraphs: Paragraph[]) {
    dispatch({ op: "patch", id, patch: { paragraphs: paragraphs as unknown as Element["paragraphs"] as never, text: plainText(paragraphs) } });
  }

  async function syncMentions(text: string, at: number) {
    const query = findMentionQuery(text, at, props.mentionTriggers || editor.mentionTriggers);
    if (!query) {
      setMentionOpen(false);
      return;
    }
    const provider = props.mentionProvider || editor.mentionProvider;
    const items = provider
      ? await provider(query.query, query.kind)
      : filterMentions(DEFAULT_MENTIONS.filter((item) => item.kind === query.kind), query.query);
    setMentionFrom(query.start);
    setMentionItems(items);
    setMentionIndex(0);
    setMentionOpen(items.length > 0);
    const engine = engineRef.current;
    const canvas = canvasRef.current;
    const stage = canvas?.parentElement;
    if (engine && canvas && stage && editing) {
      const box = readCaret(engine, JSON.stringify(editor.doc), editing, at);
      if (box) {
        const scale = (96 / 72) * editor.zoom;
        const canvasBox = canvas.getBoundingClientRect();
        const stageBox = stage.getBoundingClientRect();
        setMentionPos({
          left: canvasBox.left - stageBox.left + box.x * scale,
          top: canvasBox.top - stageBox.top + (box.y + box.h) * scale + 4,
        });
      }
    }
  }

  function chooseMention(item: MentionItem) {
    if (!editing) return;
    const next = insertMention(editingParas, caret, mentionFrom, item);
    const allowed = editor.noteMentionInsert({ kind: item.kind, id: item.id, label: item.label, elementId: editing });
    if (allowed === false) return;
    commitParagraphs(editing, next.paragraphs);
    setCaret(next.caret);
    setAnchor(next.caret);
    setMentionOpen(false);
    requestAnimationFrame(() => textRef.current?.focus({ preventScroll: true }));
  }

  function styleSelection(patch: { bold?: boolean; italic?: boolean; underline?: boolean; color?: string; size?: number }) {
    if (!editing) return;
    commitParagraphs(editing, applyStyle(editingParas, anchor, caret, patch));
  }

  function patchSelected(patch: Record<string, string | number>) {
    if (!selected?.id) return;
    dispatch({ op: "patch", id: selected.id, patch });
  }

  useEffect(() => {
    const onKey = (ev: KeyboardEvent) => {
      const meta = ev.metaKey || ev.ctrlKey;
      if (meta && ev.key.toLowerCase() === "z") {
        ev.preventDefault();
        if (ev.shiftKey) editor.redo();
        else editor.undo();
        refresh();
        return;
      }
      if (meta && ev.key.toLowerCase() === "a" && !editing) {
        ev.preventDefault();
        editor.selectAll();
        refresh();
        return;
      }
      if (ev.key === "Escape") {
        setSheet(null);
        if (editing) {
          setEditing(null);
          refresh();
        }
        return;
      }
      if ((ev.key === "Delete" || ev.key === "Backspace") && !editing && editor.selection.length) {
        ev.preventDefault();
        dispatch({ op: "delete", ids: editor.selection });
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  function showTip(text: string, ev: React.PointerEvent) {
    const instant = tooltipWarm.current;
    tooltipWarm.current = true;
    setTip({ text, x: ev.clientX, y: ev.clientY, instant });
  }

  const themeStyle = themeVars(props.theme) as CSSProperties;

  return (
    <div className="app" style={themeStyle} lang={locale}>
      <a className="skip" href="#stage">{t("editor", locale)}</a>
      <header>
        <strong>{t("editor", locale)}</strong>
        <nav className="site-nav" aria-label="Site">
          <a href="./playground.html">{t("playground", locale)}</a>
          <a href="./docs.html">{t("docs", locale)}</a>
        </nav>
        <div className="cluster" role="toolbar" aria-label="Document">
          <button data-tip={t("invoice", locale)} onPointerEnter={(e) => showTip(t("invoice", locale), e)} onPointerLeave={() => setTip(null)} onClick={() => loadSample("invoice")}>{t("invoice", locale)}</button>
          <button onClick={() => loadSample("proposal")}>{t("proposal", locale)}</button>
          <button onClick={() => loadSample("blank")}>{t("blank", locale)}</button>
          <button onClick={() => loadSample("stress")}>{t("stress", locale)}</button>
        </div>
        <div className="cluster" role="toolbar" aria-label="History">
          <button onClick={() => { editor.undo(); refresh(); }}>{t("undo", locale)}</button>
          <button onClick={() => { editor.redo(); refresh(); }}>{t("redo", locale)}</button>
          <button onClick={() => dispatch({ op: "duplicate", ids: editor.selection })}>{t("duplicate", locale)}</button>
          <button onClick={() => dispatch({ op: "delete", ids: editor.selection })}>{t("delete", locale)}</button>
        </div>
        <div className="cluster hide-narrow" role="toolbar" aria-label="Arrange">
          <button onClick={() => dispatch({ op: "group", ids: editor.selection })}>{t("group", locale)}</button>
          <button onClick={() => editor.selection[0] && dispatch({ op: "ungroup", id: editor.selection[0] })}>{t("ungroup", locale)}</button>
          <button onClick={() => editor.selection[0] && dispatch({ op: "reorder", id: editor.selection[0], dir: "front" })}>{t("front", locale)}</button>
          <button onClick={() => editor.selection[0] && dispatch({ op: "reorder", id: editor.selection[0], dir: "back" })}>{t("back", locale)}</button>
          <button onClick={() => dispatch({ op: "addPage" })}>{t("addPage", locale)}</button>
          <button onClick={() => dispatch({ op: "removePage", index: editor.page })}>{t("removePage", locale)}</button>
          <button onClick={() => { editor.page = Math.max(0, editor.page - 1); refresh(); }}>{t("prev", locale)}</button>
          <button onClick={() => { editor.page = Math.min(editor.doc.pages.length - 1, editor.page + 1); refresh(); }}>{t("next", locale)}</button>
        </div>
        <div className="cluster">
          <button className="primary" onClick={() => {
            const engine = engineRef.current;
            if (!engine) return;
            const pdf = renderPdf(engine, resolvedJson);
            download("page.pdf", pdf, "application/pdf");
          }}>{t("exportPdf", locale)}</button>
          <button onClick={() => download("document.json", JSON.stringify(template ? JSON.parse(template) : editor.doc, null, 2), "application/json")}>{t("exportJson", locale)}</button>
          <label className="file">{t("importJson", locale)}
            <input type="file" accept="application/json" onChange={async (e) => {
              const file = e.target.files?.[0];
              if (!file) return;
              const text = await file.text();
              editorRef.current = new Editor(JSON.parse(text) as Doc);
              setTemplate(null);
              refresh();
            }} />
          </label>
        </div>
        <span className="status" role="status" aria-live="polite">{ready ? status : t("loading", locale)}</span>
      </header>
      <div className="body">
        <aside className={`tools ${sheet === "tools" ? "open" : ""}`} aria-label={t("tools", locale)}>
          <button className="sheet-close" onClick={() => setSheet(null)}>Close tools</button>
          <button onClick={() => addShape("rect")}>{t("rect", locale)}</button>
          <button onClick={() => addShape("ellipse")}>{t("ellipse", locale)}</button>
          <button onClick={() => addShape("line")}>{t("line", locale)}</button>
          <button onClick={() => addShape("star")}>{t("star", locale)}</button>
          <button onClick={() => addShape("path")}>{t("path", locale)}</button>
          <button onClick={() => addShape("text")}>{t("text", locale)}</button>
          <button onMouseDown={(e) => e.preventDefault()} onClick={() => styleSelection({ bold: true })}>{t("bold", locale)}</button>
          <button onMouseDown={(e) => e.preventDefault()} onClick={() => styleSelection({ italic: true })}>{t("italic", locale)}</button>
          <button onMouseDown={(e) => e.preventDefault()} onClick={() => styleSelection({ underline: true })}>{t("underline", locale)}</button>
          <label className="file">{t("image", locale)}
            <input type="file" accept="image/*" onChange={(e) => { const f = e.target.files?.[0]; if (f) addImage(f); }} />
          </label>
          <button onClick={() => { editor.zoom = Math.min(3, editor.zoom * 1.1); refresh(); }}>{t("zoomIn", locale)}</button>
          <button onClick={() => { editor.zoom = Math.max(0.25, editor.zoom / 1.1); refresh(); }}>{t("zoomOut", locale)}</button>
        </aside>
        <main
          id="stage"
          className="stage"
          onWheel={onWheel}
          onTouchStart={onTouchStart}
          onTouchMove={onTouchMove}
          onTouchEnd={onTouchEnd}
        >
          {!ready && <div className="skeleton" aria-hidden="true" />}
          <canvas
            ref={canvasRef}
            tabIndex={0}
            aria-label="Page canvas"
            onPointerDown={onPointerDown}
            onPointerMove={onPointerMove}
            onPointerUp={onPointerUp}
          />
          {editing && (
            <textarea
              ref={textRef}
              className="text-input"
              value={editingText}
              wrap="off"
              aria-label="Edit text"
              onChange={(e) => {
                if (!editing) return;
                const next = reconcileMentions(editingParas, e.target.value);
                const before = mentionsIn(editingParas);
                const after = mentionsIn(next);
                for (const gone of before) {
                  if (!after.some((m) => m.id === gone.id && m.kind === gone.kind)) {
                    editor.noteMentionRemove({ kind: String(gone.kind || ""), id: String(gone.id || ""), label: String(gone.label || ""), elementId: editing });
                  }
                }
                const at = e.target.selectionStart ?? e.target.value.length;
                commitParagraphs(editing, next);
                setCaret(at);
                setAnchor(e.target.selectionEnd ?? at);
                void syncMentions(e.target.value, at);
              }}
              onSelect={(e) => {
                const area = e.currentTarget;
                setCaret(area.selectionStart ?? 0);
                setAnchor(area.selectionEnd ?? 0);
                refresh();
              }}
              onKeyDown={(e) => {
                if (!mentionOpen) {
                  if (e.key === "Escape") {
                    setEditing(null);
                    refresh();
                  }
                  return;
                }
                if (e.key === "ArrowDown") {
                  e.preventDefault();
                  setMentionIndex((n) => Math.min(mentionItems.length - 1, n + 1));
                } else if (e.key === "ArrowUp") {
                  e.preventDefault();
                  setMentionIndex((n) => Math.max(0, n - 1));
                } else if (e.key === "Enter") {
                  e.preventDefault();
                  const item = mentionItems[mentionIndex];
                  if (item) chooseMention(item);
                } else if (e.key === "Escape") {
                  e.preventDefault();
                  setMentionOpen(false);
                }
              }}
              onCopy={(e) => {
                const payload = clipboardPayload(editingParas);
                e.clipboardData.setData("text/plain", payload.text);
                e.clipboardData.setData(MENTION_CLIPBOARD, payload.mentions);
                e.preventDefault();
              }}
              onPaste={(e) => {
                const raw = e.clipboardData.getData(MENTION_CLIPBOARD);
                const pasted = raw ? parseMentionClipboard(raw) : null;
                if (!pasted || !editing) return;
                e.preventDefault();
                const before = editingText.slice(0, Math.min(anchor, caret));
                const after = editingText.slice(Math.max(anchor, caret));
                const merged = reconcileMentions([...editingParas, ...pasted], before + plainText(pasted) + after);
                commitParagraphs(editing, merged);
                const at = before.length + plainText(pasted).length;
                setCaret(at);
                setAnchor(at);
              }}
              onBlur={(e) => {
                const next = e.relatedTarget as HTMLElement | null;
                if (next && (next.closest(".tools") || next.closest(".mention-pop"))) return;
                if (!mentionOpen) {
                  setEditing(null);
                  refresh();
                }
              }}
            />
          )}
          {mentionOpen && (
            <div className="mention-pop" role="listbox" style={{ left: mentionPos.left, top: mentionPos.top, transformOrigin: "top left" }}>
              {mentionItems.map((item, i) => (
                <button
                  key={item.id}
                  className={i === mentionIndex ? "on" : ""}
                  onMouseDown={(e) => {
                    e.preventDefault();
                    chooseMention(item);
                  }}
                >
                  {item.icon ? `${item.icon} ` : ""}{item.label}{item.meta ? ` · ${item.meta}` : ""}
                </button>
              ))}
            </div>
          )}
        </main>
        <aside className={`panel ${sheet === "inspect" ? "open" : ""}`}>
          <button className="sheet-close" onClick={() => setSheet(null)}>Close inspect</button>
          <h2>{t("properties", locale)}</h2>
          {selected ? (
            <div className="fields">
              <label>Fill <input value={String(selected.fill ?? "")} onChange={(e) => patchSelected({ fill: e.target.value })} /></label>
              <label>Stroke <input value={String(selected.stroke ?? "")} onChange={(e) => patchSelected({ stroke: e.target.value })} /></label>
              <label>Radius <input type="number" value={Number(selected.radius ?? 0)} onChange={(e) => patchSelected({ radius: Number(e.target.value) })} /></label>
              <label>Opacity <input type="number" step="0.05" value={Number(selected.opacity ?? 1)} onChange={(e) => patchSelected({ opacity: Number(e.target.value) })} /></label>
              <label>Rotation <input type="number" value={Number((selected.transform as { rotate?: number } | undefined)?.rotate ?? 0)} onChange={(e) => {
                const b = unionBounds(boundsNow().filter((x) => x.id === selected.id));
                if (!b || !selected.id) return;
                dispatch({ op: "rotate", id: selected.id, rotate: Number(e.target.value), origin_x: b.x + b.w / 2, origin_y: b.y + b.h / 2 });
              }} /></label>
              {selected.type === "text" && (
                <>
                  <label>Text <textarea value={String(selected.text ?? "")} onChange={(e) => patchSelected({ text: e.target.value })} /></label>
                  <label>Font
                    <select value={String(selected.font ?? "Helvetica")} onChange={(e) => patchSelected({ font: e.target.value })}>
                      <option>Helvetica</option>
                      <option>Helvetica-Bold</option>
                      <option>Times-Roman</option>
                      <option>Courier</option>
                    </select>
                  </label>
                  <label>Size <input type="number" value={Number(selected.font_size ?? 12)} onChange={(e) => patchSelected({ font_size: Number(e.target.value) })} /></label>
                </>
              )}
              <label>Gradient
                <button onClick={() => selected.id && dispatch({
                  op: "patch",
                  id: selected.id,
                  patch: {
                    fill: {
                      type: "linear",
                      x1: Number(selected.x ?? 0),
                      y1: Number(selected.y ?? 0),
                      x2: Number(selected.x ?? 0) + Number(selected.w ?? 80),
                      y2: Number(selected.y ?? 0) + Number(selected.h ?? 40),
                      stops: [{ offset: 0, color: "#0f766e" }, { offset: 1, color: "#d97706" }],
                    },
                  },
                })}>Apply linear</button>
              </label>
            </div>
          ) : <p className="empty">{t("selectHint", locale)}</p>}
          <h2>{t("layers", locale)}</h2>
          <ol className="layers">
            {(editor.doc.pages[editor.page]?.elements || []).slice().reverse().map((el) => (
              <li key={el.id}>
                <button className={editor.selection.includes(el.id || "") ? "on" : ""} onClick={(e) => { editor.select([el.id || ""], e.shiftKey); refresh(); }}>
                  {el.type} {el.id}
                </button>
              </li>
            ))}
          </ol>
          <h2>{t("data", locale)}</h2>
          <textarea className="data" value={dataText} onChange={(e) => { setDataText(e.target.value); refresh(); }} aria-label={t("data", locale)} />
          <p className="hint">Edit JSON data to re-expand the loaded template. Frame {frameMs.toFixed(1)} ms.</p>
        </aside>
      </div>
      <div className="dock" role="toolbar" aria-label="Sheets">
        <button aria-pressed={sheet === "tools"} onClick={() => setSheet(sheet === "tools" ? null : "tools")}>{t("tools", locale)}</button>
        <button aria-pressed={sheet === "inspect"} onClick={() => setSheet(sheet === "inspect" ? null : "inspect")}>{t("inspect", locale)}</button>
      </div>
      {tip && (
        <div className={`tooltip ${tip.instant ? "instant" : ""}`} style={{ left: tip.x + 12, top: tip.y + 12 }} role="tooltip">{tip.text}</div>
      )}
    </div>
  );
}

function handlePoints(b: Bounds) {
  return [
    { name: "nw", x: b.x, y: b.y },
    { name: "ne", x: b.x + b.w, y: b.y },
    { name: "sw", x: b.x, y: b.y + b.h },
    { name: "se", x: b.x + b.w, y: b.y + b.h },
    { name: "n", x: b.x + b.w / 2, y: b.y },
    { name: "s", x: b.x + b.w / 2, y: b.y + b.h },
    { name: "w", x: b.x, y: b.y + b.h / 2 },
    { name: "e", x: b.x + b.w, y: b.y + b.h / 2 },
  ];
}

function resizeBox(start: Bounds, handle: string, x: number, y: number, keepAspect: boolean) {
  let x1 = start.x, y1 = start.y, x2 = start.x + start.w, y2 = start.y + start.h;
  if (handle.includes("w")) x1 = x;
  if (handle.includes("e")) x2 = x;
  if (handle.includes("n")) y1 = y;
  if (handle.includes("s")) y2 = y;
  let w = Math.max(4, x2 - x1);
  let h = Math.max(4, y2 - y1);
  if (keepAspect && start.w > 0 && start.h > 0) {
    const aspect = start.w / start.h;
    if (w / h > aspect) w = h * aspect;
    else h = w / aspect;
  }
  return { x: Math.min(x1, x2), y: Math.min(y1, y2), w, h };
}

function stressDoc(): Doc {
  const elements: Element[] = [];
  for (let i = 0; i < 200; i++) {
    const col = i % 10;
    const row = Math.floor(i / 10);
    elements.push({
      type: "rect",
      id: `r${i}`,
      x: 24 + col * 54,
      y: 24 + row * 38,
      w: 46,
      h: 30,
      fill: i % 2 ? "#0f766e" : "#d97706",
      radius: 4,
    });
  }
  return { version: 1, pages: [{ size: "A4", elements }] };
}

function fileToDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(file);
  });
}
