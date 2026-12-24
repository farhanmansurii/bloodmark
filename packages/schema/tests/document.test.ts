import { readFileSync, readdirSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { z } from "zod";
import { checkShape, defineTemplate, toJSONSchema } from "../src/index.js";

const root = resolve(import.meta.dirname, "../../..");
const readJson = (path: string): unknown => JSON.parse(readFileSync(resolve(root, path), "utf8"));

const template = (...elements: unknown[]) => ({ version: 1, pages: [{ elements }] });
const document = (...elements: unknown[]) => ({
  version: 1,
  kind: "document",
  pages: [{ elements }],
});
const jsonSchema = z.fromJSONSchema(
  readJson("schema/document-v1.schema.json") as Parameters<typeof z.fromJSONSchema>[0],
);
const rect = { type: "rect", x: 0, y: 0, w: 10, h: 10 };
const columns = [{ label: "Item", width: 250, align: "left" }];
const printedTable = {
  type: "table",
  id: "lines",
  x: 36,
  y: 88,
  w: 523,
  h: 76,
  header: true,
  columns,
  rows: [["Hinge"]],
  footer: [{ label: "Total", text: "120", bold: true }],
};

type Node = Record<string, any>;
type Parts = Record<string, Set<string>>;
const words = (text = "") => text.match(/[\w$]+/g) ?? [];
/** Keys and parts that the engine does not know yet. It learns them one after the other. */
const soon: string[] =
  words(`name meta hidden start end space_before space_after level checked quote
  fill stroke stroke_width radius padding shrink let`);
/** What an element has in a stack. The engine has these keys in a list of their own. */
const flow = words(
  /const IN_STACK: str = "(.+)"/.exec(
    readFileSync(resolve(root, "engine/stack.blood"), "utf8"),
  )![1],
);
const soonParts = ["repeat_pages", "if_pages"];
const add = (parts: Parts, names: string[], keys: string[]) => {
  for (const name of names) for (const key of keys) (parts[name] ??= new Set()).add(key);
};

/** The keys of each part of a file, from the lists in the engine. */
function keysOfEngine(isTemplate: boolean): Parts {
  const source = readFileSync(resolve(root, "engine/template.blood"), "utf8").replaceAll("$$", "$");
  const parts: Parts = {};
  for (const list of ["keys_of", "own_keys", "is_key"]) {
    const arms = source.split(`fn ${list}(`)[1]!.split("\n}")[0]!;
    for (const [, names, only, keys] of arms.matchAll(/^ +("\w+".*?)( if template)? => (.+),$/gm)) {
      if (only && !isTemplate) {
        // The engine knows `markdown` in a document too, to say that it cannot stand there.
        for (const name of words(names)) for (const key of words(keys)) parts[name]?.delete(key);
        continue;
      }
      const [, yes, no] = /^if template \{ (.+) \} else \{ (.+) \}$/.exec(keys!) ?? [];
      const text = (isTemplate ? yes : no) ?? keys!;
      const shared = [...text.matchAll(/has_word\(([A-Z_]+), key\)/g)].flatMap(([, name]) =>
        words(new RegExp(`const ${name}: str = (.+)`).exec(source)?.[1]),
      );
      add(parts, words(names), text.startsWith('"') ? words(text) : shared);
    }
  }
  return parts;
}

/** What the engine calls the part that stands under a key. An element is called by its type. */
function partsUnder(key: string, types: string[]): string[] {
  const names: Record<string, string> = {
    ...{ columns: "column", stops: "stop", paragraphs: "paragraph" },
    ...{ locked_regions: "region", font_files: "font_file", assets: "asset" },
    ...{ rows: "cell", cells: "cell" },
  };
  if (key === "elements") return types;
  if (key === "pages") return types.map((type) => (type ? `${type}_pages` : "page"));
  if (/^(fill|stroke|header_fill|rule_color)$/.test(key))
    return [types.includes("radial") ? "radial" : "linear"];
  if (key === "clip")
    return [
      types.includes("rect")
        ? "clip_rect"
        : types.includes("ellipse")
          ? "clip_ellipse"
          : "clip_path",
    ];
  if (key === "runs")
    return [types.includes("mention") ? "mention" : types.includes("page") ? "page_run" : "run"];
  return [names[key] ?? key];
}

/** The same from the JSON Schema. */
function keysOfSchema(isTemplate: boolean): Parts {
  const { $defs, oneOf } = toJSONSchema() as Node;
  const parts: Parts = {};
  const seen = new Set<Node>();
  const visit = (at: Node, under: string): void => {
    const node: Node = at.$ref ? $defs[at.$ref.split("/").pop()] : at;
    if (seen.has(node)) return;
    seen.add(node);
    for (const inner of [node.anyOf, node.oneOf, node.items, node.additionalProperties].flat())
      if (inner) visit(inner, under);
    // A page says that it has no `type`.
    const fields = Object.entries<Node>(node.properties ?? {}).filter(([, inner]) => !inner.not);
    const type = node.properties?.type;
    add(
      parts,
      partsUnder(under, type?.enum ?? [type?.const]),
      fields.map(([key]) => key),
    );
    for (const [key, inner] of fields) visit(inner, key);
  };
  visit(oneOf[isTemplate ? 0 : 1], "file");
  return parts;
}

describe("the format, version 1", () => {
  it.each(["template", "document"])("has the same keys as the engine in a %s", (kind) => {
    const engine = keysOfEngine(kind === "template");
    for (const [part, all] of Object.entries(keysOfSchema(kind === "template"))) {
      if (!engine[part] && soonParts.includes(part)) continue;
      const keys = [...all].filter(
        (key) => engine[part]?.has(key) || ![...soon, ...flow].includes(key),
      );
      expect(keys.sort(), part).toEqual([...(engine[part] ?? [])].sort());
    }
  });

  it.each(
    readdirSync(resolve(root, "examples")).filter((name) =>
      /^[^.]+(\.template)?\.json$/.test(name),
    ),
  )("accepts examples/%s, and so does the JSON Schema", (name) => {
    const file = readJson(`examples/${name}`);
    expect(checkShape(file)).toEqual({ ok: true, problems: [] });
    expect(jsonSchema.safeParse(file).error).toBeUndefined();
  });

  it("accepts a placeholder for any value of a template, and none for a number of a document", () => {
    const element = {
      ...rect,
      x: "{{48 + index * 40}}",
      fill: "{{paid ? '#0a7d4f' : '#b3261e'}}",
      locked: "{{done ?? false}}",
    };
    expect(checkShape(template(element)).problems).toEqual([]);
    expect(
      checkShape(document(element))
        .problems.map((problem) => problem.path)
        .sort(),
    ).toEqual([
      "pages[0].elements[0].fill",
      "pages[0].elements[0].locked",
      "pages[0].elements[0].x",
    ]);
  });

  it("accepts the printed table only in a document", () => {
    expect(checkShape(document(printedTable)).problems).toEqual([]);
    expect(checkShape(template(printedTable)).ok).toBe(false);
  });

  it("accepts text with marks only in a template", () => {
    const text = { type: "text", x: 0, y: 0, markdown: "Dear {{name}}, **welcome**" };
    expect(checkShape(template(text)).problems).toEqual([]);
    expect(checkShape(document(text)).ok).toBe(false);
  });

  it("accepts a stack only in a template, and its elements need no place", () => {
    const row = { type: "row", align: "middle", elements: [{ type: "image", src: "a.png" }] };
    const list = { type: "repeat", each: "days", elements: [{ type: "text", text: "{{item}}" }] };
    const title = { type: "text", text: "Hi", with_next: true };
    const file = template({ type: "stack", gap: 9, elements: [title, list, row] });
    expect(checkShape(file).problems).toEqual([]);
    expect(jsonSchema.safeParse(file).error).toBeUndefined();
    expect(checkShape(template(title)).ok).toBe(false);
    expect(checkShape(template({ type: "stack", elements: [{ type: "text" }] })).ok).toBe(false);
    expect(checkShape(document({ type: "stack", elements: [] })).ok).toBe(false);
  });

  it("accepts pages from a list only in a template, also in each other", () => {
    const page = { size: "A4", elements: [] };
    const inner = { type: "if", when: "len(sheet) > 1", pages: [page] };
    const list = { type: "repeat", each: "chunk(people, 8)", as: "sheet", pages: [page, inner] };
    const names = { size: "{{min(90, 400 / len(name))}}", blue: "#0b44b5", list: [1, { a: 2 }] };
    const file = { version: 1, let: names, pages: [{ ...list, let: names }, page] };
    expect(checkShape(file).problems).toEqual([]);
    expect(jsonSchema.safeParse(file).error).toBeUndefined();
    expect(checkShape({ ...file, kind: "document" }).ok).toBe(false);
  });

  const graph = { type: "graph", x: 0, y: 0, w: 200, h: 90 };
  const formulas = { rows: "{{months}}", label: "{{name}}", series: [{ value: "trips" }] };
  const numbers = {
    names: ["Jan", "Feb"],
    series: [{ values: [3, null], color: "#2f6fed", colors: [null, "#d9622b"] }],
  };
  it("wants formulas in the graph of a template, and numbers in the graph of a document", () => {
    expect(checkShape(template({ ...graph, ...formulas })).problems).toEqual([]);
    expect(checkShape(document({ ...graph, ...numbers })).problems).toEqual([]);
    expect(checkShape(template({ ...graph, ...numbers })).ok).toBe(false);
    expect(checkShape(document({ ...graph, ...formulas })).ok).toBe(false);
  });

  it("accepts every look in both kinds, and refuses its wrong values", () => {
    const words = {
      ...{ bold: true, italic: true, underline: true, strike: true },
      ...{ highlight: "#fff3a3", position: "super", letter_spacing: -0.5 },
    };
    const box = { fill: "#f6f7f9", stroke: "#1d2126", radius: 4, padding: [4, 8, 4, 8] };
    const list = { list: "check", checked: true, level: 2, space_before: 4, align: "justify" };
    const good = {
      every_page: { elements: [{ ...rect, hidden: true, name: "Bar", meta: { a: [1] } }] },
      pages: [
        {
          size: [300, 200],
          fill: "#fffdf8",
          plain: true,
          elements: [
            { type: "text", x: 0, y: 0, text: "Hi", ...words, ...box },
            {
              type: "text",
              x: 0,
              y: 0,
              paragraphs: [
                { ...list, runs: [{ text: "m" }, { text: "2", ...words }] },
                { quote: true, runs: [{ type: "page", bold: true }, { type: "pages" }] },
              ],
            },
            { type: "line", x2: 9, y2: 9, start: "dot", end: "arrow" },
            { type: "qr", x: 0, y: 0, w: 60, text: "https://example.org", level: "H", quiet: 4 },
            { type: "barcode", x: 0, y: 0, w: 90, h: 40, text: "4006381333931", label: true },
          ],
        },
        { size: "Letter", landscape: true, elements: [] },
      ],
    };
    const wrong = [
      { size: [20, 200], elements: [] },
      { elements: [{ type: "line", x2: 9, y2: 9, end: "cross" }] },
      { elements: [{ type: "qr", x: 0, y: 0, w: 60 }] },
      { elements: [{ type: "barcode", x: 0, y: 0, w: 90, h: 40, text: "4", kind: "ean" }] },
      { elements: [{ type: "text", x: 0, y: 0, text: "Hi", padding: [4, 8] }] },
      { elements: [{ type: "text", x: 0, y: 0, paragraphs: [{ text: "Hi", level: 4 }] }] },
    ];
    for (const kind of ["template", "document"]) {
      expect(checkShape({ version: 1, kind, ...good }).problems).toEqual([]);
      for (const page of wrong)
        expect(checkShape({ version: 1, kind, pages: [page] }).ok, JSON.stringify(page)).toBe(
          false,
        );
    }
  });

  it("accepts a cell with a look in a document, and a look for each row in a template", () => {
    const cell = { text: "24.5", bold: true, fill: "#fdf1f0", align: "center" };
    const foot = { cells: [{ text: "Total", span: 2 }], italic: true, fill: "none" };
    const look = { stripe: "#f6f7f9", column_rules: "#d9dde3", radius: 4, footer: [foot] };
    const rows = [["A", cell], [{ runs: [{ text: "B" }], span: 2 }]];
    const two = [{ label: "A", fill: "#eeeeee" }, { label: "B" }];
    expect(checkShape(document({ ...printedTable, ...look, columns: two, rows })).problems).toEqual(
      [],
    );
    const byRow = { key: "km", color: "{{km > 40 ? '#b3261e' : '#1d2126'}}", bold: "{{km > 40}}" };
    const { h, ...rest } = printedTable;
    expect(
      checkShape(template({ ...rest, ...look, columns: [byRow], rows: "{{days}}" })).problems,
    ).toEqual([]);
    expect(checkShape(document({ ...printedTable, rows: [[{ span: 0 }]] })).ok).toBe(false);
    expect(checkShape(document({ ...printedTable, footer: [{ bold: true }] })).ok).toBe(false);
  });

  it.each([
    ["if", document({ type: "if", when: true, elements: [] })],
    ["raw rows", document({ ...printedTable, rows: [{ item: "Hinge" }] })],
    ["a formula", document({ ...printedTable, footer: [{ label: "Total", value: "sum(Item)" }] })],
    ["an asset without its data", { ...document(), assets: { logo: { src: "logo.png" } } }],
  ])("refuses %s in a document", (_, input) => {
    expect(checkShape(input).ok).toBe(false);
  });

  it("knows no styles and fonts in a document", () => {
    const { problems } = checkShape({ ...document(), styles: {}, fonts: {} });
    expect(problems.map(({ level, code, path }) => [level, code, path])).toEqual([
      ["warning", "unknown_key", "styles"],
      ["warning", "unknown_key", "fonts"],
    ]);
  });

  it.each([
    [
      "the engine draws",
      { ...rect, line_join: "round", dash_offset: 2, fill_rule: "evenodd", clip_rule: "evenodd" },
      true,
    ],
    [
      "a cropped image",
      { type: "image", x: 0, y: 0, w: 9, h: 9, src: "a.png", crop: { x: 0, y: 0, w: 8, h: 6 } },
      true,
    ],
    [
      "paragraphs in place of text",
      { type: "text", x: 0, y: 0, paragraphs: [{ runs: [{ text: "Pay by " }] }] },
      true,
    ],
    [
      "a mention that has no id in the data",
      {
        type: "text",
        x: 0,
        y: 0,
        paragraphs: [{ runs: [{ type: "mention", kind: "person", id: "", label: "Asha" }] }],
      },
      true,
    ],
    ["no text at all", { type: "text", x: 0, y: 0 }, false],
    ["a list of clips", { ...rect, clip: [{ type: "rect", x: 0, y: 0, w: 1, h: 1 }] }, false],
    ["flat polygon points", { type: "polygon", points: [0, 0, 40, 0, 20, 30] }, false],
  ])("agrees with the engine on %s", (_, element, ok) => {
    expect(checkShape(document(element)).ok).toBe(ok);
  });

  it.each([
    [{ version: 2, pages: [{ elements: [] }] }, "bad_version", "version", "This must be 1."],
    [
      { version: 1, kind: "letter", pages: [{ elements: [] }] },
      "wrong_kind",
      "kind",
      'This must be "template" or "document".',
    ],
    [{ version: 1 }, "missing_key", "", 'The key "pages" is missing.'],
    [
      template({ ...rect, x: "left" }),
      "bad_type",
      "pages[0].elements[0].x",
      "This must be a number or a {{placeholder}}.",
    ],
    [
      template({ ...rect, w: undefined }),
      "missing_key",
      "pages[0].elements[0]",
      'The key "w" is missing.',
    ],
    [
      document({ ...rect, fill: "blue" }),
      "bad_value",
      "pages[0].elements[0].fill",
      'This must be a colour such as "#1d2126", "none" or an object.',
    ],
    [
      document({ type: "repeat", each: "rooms", elements: [] }),
      "wrong_kind",
      "pages[0].elements[0].type",
      'A document cannot hold a "repeat".',
    ],
    [
      {
        version: 1,
        pages: [{ type: "repeat", each: "rooms", pages: [{ size: "A9", elements: [] }] }],
      },
      "bad_value",
      "pages[0].pages[0].size",
      'This must be "A3", "A4", "a4", "A5", "A6", "Letter", "Legal", a list or a {{placeholder}}.',
    ],
    [
      { version: 1, pages: [{ type: "reapet", each: "rooms", pages: [] }] },
      "bad_value",
      "pages[0].type",
      'This must be "repeat" or "if".',
    ],
    [
      { ...template(), let: { "my size": 9 } },
      "bad_value",
      "let.my size",
      "This must be a name such as `my_size`.",
    ],
    [
      document({ ...rect, line_cap: "flat" }),
      "bad_value",
      "pages[0].elements[0].line_cap",
      'This must be "butt", "round" or "square".',
    ],
  ])("reports an error in %j", (input, code, path, message) => {
    expect(checkShape(input)).toEqual({
      ok: false,
      problems: [{ level: "error", code, in: "template", path, message }],
    });
  });

  it("warns about an unknown key, and still finds what is missing", () => {
    expect(checkShape(template({ ...rect, glow: true })).ok).toBe(true);
    const { problems } = checkShape(template({ type: "rect", x: 0, y: 0, h: 10, glow: true }));
    expect(problems.map(({ level, path }) => [level, path])).toEqual([
      ["warning", "pages[0].elements[0].glow"],
      ["error", "pages[0].elements[0]"],
    ]);
  });

  it("has the same JSON Schema in schema/document-v1.schema.json", () => {
    expect(readJson("schema/document-v1.schema.json"), "run `npm run schema`").toEqual(
      toJSONSchema(),
    );
  });

  it("joins a template with a schema for its data", () => {
    const letter = defineTemplate({
      data: z.object({ date: z.string() }),
      template: readJson("examples/letter.template.json"),
    });
    expect(letter.parse({ date: "1 May" })).toEqual({ date: "1 May" });
    expect(letter.toJSONSchema().type).toBe("object");
    expect(() => defineTemplate({ data: z.object({}), template: { version: 1 } })).toThrow(
      'The key "pages" is missing.',
    );
  });
});
