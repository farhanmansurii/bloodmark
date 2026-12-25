import { z } from "zod";

/** A text that has to look like `pattern`. `words` say what fits, so a problem can read "Must be a number or a {{placeholder}}." */
const textLike = (pattern: RegExp, words: string) =>
  z.string({ error: words }).regex(pattern, { error: words, abort: true });

const placeholder = textLike(/\{\{[\s\S]+\}\}/, "a {{placeholder}}").meta({ id: "placeholder" });
const color = textLike(
  /^#([0-9a-fA-F]{3}|[0-9a-fA-F]{6}|[0-9a-fA-F]{8})$/,
  'a colour such as "#1d2126"',
).meta({ id: "color" });
const none = textLike(/^(none)?$/, '"none"');

/** An object that needs one key of each group. The first key is the one to use. */
function needs<T extends z.ZodType>(schema: T, ...groups: string[][]): T {
  const checked = groups.reduce<z.ZodType>(
    (out, keys) =>
      out.refine(
        (value) => keys.some((key) => (value as Record<string, unknown>)[key] !== undefined),
        {
          path: [keys[0]!],
          when: ({ value }) => typeof value === "object" && value !== null,
        },
      ),
    schema,
  );
  // Zod cannot write such a rule into the JSON Schema by itself.
  return checked.meta({
    allOf: groups.map((keys) => ({ anyOf: keys.map((key) => ({ required: [key] })) })),
  }) as T;
}

/** Values that are used more than once. A name can use the ones before it. */
const names = z
  .record(textLike(/^[A-Za-z_]\w*$/, "a name such as `my_size`"), z.unknown())
  .optional();

/** A page has no `type`. This tells it from a `repeat` and an `if` in the same list. */
const noType = z.undefined();
noType._zod.toJSONSchema = () => ({ not: {} });

export type Element = { type: string; [key: string]: unknown };

/** Both kinds have the same elements, but only a template has placeholders, formulas, `repeat` and `if`. */
function sheets(kind: "template" | "document") {
  const isTemplate = kind === "template";
  /** In a template, a placeholder can stand for any value. */
  const value = (schema: z.ZodType): z.ZodType =>
    isTemplate ? z.union([schema, placeholder]) : schema;
  /** A part that is used often gets a name, which keeps the JSON Schema short. */
  const named = (name: string, schema: z.ZodType) => schema.meta({ id: kind + name });
  const oneOf = (...words: [string, ...string[]]) => value(z.enum(words)).optional();

  const number = isTemplate ? named("Number", value(z.number())) : z.number();
  const points = number.optional();
  const above0 = value(z.number().positive()).optional();
  const text = z.string().optional();
  const flag = value(z.boolean()).optional();
  const ink = value(color).optional();
  const tint = value(z.union([color, none])).optional();
  const align = oneOf("left", "center", "right");
  const wordAlign = oneOf("left", "center", "right", "justify", "justify_all");
  const rule = oneOf("nonzero", "evenodd");
  const pair = value(z.tuple([number, number]));
  const elements = z.array(
    named(
      "Element",
      z.lazy(() => element),
    ),
  );
  const oldName = (name: string, schema: z.ZodType = points) =>
    schema.describe(`Old name of \`${name}\`.`);

  const stops = z
    .array(z.strictObject({ offset: number.describe("From 0 to 1."), color: value(color) }))
    .min(2);
  const linear = z.strictObject({
    type: z.literal("linear").optional(),
    x1: points,
    y1: points,
    x2: points,
    y2: points,
    stops,
  });
  const radial = z.strictObject({
    type: z.literal("radial"),
    cx: points,
    cy: points,
    r: points,
    fx: points,
    fy: points,
    stops,
  });
  const paint = named(
    "Paint",
    value(z.union([color, none, z.discriminatedUnion("type", [linear, radial])])),
  ).optional();

  const place = {
    x: number.describe("Points from the left edge of the page."),
    y: number.describe("Points from the top edge of the page."),
  };
  const width = { w: points.describe("Width in points."), width: oldName("w") };
  const box = { ...place, ...width, h: points.describe("Height in points."), height: oldName("h") };
  const sides = [
    ["w", "width"],
    ["h", "height"],
  ];
  const svgPath = z.string().describe("An SVG path, in points on the page.");

  const transform = z.strictObject({
    rotate: points.describe("Degrees, clockwise."),
    scale: value(z.union([z.number(), z.tuple([number, number])])).optional(),
    scale_x: points.describe("Only when the width scales by another factor."),
    scale_y: points,
    translate: pair.optional().describe("Moves by [x, y] points."),
    translate_x: points,
    translate_y: points,
    origin_x: points.describe("Turns and scales around this. Default: the element's `x`."),
    origin_y: points.describe("Default: the element's `y`."),
  });
  const matrix = z.array(number).length(6);
  const clip = z.discriminatedUnion("type", [
    needs(
      z
        .strictObject({ type: z.literal("rect"), ...box, radius: points })
        .partial({ x: true, y: true }),
      ...sides,
    ),
    needs(
      z.strictObject({ type: z.enum(["ellipse", "circle"]), ...box }).partial({ x: true, y: true }),
      ...sides,
    ),
    z.strictObject({ type: z.literal("path").optional(), d: svgPath }),
  ]);
  const notes = {
    name: text.describe("For programs: a name for a list. It never prints."),
    meta: z.unknown().optional().describe("For programs: any JSON of your own. It never prints."),
  };
  const common = {
    id: text.describe("Your name for it. Problems and `{{tables.id.Total}}` use it."),
    ...notes,
    hidden: flag.describe("Leaves the element out."),
    ...(isTemplate && { style: text.describe("A name in `styles`. Keys written here win.") }),
    opacity: points.describe("From 0 to 1."),
    fill_opacity: points,
    stroke_opacity: points,
    transform: named("Transform", value(z.union([transform, matrix]))).optional(),
    matrix: value(matrix).optional().describe("A transform as six numbers."),
    clip: named("Clip", value(z.union([svgPath, clip])))
      .optional()
      .describe("Shows only what is inside this shape."),
    clip_rule: rule,
    locked: flag.describe("For the editor: cannot be changed."),
    selectable: flag.describe("For the editor."),
    keep_inside: oneOf("page", "parent").describe("For the editor: cannot be moved out of it."),
    min_w: above0,
    min_h: above0,
    max_w: above0,
    max_h: above0,
  };
  const cap = oneOf("butt", "round", "square");
  const join = oneOf("miter", "round", "bevel");
  const outline = {
    ...common,
    stroke: paint,
    stroke_width: points.describe("Points. Default 1."),
    dash: value(z.array(number))
      .optional()
      .describe("Lengths of line and gap in points, such as [4, 3]."),
    dash_offset: points,
    line_cap: cap,
    line_join: join,
    stroke_linecap: oldName("line_cap", cap),
    stroke_linejoin: oldName("line_join", join),
  };
  const shape = { ...outline, fill: paint, fill_rule: rule };
  const tip = oneOf("arrow", "triangle", "dot", "bar");
  const ends = { start: tip.describe("What stands on this end of the line."), end: tip };

  const lineHeight = points.describe("Up to 4 a factor of the size, above 4 points.");
  const words = {
    bold: flag,
    italic: flag,
    underline: flag,
    strike: flag.describe("A line through the words."),
    highlight: value(z.union([color, z.literal("none")]))
      .optional()
      .describe("A colour behind the words."),
    position: oneOf("super", "sub").describe("Small letters, raised or lowered."),
    letter_spacing: points.describe("Points between the letters, also below 0."),
  };
  const look = {
    ...words,
    color: ink,
    size: above0,
    font_size: oldName("size", above0),
    font: text,
    link: text.describe("A web address."),
    href: oldName("link", text),
  };
  const run = z.discriminatedUnion("type", [
    z.strictObject({ type: z.literal("text").optional(), text: z.string(), ...look }),
    z.strictObject({
      type: z.literal("mention"),
      kind: z.string().describe("`person`, `field` or your own word."),
      id: z.string().describe("With the kind `field`, a name in the data."),
      label: isTemplate
        ? text.describe("The printed words. A `field` takes them from the data.")
        : z.string().describe("The words that are printed."),
      ...(isTemplate && {
        data: z
          .record(z.string(), z.unknown())
          .optional()
          .describe("Only `url` is used, as the link."),
      }),
      ...look,
    }),
    z
      .strictObject({ type: z.enum(["page", "pages"]), ...look })
      .describe("Prints the number of the page, or how many there are."),
  ]);
  const paragraph = z.strictObject({
    runs: z.array(run).optional(),
    text: text.describe("Plain words, in place of `runs`."),
    align: wordAlign,
    line_height: lineHeight,
    space_before: points.describe("Points above it."),
    space_after: points.describe("Points below it."),
    list: oneOf("none", "bullet", "number", "numbered", "check").describe(
      "`check` prints a small box.",
    ),
    level: value(z.literal([1, 2, 3]))
      .optional()
      .describe("For a list inside a list."),
    checked: flag.describe("Ticks the box of a `check`."),
    quote: flag.describe("Moves the words in and puts a bar on their left."),
  });

  const format = z.enum(["inr", "number", "percent"]).optional();
  const formula = oldName("value", text);
  const cells = {
    fill: tint.describe("The ground of the cells."),
    color: ink.describe("Of the words."),
    bold: flag,
    italic: flag,
  };
  const cell = z.union([
    z.string(),
    z.strictObject({
      text: text.describe("The words in the cell."),
      runs: z.array(run).optional().describe("Mixed words, in place of `text`."),
      ...cells,
      align,
      span: value(z.number().int().min(1)).optional().describe("Columns that it covers."),
      formula: text.describe("How the editor made `text`, such as `B2*C2`. It never prints."),
    }),
  ]);
  const line = {
    ...cells,
    cells: z
      .array(cell)
      .optional()
      .describe("One for each column, in place of the label and its value."),
  };
  const table = isTemplate
    ? {
        columns: needs(
          z.strictObject({
            key: text.describe("The field of the row to show."),
            label: text.describe("The words in the header."),
            value: text.describe("A formula in place of `key`, such as `qty * rate`."),
            formula,
            format,
            width: points.describe("Points. Without it, columns share the space left."),
            align,
            ...cells,
          }),
          ["key", "label", "value", "formula"],
        ),
        rows: z
          .union([
            z.array(z.record(z.string(), z.unknown())),
            z.array(z.array(cell)),
            z.string().min(1),
          ])
          .describe("A list in the data: `{{lines}}`. Or the rows themselves, also cell by cell."),
        footer: needs(
          z.strictObject({
            label: text,
            key: text.describe("A short name for other formulas."),
            value: text.describe("A formula, such as `sum(Amount)`."),
            formula,
            format,
            ...line,
          }),
          ["label", "cells"],
          ["value", "formula", "cells"],
        ),
      }
    : {
        columns: z.strictObject({ label: text, width: points, align, ...cells }),
        rows: z.array(z.array(cell)).describe("The words in each cell, or an object with a look."),
        footer: needs(
          z.strictObject({ label: text, text, ...line }),
          ["label", "cells"],
          ["text", "cells"],
        ),
      };

  const code = {
    quiet: value(z.number().min(0))
      .optional()
      .describe("Empty edge, in modules (the smallest squares). Default 0."),
    color: paint.describe("Of the dots or bars. Default black."),
    fill: paint.describe("The ground behind it."),
  };

  const padding = value(z.union([z.number(), z.array(number).length(4)]))
    .optional()
    .describe("Inside that box: one number, or [top, right, bottom, left].");
  const sources = ["src", "asset", "path", "data", "base64"];
  const contents = ["text", "paragraphs", "string", ...(isTemplate ? ["markdown"] : [])];
  const printed = [
    needs(
      z.strictObject({
        type: z.literal("rect"),
        ...shape,
        ...box,
        radius: points.describe("Of all corners, in points."),
        corner_radius: oldName("radius"),
        radii: value(z.array(number).length(4))
          .optional()
          .describe("Top left, top right, bottom right, bottom left."),
      }),
      ...sides,
    ),
    needs(z.strictObject({ type: z.enum(["ellipse", "circle"]), ...shape, ...box }), ...sides),
    z.strictObject({
      type: z.literal("line"),
      ...outline,
      x1: points,
      y1: points,
      x2: number,
      y2: number,
      x: oldName("x1"),
      y: oldName("y1"),
      ...ends,
    }),
    z.strictObject({ type: z.literal("path"), ...shape, d: svgPath, ...ends }),
    z.strictObject({
      type: z.literal("polygon"),
      ...shape,
      points: value(z.array(pair).min(1)).describe("The corners as [x, y]."),
    }),
    z.strictObject({
      type: z.literal("star"),
      ...shape,
      cx: number,
      cy: number,
      r: points.describe("From the middle to the outer points. Default 20."),
      r2: points.describe("From the middle to the inner points."),
      points: value(z.number().min(3).max(1000)).optional().describe("Default 5."),
    }),
    needs(
      z.strictObject({
        type: z.literal("image"),
        ...common,
        ...box,
        src: text.describe("A file name, a name in `assets` or a `data:` URI."),
        asset: oldName("src", text),
        path: oldName("src", text),
        data: text.describe("The file itself in base64. Better in `assets`."),
        base64: oldName("data", text),
        fit: oneOf("fill", "contain", "cover", "none").describe(
          "`fill` stretches, `contain` shows all, `cover` cuts.",
        ),
        focus: pair.optional().describe("What `cover` keeps. [0.5, 0.5] is the middle."),
        crop: value(z.strictObject({ x: points, y: points, w: number, h: number }))
          .optional()
          .describe("The part to use, in pixels of the picture."),
      }),
      ...sides,
      sources,
    ),
    needs(
      z.strictObject({
        type: z.literal("text"),
        ...common,
        ...place,
        text: text.describe("`\\n` starts a new line."),
        string: oldName("text", text),
        paragraphs: value(z.array(paragraph))
          .optional()
          .describe("Mixed text, in place of `text`."),
        ...(isTemplate && {
          markdown: text.describe(
            "Text with marks: **bold**, *italic*, [words](https://...), # heading, - list, 1. list",
          ),
          shrink: flag.describe(
            "`true` makes the letters smaller until every line fits `max_width`.",
          ),
        }),
        font: text.describe("A built-in font or a `name` in `font_files`."),
        font_size: above0.describe("Points. Default 12."),
        size: oldName("font_size", above0),
        color: ink,
        ...words,
        max_width: points.describe("Wraps at this width. Without it, one line."),
        width: oldName("max_width"),
        align: wordAlign.describe("Inside `max_width`. `justify` fills each line, `justify_all` also the last one."),
        line_height: lineHeight,
        wrap: flag.describe("`false` keeps it on one line."),
        auto_grow: flag.describe("For the editor: gets wider while someone types."),
        fill: paint.describe("A box behind the words that grows with them."),
        stroke: paint.describe("The line around that box."),
        stroke_width: points,
        radius: points.describe("Of the corners of that box."),
        padding,
      }),
      contents,
    ),
    z.strictObject({
      type: z.literal("qr"),
      ...common,
      ...place,
      w: number.describe("Width in points."),
      h: points.describe("Only for a box that is no square. The code stays one."),
      text: z.string().describe("What a phone finds in it, such as a web address."),
      level: oneOf("L", "M", "Q", "H").describe(
        "How much damage it survives, from little to much. Default `M`.",
      ),
      ...code,
    }),
    z.strictObject({
      type: z.literal("barcode"),
      ...common,
      ...place,
      w: number.describe("Width in points."),
      h: number.describe("Height in points."),
      text: z.string().describe("What a scanner finds in it."),
      kind: oneOf("code128", "ean13", "ean8").describe("Default `code128`."),
      label: flag.describe("`true` prints the text below the bars."),
      ...code,
    }),
    z.strictObject({ type: z.enum(["group", "g"]), ...common, elements: elements.optional() }),
    needs(
      z.strictObject({
        type: z.literal("table"),
        ...common,
        ...place,
        ...width,
        ...(!isTemplate && {
          h: points.describe("Height in points."),
          first_row: z
            .number()
            .int()
            .min(1)
            .optional()
            .describe("Its first row, when the table began on a page before."),
        }),
        columns: z.array(table.columns).min(1),
        rows: table.rows,
        footer: z.array(table.footer).optional().describe("Lines after the last row."),
        font: text,
        bold_font: text.describe("For the header and bold lines."),
        font_size: above0.describe("Points. Default 9."),
        color: ink,
        header: flag.describe("`false` prints no header."),
        header_repeat: flag.describe("`false` prints it on the first page only."),
        header_height: points.describe("The least height. Default 22."),
        header_fill: paint,
        header_color: ink,
        row_height: points.describe("The least height. Default 18."),
        rule_color: paint.describe("The lines between the rows, or `none`."),
        border: flag.describe("`false` removes the frame."),
        radius: points.describe("Round corners of the frame."),
        stripe: tint.describe("A colour for every second row."),
        column_rules: tint.describe("The lines between the columns. None without the key."),
        cell_padding: points.describe("Space left and right in a cell. Default 4."),
        footer_align: oneOf("left", "right").describe("`right` puts the label next to the amount."),
      }),
      ["w", "width"],
    ),
  ] as const;

  const seriesName = text.describe("Its name. Printed when there are two or more.");
  const series = isTemplate
    ? needs(
        z.strictObject({
          value: text.describe("A formula for each row: `trips`. `null` leaves a gap."),
          formula,
          label: seriesName,
          format,
          color: text.describe("A colour or a placeholder. The first four have one."),
        }),
        ["value", "formula"],
      )
    : z.strictObject({
        values: z
          .array(z.number().nullable())
          .describe("A number for each of the `names`. `null` leaves a gap."),
        label: seriesName,
        format,
        color: ink.describe("The first four series have one of their own."),
        colors: z
          .array(color.nullable())
          .optional()
          .describe("For single values. `null` is the colour of the series."),
      });
  const graph = z.strictObject({
    type: z.literal("graph"),
    ...common,
    kind: oneOf("bar", "hbar", "line").describe("`hbar` draws lying bars. Default `bar`."),
    ...place,
    w: number.describe("Width of the whole graph with its words, in points."),
    h: number.describe("Height of the whole graph with its words, in points."),
    ...(isTemplate
      ? {
          rows: z
            .union([z.array(z.unknown()), z.string().min(1)])
            .describe("A list in the data: `{{months}}`. Plain numbers work too."),
          label: text.describe("The name of each row, such as `{{name}}`."),
        }
      : { names: z.array(z.string()).optional().describe("A name for each value.") }),
    series: z.array(series).min(1).describe("What to draw: one for each colour."),
    min: points.describe("The scale goes down to this number, or further."),
    max: points.describe("The scale goes up to this number, or further."),
    font: text.describe("Of all words. Default Helvetica."),
    font_size: above0.describe("Of all words, in points. Default 8."),
    color: ink.describe("Of all words. Default #4b5563."),
  });
  const repeat = z.strictObject({
    type: z.literal("repeat"),
    id: text,
    each: z
      .union([z.string().min(1), z.array(z.unknown())])
      .describe("A list in the data, such as `rooms`."),
    as: text.describe("Your name for one item. Default `item`."),
    let: names.describe("Names for values, worked out for each item."),
    elements,
  });
  const when = z.strictObject({
    type: z.literal("if"),
    id: text,
    when: z
      .union([z.string(), z.boolean(), z.number(), z.null()])
      .describe("Such as `order.note ?? false`."),
    elements,
  });
  const stack = {
    id: text,
    style: text.describe("A name in `styles`. Keys written here win."),
    x: points.describe("Default: the left margin of the page."),
    y: points.describe("Default: the top margin of the page."),
    w: points.describe("Default: all the room between the margins."),
    gap: points.describe("Points between two elements."),
    fill: paint.describe("A box behind all of it."),
    stroke: paint.describe("The line around that box."),
    stroke_width: points,
    radius: points.describe("Of the corners of that box."),
    padding,
    elements: z.array(
      named(
        "InStack",
        z.lazy(() => inStack),
      ),
    ),
  };
  const stacks = [
    z.strictObject({ type: z.literal("stack"), ...stack, align }),
    z.strictObject({ type: z.literal("row"), ...stack, align: oneOf("top", "middle", "bottom") }),
  ] as const;
  const element = z.discriminatedUnion(
    "type",
    isTemplate ? [...printed, graph, ...stacks, repeat, when] : [...printed, graph],
  ) as z.ZodType<Element>;

  /** The same element in a stack or a row, which give it a place and a width. */
  const placed = (schema: z.ZodObject) => {
    const shape: Record<string, z.ZodType> = {
      ...(schema.shape as Record<string, z.ZodType>),
      new_page: flag.describe("`true` starts a new page with it."),
      with_next: flag.describe("`true` keeps it on the page of the element after it."),
      keep: flag.describe("`true` does not divide it between two pages."),
    };
    for (const key of ["x", "y", "w", "x2", "y2", "cx", "cy"])
      if (shape[key]) shape[key] = shape[key].optional();
    // A new object has lost the rules of `needs`. The ones that are not about its place come back.
    const has = (key: string) => key in shape;
    const rules = [
      ...(has("corner_radius") ? [["h", "height"]] : []),
      ...(has("src") ? [sources] : []),
      ...(has("markdown") ? [contents] : []),
    ];
    return needs(z.strictObject(shape), ...rules);
  };
  const inStack: z.ZodType = z.lazy(() =>
    z.discriminatedUnion("type", [
      ...([...printed, graph, ...stacks] as unknown as z.ZodObject[]).map(placed),
      repeat.extend({ elements: stack.elements }),
      when.extend({ elements: stack.elements }),
    ] as unknown as Parameters<typeof z.discriminatedUnion>[1]),
  );

  const side = value(z.number().min(36).max(5000));
  const page = z.strictObject({
    ...(isTemplate && { type: noType.optional() }),
    id: text,
    ...notes,
    size: value(
      z.union([z.enum(["A3", "A4", "a4", "A5", "A6", "Letter", "Legal"]), z.tuple([side, side])]),
    )
      .optional()
      .describe("A name, or [width, height]. A4 is 595.28 by 841.89 points."),
    landscape: flag.describe("Turns the page."),
    fill: paint.describe("The paper."),
    plain: flag.describe("Prints this page without `every_page`."),
    number: value(z.number().int().min(1).max(1000000))
      .optional()
      .describe("What `{{page}}` prints here. The pages after it count on."),
    margins: value(
      z.union([
        z.number(),
        z.strictObject({ top: points, right: points, bottom: points, left: points }),
      ]),
    )
      .optional()
      .describe("A long table stays inside them. Nothing else does."),
    elements: elements.describe("A later one is painted on top."),
    locked_regions: value(z.array(z.strictObject({ x: number, y: number, w: number, h: number })))
      .optional()
      .describe("For the editor: nothing can be moved into these."),
  });
  /** In a template, a `repeat` or an `if` can stand around pages, also in each other. */
  const sheet = z.lazy(() =>
    z.discriminatedUnion("type", [
      page,
      repeat.omit({ elements: true }).extend({ pages }),
      when.omit({ elements: true }).extend({ pages }),
    ]),
  );
  const pages: z.ZodType = isTemplate
    ? named("Pages", z.array(sheet).min(1))
    : z.array(page).min(1);
  return {
    pages,
    every_page: z
      .strictObject({ elements })
      .optional()
      .describe("Prints on every page, below the elements of the page."),
  };
}

const file = {
  src: z.string().optional().describe("A file name, a name in `assets` or a `data:` URI."),
  data: z.string().optional().describe("The file itself, as a `data:` URI."),
};
const root = {
  $schema: z.string().optional().describe("Where this JSON Schema is, for your editor."),
  version: z.literal(1),
  dpi: z
    .number()
    .min(1)
    .max(2400)
    .optional()
    .describe("How sharp photos are in the PDF. Default 200."),
  font_files: z
    .array(
      needs(
        z.strictObject({
          name: z.string().min(1).describe("Texts use this name in `font`."),
          ...file,
        }),
        ["src", "data"],
      ),
    )
    .optional(),
};

/** A design with placeholders. */
export const templateSchema = z.strictObject({
  ...root,
  kind: z.literal("template").optional(),
  styles: z
    .record(z.string(), z.record(z.string(), z.unknown()))
    .optional()
    .describe("Shared text keys by name."),
  fonts: z.record(z.string(), z.string()).optional().describe("Your own names for fonts."),
  let: names.describe("Names for values that are used more than once."),
  assets: z
    .record(z.string(), needs(z.strictObject(file), ["data", "src"]))
    .optional()
    .describe("Files by name, for `src`."),
  ...sheets("template"),
});

/** A filled template. It holds only what is printed. */
export const documentSchema = z.strictObject({
  ...root,
  kind: z.literal("document"),
  assets: z
    .record(
      z.string(),
      z.strictObject({ data: z.string().describe("The file itself, as a `data:` URI.") }),
    )
    .optional()
    .describe("Files by name, for `src`."),
  ...sheets("document"),
});

/** The whole format, version 1. A file without `kind` is a template. */
export const formatSchema = z.discriminatedUnion("kind", [templateSchema, documentSchema]);

export type Template = z.infer<typeof templateSchema>;
export type Document = z.infer<typeof documentSchema>;
