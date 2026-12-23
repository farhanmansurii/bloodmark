/** Selection, constraints, mentions, renderers, and plugins for the headless editor. */

type Json = null | boolean | number | string | Json[] | { [key: string]: Json };
type Element = { type: string; id?: string; [key: string]: Json | undefined };
type Page = { elements: Element[]; [key: string]: Json | Element[] | undefined };
type Doc = { version: number; pages: Page[]; [key: string]: Json | Page[] | undefined };
type Bounds = { id: string; x: number; y: number; w: number; h: number };
type Command =
  | { op: "move"; ids: string[]; dx: number; dy: number }
  | { op: "resize"; id: string; x: number; y: number; w: number; h: number }
  | { op: "rotate"; id: string; rotate: number; origin_x: number; origin_y: number }
  | { op: "delete"; ids: string[] }
  | { op: string; ids?: string[]; id?: string; dx?: number; dy?: number; x?: number; y?: number; w?: number; h?: number };

type Found = { el: Element; parent: Element | null };

function findElement(doc: Doc, id: string): Found | null {
  const walk = (list: Element[], parent: Element | null): Found | null => {
    for (const el of list) {
      if (el.id === id) return { el, parent };
      if (Array.isArray(el.elements)) {
        const hit = walk(el.elements as Element[], el);
        if (hit) return hit;
      }
    }
    return null;
  };
  for (const page of doc.pages) {
    const hit = walk(page.elements, null);
    if (hit) return hit;
  }
  return null;
}

export type MentionRef = {
  kind: string;
  id: string;
  label: string;
  elementId: string;
};

export type MentionHooks = {
  onMentionInsert?: (mention: MentionRef) => boolean | void;
  onMentionClick?: (mention: MentionRef) => void;
  onMentionHover?: (mention: MentionRef | null) => void;
  onMentionRemove?: (mention: MentionRef) => void;
};

export type EditorAction = {
  id: string;
  label: string;
  run: () => void;
};

export class ActionRegistry {
  private actions = new Map<string, EditorAction>();

  register(action: EditorAction) {
    this.actions.set(action.id, action);
  }

  unregister(id: string) {
    this.actions.delete(id);
  }

  list(): EditorAction[] {
    return [...this.actions.values()];
  }

  run(id: string) {
    this.actions.get(id)?.run();
  }
}

export type RenderBackend = "canvas" | "pdf" | "svg";

export type ElementRenderer = (element: Element, backend: RenderBackend) => unknown;

export class RendererRegistry {
  private renderers = new Map<string, ElementRenderer>();

  register(backend: RenderBackend, type: string, renderer: ElementRenderer) {
    this.renderers.set(`${backend}:${type}`, renderer);
  }

  get(backend: RenderBackend, type: string): ElementRenderer | undefined {
    return this.renderers.get(`${backend}:${type}`);
  }
}

export type TransformIntent = {
  kind: "move" | "resize" | "rotate" | "delete";
  ids: string[];
  dx?: number;
  dy?: number;
  box?: Bounds;
};

export type HandleName = "nw" | "ne" | "sw" | "se" | "n" | "s" | "w" | "e" | "rotate";

export type SelectionHandle = { name: HandleName; x: number; y: number };

export type SelectionPolicy = {
  canSelect?: (id: string, element: Element) => boolean;
  filter?: (ids: string[]) => string[];
  deepSelect?: boolean;
  handles?: HandleName[] | ((ids: string[], box: Bounds) => SelectionHandle[]);
  onSelectionChange?: (ids: string[]) => void;
};

export type ConstraintPolicy = {
  canTransform?: (intent: TransformIntent) => boolean;
  lockedRegions?: Bounds[];
};

export type Plugin = {
  name: string;
  setup: (api: PluginApi) => void;
};

export type PluginApi = {
  actions: ActionRegistry;
  renderers: RendererRegistry;
  mentionHooks?: MentionHooks;
  selectionPolicy?: SelectionPolicy;
  constraints?: ConstraintPolicy;
};

export const DEFAULT_HANDLES: HandleName[] = ["nw", "ne", "sw", "se", "n", "s", "w", "e", "rotate"];

export function selectionHandles(policy: SelectionPolicy, ids: string[], box: Bounds): SelectionHandle[] {
  if (typeof policy.handles === "function") return policy.handles(ids, box);
  const names = policy.handles ?? DEFAULT_HANDLES;
  const points: Record<HandleName, { x: number; y: number }> = {
    nw: { x: box.x, y: box.y },
    ne: { x: box.x + box.w, y: box.y },
    sw: { x: box.x, y: box.y + box.h },
    se: { x: box.x + box.w, y: box.y + box.h },
    n: { x: box.x + box.w / 2, y: box.y },
    s: { x: box.x + box.w / 2, y: box.y + box.h },
    w: { x: box.x, y: box.y + box.h / 2 },
    e: { x: box.x + box.w, y: box.y + box.h / 2 },
    rotate: { x: box.x + box.w / 2, y: box.y - 18 },
  };
  return names.map((name) => ({ name, ...points[name] }));
}

export function pageLockedRegions(doc: Doc): Bounds[] {
  const out: Bounds[] = [];
  doc.pages.forEach((page, i) => {
    const regions = page.locked_regions;
    if (!Array.isArray(regions)) return;
    for (const region of regions) {
      if (!region || typeof region !== "object" || Array.isArray(region)) continue;
      const box = region as { x?: number; y?: number; w?: number; h?: number };
      out.push({
        id: `locked_${i}`,
        x: Number(box.x ?? 0),
        y: Number(box.y ?? 0),
        w: Number(box.w ?? 0),
        h: Number(box.h ?? 0),
      });
    }
  });
  return out;
}

const PAGE_W = 595.28;
const PAGE_H = 841.89;

export function elementLocked(el: Element | undefined): boolean {
  return Boolean(el?.locked);
}

export function canSelectElement(doc: Doc, id: string, policy: SelectionPolicy): boolean {
  const found = findElement(doc, id);
  if (!found) return false;
  if (found.el.selectable === false) return false;
  if (policy.canSelect && !policy.canSelect(id, found.el)) return false;
  return true;
}

export function resolveSelectionId(doc: Doc, id: string, deep: boolean): string {
  if (deep) return id;
  let current = findElement(doc, id);
  let top = id;
  while (current?.parent?.id) {
    top = String(current.parent.id);
    current = findElement(doc, top);
  }
  return top;
}

function overlaps(a: Bounds, b: { x: number; y: number; w: number; h: number }): boolean {
  return a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y;
}

export function clampBox(el: Element, box: Bounds, parent: Bounds | null): Bounds {
  let { x, y, w, h } = box;
  const minW = Number(el.min_w ?? 0);
  const minH = Number(el.min_h ?? 0);
  const maxW = Number(el.max_w ?? 0);
  const maxH = Number(el.max_h ?? 0);
  if (minW > 0) w = Math.max(w, minW);
  if (minH > 0) h = Math.max(h, minH);
  if (maxW > 0) w = Math.min(w, maxW);
  if (maxH > 0) h = Math.min(h, maxH);
  const keep = el.keep_inside;
  const frame = keep === "parent" && parent ? parent : keep === "page" || keep === "parent" ? { x: 0, y: 0, w: PAGE_W, h: PAGE_H } : null;
  if (frame) {
    w = Math.min(w, frame.w);
    h = Math.min(h, frame.h);
    x = Math.min(Math.max(x, frame.x), frame.x + frame.w - w);
    y = Math.min(Math.max(y, frame.y), frame.y + frame.h - h);
  }
  return { id: box.id, x, y, w, h };
}

export function transformAllowed(
  doc: Doc,
  intent: TransformIntent,
  policy: ConstraintPolicy,
  boxes: Bounds[],
): boolean {
  for (const id of intent.ids) {
    const found = findElement(doc, id);
    if (elementLocked(found?.el)) return false;
  }
  if (policy.canTransform && !policy.canTransform(intent)) return false;
  const regions = policy.lockedRegions ?? [];
  if (regions.length && (intent.kind === "move" || intent.kind === "resize")) {
    for (const box of boxes) {
      const next = {
        ...box,
        x: box.x + (intent.dx ?? 0),
        y: box.y + (intent.dy ?? 0),
        ...(intent.box ?? {}),
      };
      if (regions.some((region) => overlaps(next, region))) return false;
    }
  }
  return true;
}

function clampMove(doc: Doc, cmd: { op: "move"; ids: string[]; dx: number; dy: number }, boxes: Bounds[]): { op: "move"; ids: string[]; dx: number; dy: number } {
  let dx = cmd.dx;
  let dy = cmd.dy;
  for (const id of cmd.ids) {
    const found = findElement(doc, id);
    const box = boxes.find((b) => b.id === id);
    if (!found || !box || !found.el.keep_inside) continue;
    const parentBox = found.parent ? boxes.find((b) => b.id === found.parent?.id) ?? null : null;
    const moved = clampBox(found.el, { ...box, x: box.x + dx, y: box.y + dy }, parentBox);
    dx = moved.x - box.x;
    dy = moved.y - box.y;
  }
  return { op: "move", ids: cmd.ids, dx, dy };
}

export function guardCommand(doc: Doc, cmd: Command, policy: ConstraintPolicy, boxes: Bounds[]): Command | null {
  const regions = [...(policy.lockedRegions ?? []), ...pageLockedRegions(doc)];
  const merged: ConstraintPolicy = { ...policy, lockedRegions: regions };
  if (cmd.op === "move" && Array.isArray(cmd.ids) && typeof cmd.dx === "number" && typeof cmd.dy === "number") {
    const move = { op: "move" as const, ids: cmd.ids, dx: cmd.dx, dy: cmd.dy };
    if (!transformAllowed(doc, { kind: "move", ids: move.ids, dx: move.dx, dy: move.dy }, merged, boxes.filter((b) => move.ids.includes(b.id)))) return null;
    return clampMove(doc, move, boxes);
  } else if (cmd.op === "resize" && typeof cmd.id === "string" && typeof cmd.x === "number" && typeof cmd.y === "number" && typeof cmd.w === "number" && typeof cmd.h === "number") {
    const box = { id: cmd.id, x: cmd.x, y: cmd.y, w: cmd.w, h: cmd.h };
    if (!transformAllowed(doc, { kind: "resize", ids: [cmd.id], box }, merged, [box])) return null;
    const found = findElement(doc, cmd.id);
    if (found) {
      const parentBox = found.parent ? boxes.find((b) => b.id === found.parent?.id) ?? null : null;
      const clamped = clampBox(found.el, box, parentBox);
      return { ...cmd, x: clamped.x, y: clamped.y, w: clamped.w, h: clamped.h };
    }
    return cmd;
  } else if (cmd.op === "rotate" && typeof cmd.id === "string") {
    if (!transformAllowed(doc, { kind: "rotate", ids: [cmd.id] }, merged, boxes.filter((b) => b.id === cmd.id))) return null;
  } else if (cmd.op === "delete" && Array.isArray(cmd.ids)) {
    if (!transformAllowed(doc, { kind: "delete", ids: cmd.ids }, merged, boxes.filter((b) => cmd.ids!.includes(b.id)))) return null;
  }
  return cmd;
}
