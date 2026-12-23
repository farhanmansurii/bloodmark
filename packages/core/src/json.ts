/** Where things are in a JSON text, and a layout of JSON that people can read. */

export type Spot = {
  /** Offsets of the value. */
  start: number;
  end: number;
  /** Offset of the key, when the value belongs to an object. */
  key?: number;
};

/**
 * Finds every value of a JSON text by its path, such as `pages[0].elements[2].fill`.
 * On broken JSON it keeps what it found before the mistake.
 */
export function mapJson(text: string): Map<string, Spot> {
  const spots = new Map<string, Spot>();
  let at = 0;

  function space() {
    while (at < text.length && (text[at] === " " || text[at] === "\n" || text[at] === "\r" || text[at] === "\t")) at += 1;
  }
  function string(): string {
    const start = at;
    at += 1;
    while (at < text.length && text[at] !== '"') at += text[at] === "\\" ? 2 : 1;
    at += 1;
    if (at > text.length) throw new SyntaxError("open string");
    return JSON.parse(text.slice(start, at)) as string;
  }
  function need(mark: string) {
    if (text[at] !== mark) throw new SyntaxError(`expected ${mark}`);
    at += 1;
  }
  function value(path: string, key?: number) {
    space();
    const spot: Spot = key === undefined ? { start: at, end: at } : { start: at, end: at, key };
    spots.set(path, spot);
    const mark = text[at];
    if (mark === "{") {
      at += 1;
      space();
      while (at < text.length && text[at] !== "}") {
        const keyAt = at;
        const name = string();
        space();
        need(":");
        value(path ? `${path}.${name}` : name, keyAt);
        space();
        if (text[at] !== "}") need(",");
        space();
      }
      need("}");
    } else if (mark === "[") {
      at += 1;
      space();
      for (let i = 0; at < text.length && text[at] !== "]"; i += 1) {
        value(`${path}[${i}]`);
        space();
        if (text[at] !== "]") need(",");
        space();
      }
      need("]");
    } else if (mark === '"') {
      string();
    } else {
      const from = at;
      while (at < text.length && /[-+.\w]/.test(text[at])) at += 1;
      if (at === from) throw new SyntaxError("expected a value");
    }
    spot.end = at;
  }

  try {
    value("");
  } catch {
    for (const spot of spots.values()) if (spot.end === spot.start) spot.end = at;
  }
  return spots;
}

/** The path of the smallest value that contains an offset. */
export function pathAt(spots: Map<string, Spot>, offset: number): string {
  let best = "";
  let size = Infinity;
  for (const [path, spot] of spots) {
    const start = spot.key ?? spot.start;
    if (offset >= start && offset <= spot.end && spot.end - start <= size) {
      best = path;
      size = spot.end - start;
    }
  }
  return best;
}

export function lineAt(text: string, offset: number): { line: number; column: number } {
  let line = 1;
  let from = 0;
  for (let i = text.indexOf("\n"); i >= 0 && i < offset; i = text.indexOf("\n", i + 1)) {
    line += 1;
    from = i + 1;
  }
  return { line, column: offset - from + 1 };
}

/** JSON with one element or one row per line, as long as it fits the width. */
export function formatJson(value: unknown, width = 110): string {
  function flat(v: unknown): string {
    if (Array.isArray(v)) return v.length ? `[${v.map(flat).join(", ")}]` : "[]";
    if (v && typeof v === "object") {
      const body = Object.entries(v).filter(([, x]) => x !== undefined).map(([k, x]) => `${JSON.stringify(k)}: ${flat(x)}`);
      return body.length ? `{ ${body.join(", ")} }` : "{}";
    }
    return JSON.stringify(v) ?? "null";
  }
  function print(v: unknown, indent: string, room: number): string {
    const one = flat(v);
    if (!v || typeof v !== "object" || (indent && one.length <= room)) return one;
    const next = `${indent}  `;
    const left = width - next.length;
    if (Array.isArray(v)) {
      return v.length ? `[\n${v.map((x) => next + print(x, next, left)).join(",\n")}\n${indent}]` : "[]";
    }
    const body = Object.entries(v).filter(([, x]) => x !== undefined).map(([k, x]) => {
      const name = `${JSON.stringify(k)}: `;
      return next + name + print(x, next, left - name.length);
    });
    return body.length ? `{\n${body.join(",\n")}\n${indent}}` : "{}";
  }
  return print(value, "", width);
}
