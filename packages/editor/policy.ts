/** Selection, constraints and mention hooks for the headless editor. */

import { boxOf } from "./geometry.ts";
import {
  findElement,
  pageSize,
  type Bounds,
  type Command,
  type Doc,
  type Element,
} from "./index.ts";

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

export const DEFAULT_HANDLES: HandleName[] = ["nw", "ne", "sw", "se", "n", "s", "w", "e", "rotate"];

export function selectionHandles(
  policy: SelectionPolicy,
  ids: string[],
  box: Bounds,
): SelectionHandle[] {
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

/** The locked regions of one page, or of all of them. */
export function pageLockedRegions(doc: Doc, only?: number): Bounds[] {
  const out: Bounds[] = [];
  doc.pages.forEach((page, i) => {
    const regions = page.locked_regions;
    if (!Array.isArray(regions) || i !== (only ?? i)) return;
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

export function elementLocked(el: Element | undefined): boolean {
  return Boolean(el?.locked);
}

/** Locked itself, inside a locked group, or a group that holds something locked. */
function isLocked(doc: Doc, id: string): boolean {
  const holds = (el: Element): boolean =>
    elementLocked(el) || (Array.isArray(el.elements) && (el.elements as Element[]).some(holds));
  const found = findElement(doc, id);
  if (!found) return false;
  if (holds(found.el)) return true;
  for (let up = found.parent; up; up = findElement(doc, up.id ?? "")?.parent ?? null)
    if (elementLocked(up)) return true;
  return false;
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

export function clampBox(
  el: Element,
  box: Bounds,
  parent: Omit<Bounds, "id"> | null,
  page = pageSize(),
): Bounds {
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
  const frame =
    keep === "parent" && parent
      ? parent
      : keep === "page" || keep === "parent"
        ? { x: 0, y: 0, ...page }
        : null;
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
  if (intent.kind === "move" || intent.kind === "resize") {
    for (const box of boxes) {
      const regions = [
        ...(policy.lockedRegions ?? []),
        ...pageLockedRegions(doc, findElement(doc, box.id)?.page),
      ];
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

function clampMove(doc: Doc, cmd: Extract<Command, { op: "move" }>, known: Bounds[]): Command {
  let { dx, dy } = cmd;
  for (const id of cmd.ids) {
    const found = findElement(doc, id);
    const box = found?.el.keep_inside && boxOf(found.el, known);
    if (!box) continue;
    const moved = clampBox(
      found.el,
      { ...box, id, x: box.x + dx, y: box.y + dy },
      found.parent && boxOf(found.parent, known),
      pageSize(doc.pages[found.page ?? 0]),
    );
    dx = moved.x - box.x;
    dy = moved.y - box.y;
  }
  return { ...cmd, dx, dy };
}

/** Checks a command before it runs. Returns it with its limits applied, or null when it is not allowed. */
export function guardCommand(
  doc: Doc,
  cmd: Command,
  policy: ConstraintPolicy,
  known: Bounds[],
): Command | null {
  const ids = "ids" in cmd ? cmd.ids : "id" in cmd ? [cmd.id] : [];
  const unlocks = cmd.op === "patch" && Object.keys(cmd.patch).join() === "locked";
  if (cmd.op !== "duplicate" && !unlocks && ids.some((id) => isLocked(doc, id))) return null;
  // Another id could be one that is taken, and undo would no longer find the element.
  if (cmd.op === "patch" && "id" in cmd.patch && cmd.patch.id !== cmd.id) return null;
  if (cmd.op === "move") {
    const boxes = ids.flatMap((id): Bounds[] => {
      const el = findElement(doc, id)?.el;
      const box = el && boxOf(el, known);
      return box ? [{ id, ...box }] : [];
    });
    if (!transformAllowed(doc, { kind: "move", ids, dx: cmd.dx, dy: cmd.dy }, policy, boxes))
      return null;
    return clampMove(doc, cmd, known);
  }
  if (cmd.op === "resize") {
    const found = findElement(doc, cmd.id);
    if (!found) return cmd;
    const box = { id: cmd.id, x: cmd.x, y: cmd.y, w: cmd.w, h: cmd.h };
    if (!transformAllowed(doc, { kind: "resize", ids, box }, policy, [box])) return null;
    const { x, y, w, h } = clampBox(
      found.el,
      box,
      found.parent && boxOf(found.parent, known),
      pageSize(doc.pages[found.page ?? 0]),
    );
    return { ...cmd, x, y, w, h };
  }
  if (
    (cmd.op === "rotate" || cmd.op === "delete") &&
    !transformAllowed(doc, { kind: cmd.op, ids }, policy, [])
  )
    return null;
  return cmd;
}
