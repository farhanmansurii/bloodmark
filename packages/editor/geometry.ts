/** Moves, scales and measures elements through their real coordinates. */

import type { Bounds, Element, Json } from "./index.ts";

type Box = Omit<Bounds, "id">;
type Shape = { [key: string]: Json | undefined };
type Point = [number, number];
/** x becomes x * sx + dx, and y becomes y * sy + dy. */
type Change = { sx: number; sy: number; dx: number; dy: number };

const KEYS = {
  x: ["x", "x1", "x2", "cx", "fx"],
  y: ["y", "y1", "y2", "cy", "fy"],
  w: ["w", "width", "max_width"],
  h: ["h", "height"],
  r: ["r", "r2"],
};

/** What the engine assumes when a coordinate is left out. It must be written down before it can change. */
const ASSUMED: Record<string, Shape> = {
  star: { r: 20 },
  rect: { x: 0, y: 0 },
  ellipse: { x: 0, y: 0 },
  circle: { x: 0, y: 0 },
  linear: { x1: 0, y1: 0, x2: 1, y2: 0 },
  radial: { cx: 0, cy: 0, r: 1 },
};

/** Numbers that each path letter takes. */
const TAKES: Record<string, number> = {
  M: 2,
  L: 2,
  T: 2,
  H: 1,
  V: 1,
  S: 4,
  Q: 4,
  C: 6,
  A: 7,
  Z: 0,
};

const number = (v: unknown, otherwise = 0) => (typeof v === "number" ? v : otherwise);
const isMatrix = (v: unknown): v is number[] =>
  Array.isArray(v) && v.length === 6 && v.every(Number.isFinite);
const isShape = (v: unknown): v is Shape =>
  Boolean(v) && typeof v === "object" && !Array.isArray(v);

/** Six digits are finer than any printer, and hide noise such as 0.1 + 0.2. */
const tidy = (v: number) => (Math.abs(v) < 1e-6 ? 0 : Number(v.toPrecision(6)));
const shift = (v: number, s: number, d: number) => (s === 1 && d === 0 ? v : tidy(v * s + d));

type Step = { letter: string; args: number[] };

/** Splits path data into steps. Null when it is broken, so the caller can leave it alone. */
function readPath(d: string): Step[] | null {
  const steps: Step[] = [];
  const text = d.replace(/[\s,]+$/, "");
  let at = 0;
  const take = (pattern: RegExp) => {
    pattern.lastIndex = at;
    const hit = pattern.exec(text);
    if (hit) at = pattern.lastIndex;
    return hit?.[1];
  };
  let letter = "";
  while (at < text.length) {
    const next = take(/[\s,]*([a-z])/iy);
    // More pairs after a move are lines.
    letter = next ?? (letter === "M" ? "L" : letter === "m" ? "l" : letter);
    const count = TAKES[letter.toUpperCase()];
    if (count === undefined || (count === 0 && !next)) return null;
    const args: number[] = [];
    while (args.length < count) {
      // The two flags of an arc may stand glued together, as in "a2 2 0 012-2".
      const flag =
        count === 7 && (args.length === 3 || args.length === 4) ? take(/[\s,]*([01])/y) : undefined;
      const value = flag ?? take(/[\s,]*([-+]?(?:\d+\.?\d*|\.\d+)(?:e[-+]?\d+)?)/iy);
      if (value === undefined) return null;
      args.push(Number(value));
    }
    steps.push({ letter, args });
  }
  return steps;
}

/** The radii and the angle of an arc after scaling. */
function scaleArc([rx, ry, angle]: number[], sx: number, sy: number): number[] {
  if (sx === sy || angle % 180 === 0) return [shift(rx, sx, 0), shift(ry, sy, 0), angle];
  const cos = Math.cos((angle * Math.PI) / 180);
  const sin = Math.sin((angle * Math.PI) / 180);
  const a = sx * sx * (rx * rx * cos * cos + ry * ry * sin * sin);
  const b = sx * sy * (rx * rx - ry * ry) * sin * cos;
  const c = sy * sy * (rx * rx * sin * sin + ry * ry * cos * cos);
  const middle = (a + c) / 2;
  const gap = Math.hypot((a - c) / 2, b);
  return [
    Math.sqrt(middle + gap),
    Math.sqrt(Math.max(0, middle - gap)),
    (Math.atan2(2 * b, a - c) * 90) / Math.PI,
  ].map(tidy);
}

function changePath(d: string, { sx, sy, dx, dy }: Change): string {
  const steps = readPath(d);
  if (!steps) return d;
  return steps
    .map(({ letter, args }, i) => {
      const kind = letter.toUpperCase();
      // Small letters count from the last point, so only the first step feels a move.
      const fixed = letter === kind || i === 0;
      const x = (v: number) => shift(v, sx, fixed ? dx : 0);
      const y = (v: number) => shift(v, sy, fixed ? dy : 0);
      if (kind === "H") return letter + args.map(x).join(" ");
      if (kind === "V") return letter + args.map(y).join(" ");
      if (kind === "A")
        return (
          letter + [...scaleArc(args, sx, sy), args[3], args[4], x(args[5]), y(args[6])].join(" ")
        );
      return letter + args.map((v, k) => (k % 2 ? y(v) : x(v))).join(" ");
    })
    .join(" ");
}

/** Changes the coordinates that a shape, a clip, a gradient or a table column holds itself. */
function changeShape(shape: Shape, type: string, change: Change): void {
  const { sx, sy, dx, dy } = change;
  const assumed = type === "line" ? { x1: number(shape.x), y1: number(shape.y) } : ASSUMED[type];
  for (const key in assumed) shape[key] ??= assumed[key];
  // Without a height, a QR code is as high as it is wide.
  if (type === "qr" && sx !== sy) shape.h ??= shape.w;
  // Stars and radial gradients are round, so they follow the side that changed most.
  const round = Math.abs(Math.log(sx)) > Math.abs(Math.log(sy)) ? sx : sy;
  const how = { x: [sx, dx], y: [sy, dy], w: [sx, 0], h: [sy, 0], r: [round, 0] };
  for (const kind in KEYS) {
    for (const key of KEYS[kind])
      if (typeof shape[key] === "number")
        shape[key] = shift(shape[key], how[kind][0], how[kind][1]);
  }
  if (typeof shape.d === "string") shape.d = changePath(shape.d, change);
  if (Array.isArray(shape.points)) {
    shape.points = shape.points.map((p) =>
      Array.isArray(p) ? [shift(number(p[0]), sx, dx), shift(number(p[1]), sy, dy)] : p,
    );
  }
  if (Array.isArray(shape.columns))
    for (const column of shape.columns) if (isShape(column)) changeShape(column, "", change);
}

/** The point an element turns and scales around. */
const originOf = (el: Element, t: Shape): Point => [
  number(t.origin_x, number(el.x)),
  number(t.origin_y, number(el.y)),
];

/** The turn and the scale of a transform, as the first four numbers of a matrix. */
function turnOf(t: Shape): number[] {
  const angle = (number(t.rotate) * Math.PI) / 180;
  const both = number(t.scale, 1);
  const [sx, sy] = Array.isArray(t.scale)
    ? t.scale.map((v) => number(v, 1))
    : [number(t.scale_x, both), number(t.scale_y, both)];
  return [Math.cos(angle) * sx, Math.sin(angle) * sx, -Math.sin(angle) * sy, Math.cos(angle) * sy];
}

/** Changes everything that is written in the element's own coordinates. */
function changeInside(el: Element, change: Change): void {
  changeShape(el, el.type, change);
  if (typeof el.clip === "string") el.clip = changePath(el.clip, change);
  else if (isShape(el.clip)) changeShape(el.clip, String(el.clip.type ?? "path"), change);
  for (const paint of [el.fill, el.stroke, el.header_fill, el.rule_color])
    if (isShape(paint)) changeShape(paint, String(paint.type ?? "linear"), change);
  if (Array.isArray(el.elements))
    for (const child of el.elements as Element[]) changeElement(child, change);
}

/** Moves and scales an element where it stands, in the space around it. */
export function changeElement(el: Element, change: Change): void {
  const { sx, sy, dx, dy } = change;
  const through = (m: number[], c: Change) => [
    m[0] * c.sx,
    m[1] * c.sy,
    m[2] * c.sx,
    m[3] * c.sy,
    shift(m[4], c.sx, c.dx),
    shift(m[5], c.sy, c.dy),
  ];
  const t = el.transform;
  if (isMatrix(t)) {
    el.transform = through(t, change);
    return;
  }
  let own = change;
  if (isShape(t)) {
    const [ox, oy] = originOf(el, t);
    const x = ox * sx + dx;
    const y = oy * sy + dy;
    const angle = (number(t.rotate) * Math.PI) / 180;
    // The sides of a turned child do not run along the sides of its group, so each one takes a share of both factors.
    const w = sx === sy ? sx : Math.hypot(sx * Math.cos(angle), sy * Math.sin(angle));
    const h = sx === sy ? sy : Math.hypot(sx * Math.sin(angle), sy * Math.cos(angle));
    own = { sx: w, sy: h, dx: x - ox * w, dy: y - oy * h };
    const next: Shape = { ...t, origin_x: tidy(x), origin_y: tidy(y) };
    if (typeof t.translate_x === "number") next.translate_x = shift(t.translate_x, sx, 0);
    if (typeof t.translate_y === "number") next.translate_y = shift(t.translate_y, sy, 0);
    if (Array.isArray(t.translate))
      next.translate = t.translate.map((v, i) => shift(number(v), i ? sy : sx, 0));
    el.transform = next;
  }
  if (isMatrix(el.matrix)) el.matrix = through(el.matrix, own);
  else changeInside(el, own);
}

/** Brings an element from one box to another, both in its own coordinates. On the page the sides that did not change stay in place. */
export function resizeElement(el: Element, from: Box, to: Box): void {
  // A side without a length cannot be scaled, so it only moves.
  const sx = from.w > 1e-3 && to.w > 0 ? to.w / from.w : 1;
  const sy = from.h > 1e-3 && to.h > 0 ? to.h / from.h : 1;
  let dx = to.x - from.x * sx;
  let dy = to.y - from.y * sy;
  if (el.type === "text") {
    // Words wrap to a width, so the box that people see becomes the frame of the text.
    el.x = from.x;
    el.max_width = sx === 1 ? to.w : from.w;
  }
  const t = el.transform;
  if (isShape(t)) {
    const [ox, oy] = originOf(el, t);
    // The origin goes along, so an element that turns around its middle still does. The shift makes up for that on the page.
    const [x, y] = isMatrix(el.matrix) ? [ox, oy] : [ox * sx + dx, oy * sy + dy];
    const [a, b, c, d] = turnOf(t);
    const px = ox - x - a * (ox - x) - c * (oy - y);
    const py = oy - y - b * (ox - x) - d * (oy - y);
    el.transform = { ...t, origin_x: tidy(x + px), origin_y: tidy(y + py) };
    dx += px;
    dy += py;
  }
  changeInside(el, { sx, sy, dx, dy });
}

/** Points along an arc, from the two ends it is written with (SVG 2, appendix B.2.4). */
function arcPoints(
  [x0, y0]: Point,
  [rx0, ry0, angle, large, sweep]: number[],
  [x1, y1]: Point,
): Point[] {
  const cos = Math.cos((angle * Math.PI) / 180);
  const sin = Math.sin((angle * Math.PI) / 180);
  const px = (cos * (x0 - x1) + sin * (y0 - y1)) / 2;
  const py = (cos * (y0 - y1) - sin * (x0 - x1)) / 2;
  const grow = Math.max(1, Math.hypot(px / rx0, py / ry0));
  const rx = Math.abs(rx0) * grow;
  const ry = Math.abs(ry0) * grow;
  const off = Math.hypot(rx * py, ry * px);
  if (!rx || !ry || !off) return [];
  const far =
    ((large === sweep ? -1 : 1) * Math.sqrt(Math.max(0, rx * rx * ry * ry - off * off))) / off;
  const cx = (far * rx * py) / ry;
  const cy = (-far * ry * px) / rx;
  const start = Math.atan2((py - cy) / ry, (px - cx) / rx);
  let length = Math.atan2((-py - cy) / ry, (-px - cx) / rx) - start;
  if (sweep && length < 0) length += 2 * Math.PI;
  if (!sweep && length > 0) length -= 2 * Math.PI;
  return Array.from({ length: 33 }, (_, i) => {
    const x = cx + rx * Math.cos(start + (length * i) / 32);
    const y = cy + ry * Math.sin(start + (length * i) / 32);
    return [cos * x - sin * y + (x0 + x1) / 2, sin * x + cos * y + (y0 + y1) / 2];
  });
}

/** Points on the outline of a path, close enough together to span its box. */
function pathPoints(d: string): Point[] {
  const points: Point[] = [];
  let here: Point = [0, 0];
  let start = here;
  let handle = here;
  let before = "";
  const curve = (all: Point[]) => {
    for (let i = 1; i <= 16; i++) {
      let line = all;
      while (line.length > 1)
        line = line
          .slice(1)
          .map(([x, y], k): Point => [
            line[k][0] + ((x - line[k][0]) * i) / 16,
            line[k][1] + ((y - line[k][1]) * i) / 16,
          ]);
      points.push(line[0]);
    }
  };
  for (const { letter, args } of readPath(d) ?? []) {
    const kind = letter.toUpperCase();
    const [x, y] = letter === kind ? [0, 0] : here;
    const at = (i: number): Point => [x + args[i], y + args[i + 1]];
    const mirrored = (after: string[]): Point =>
      after.includes(before) ? [2 * here[0] - handle[0], 2 * here[1] - handle[1]] : here;
    const end: Point =
      kind === "Z"
        ? start
        : kind === "H"
          ? [x + args[0], here[1]]
          : kind === "V"
            ? [here[0], y + args[0]]
            : at(args.length - 2);
    if (kind === "A") points.push(...arcPoints(here, args, end));
    if (kind === "C" || kind === "S") {
      const first = kind === "C" ? at(0) : mirrored(["C", "S"]);
      handle = at(args.length - 4);
      curve([here, first, handle, end]);
    }
    if (kind === "Q" || kind === "T") {
      handle = kind === "Q" ? at(0) : mirrored(["Q", "T"]);
      curve([here, handle, end]);
    }
    if (kind === "M") start = end;
    points.push((here = end));
    before = kind;
  }
  return points;
}

/** Points that span an element, in its own coordinates. */
function spanOf(el: Element): Point[] {
  const first = (...keys: string[]) =>
    number(keys.map((key) => el[key]).find((v) => typeof v === "number"));
  if (Array.isArray(el.elements)) return (el.elements as Element[]).flatMap(outline);
  if (typeof el.d === "string") return pathPoints(el.d);
  if (Array.isArray(el.points)) return el.points.filter(Array.isArray) as Point[];
  if (el.type === "line")
    return [
      [first("x1", "x"), first("y1", "y")],
      [first("x2"), first("y2")],
    ];
  if (el.type === "star")
    return [-1, 1].map((side): Point => [
      first("cx") + side * number(el.r, 20),
      first("cy") + side * number(el.r, 20),
    ]);
  const high = el.type === "qr" ? ["h", "w"] : ["h", "height"];
  const h = el.type === "text" ? first("font_size", "size") || 12 : first(...high);
  return [
    [first("x"), first("y")],
    [first("x") + first("w", "width", "max_width"), first("y") + h],
  ];
}

function around(points: Point[]): Box | null {
  if (!points.length) return null;
  let [[x1, y1]] = points;
  let [x2, y2] = [x1, y1];
  for (const [x, y] of points) {
    x1 = Math.min(x1, x);
    y1 = Math.min(y1, y);
    x2 = Math.max(x2, x);
    y2 = Math.max(y2, y);
  }
  return { x: x1, y: y1, w: x2 - x1, h: y2 - y1 };
}

/** The box of an element in its own coordinates, before its transform. */
export const ownBox = (el: Element): Box | null => around(spanOf(el));

/** The corners of an element in the space around it. */
function outline(el: Element): Point[] {
  const box = ownBox(el);
  if (!box) return [];
  const by = (m: number[], [x, y]: Point): Point => [
    m[0] * x + m[2] * y + m[4],
    m[1] * x + m[3] * y + m[5],
  ];
  const { matrix, transform: t } = el;
  let points: Point[] = [
    [box.x, box.y],
    [box.x + box.w, box.y],
    [box.x + box.w, box.y + box.h],
    [box.x, box.y + box.h],
  ];
  if (isMatrix(matrix)) points = points.map((p) => by(matrix, p));
  if (isMatrix(t)) return points.map((p) => by(t, p));
  if (!isShape(t)) return points;
  const [ox, oy] = originOf(el, t);
  const [tx, ty] = Array.isArray(t.translate)
    ? t.translate.map((v) => number(v))
    : [number(t.translate_x), number(t.translate_y)];
  return points.map(([x, y]) => by([...turnOf(t), ox + tx, oy + ty], [x - ox, y - oy]));
}

/** The upright box of an element on the page: from the engine's boxes when they have all of it, else from its own coordinates. */
export function boxOf(el: Element, known: Bounds[]): Box | null {
  const leaves = (e: Element): Element[] =>
    Array.isArray(e.elements) ? (e.elements as Element[]).flatMap(leaves) : [e];
  const boxes = leaves(el).map((leaf) => known.find((box) => box.id === leaf.id));
  return around(
    boxes.every(Boolean)
      ? boxes.flatMap((b): Point[] => [
          [b.x, b.y],
          [b.x + b.w, b.y + b.h],
        ])
      : outline(el),
  );
}
