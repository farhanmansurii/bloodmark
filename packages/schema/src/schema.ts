import { z } from "zod";

/** A string that contains at least one `{{expression}}`. */
export const templateStringSchema = z
  .string()
  .regex(/\{\{[\s\S]+\}\}/, "must contain a {{...}} expression");

export type TemplateString = z.infer<typeof templateStringSchema>;

/** A literal value, or a string that carries a template expression. */
export function templatable<T extends z.ZodType>(schema: T) {
  return z.union([schema, templateStringSchema]);
}

const colorSchema = z.string().regex(/^#([0-9a-fA-F]{3}|[0-9a-fA-F]{6})$|^none$/);
const numberOrTemplate = templatable(z.number());

export const alignSchema = z.enum(["left", "center", "right"]);
export type Align = z.infer<typeof alignSchema>;

const stopSchema = z.strictObject({
  offset: z.number(),
  color: colorSchema,
});

const gradientSchema = z.strictObject({
  type: z.enum(["linear", "radial"]),
  x1: z.number().optional(),
  y1: z.number().optional(),
  x2: z.number().optional(),
  y2: z.number().optional(),
  cx: z.number().optional(),
  cy: z.number().optional(),
  r: z.number().optional(),
  fx: z.number().optional(),
  fy: z.number().optional(),
  stops: z.array(stopSchema).min(2),
});

export const paintSchema = z.union([colorSchema, gradientSchema, templateStringSchema]);

const clipSchema = z.strictObject({
  type: z.enum(["rect", "ellipse", "path"]).optional(),
  x: z.number().optional(),
  y: z.number().optional(),
  w: z.number().optional(),
  h: z.number().optional(),
  radius: z.number().optional(),
  d: z.string().optional(),
});

const transformSchema = z.strictObject({
  rotate: z.number().optional(),
  origin_x: z.number().optional(),
  origin_y: z.number().optional(),
  translate_x: z.number().optional(),
  translate_y: z.number().optional(),
  scale_x: z.number().optional(),
  scale_y: z.number().optional(),
});

const common = {
  id: z.string().optional(),
  style: z.union([z.string(), z.record(z.string(), z.unknown())]).optional(),
  opacity: numberOrTemplate.optional(),
  fill_opacity: z.number().optional(),
  stroke_opacity: z.number().optional(),
  transform: transformSchema.optional(),
  matrix: z.tuple([z.number(), z.number(), z.number(), z.number(), z.number(), z.number()]).optional(),
  clip: z.union([clipSchema, z.array(clipSchema)]).optional(),
  fill: paintSchema.optional(),
  stroke: z.union([colorSchema, templateStringSchema]).optional(),
  stroke_width: z.number().optional(),
  dash: z.array(z.number()).optional(),
  line_cap: z.enum(["butt", "round", "square"]).optional(),
  locked: z.boolean().optional(),
  selectable: z.boolean().optional(),
  min_w: z.number().positive().optional(),
  min_h: z.number().positive().optional(),
  max_w: z.number().positive().optional(),
  max_h: z.number().positive().optional(),
  keep_inside: z.enum(["page", "parent"]).optional(),
};

const mentionRunSchema = z.strictObject({
  type: z.literal("mention"),
  kind: z.string().min(1),
  id: z.string().min(1),
  label: z.string(),
  data: z.record(z.string(), z.unknown()).optional(),
  link: z.string().optional(),
  bold: z.boolean().optional(),
  italic: z.boolean().optional(),
  underline: z.boolean().optional(),
  color: colorSchema.optional(),
  size: z.number().optional(),
  font: z.string().optional(),
});

const textRunSchema = z.strictObject({
  type: z.literal("text").optional(),
  text: z.string(),
  bold: z.boolean().optional(),
  italic: z.boolean().optional(),
  underline: z.boolean().optional(),
  color: colorSchema.optional(),
  size: z.number().optional(),
  font: z.string().optional(),
  link: z.string().optional(),
});

const runSchema = z.union([mentionRunSchema, textRunSchema]);

const paragraphSchema = z.strictObject({
  align: alignSchema.optional(),
  line_height: z.number().optional(),
  list: z.enum(["bullet", "number", "numbered"]).optional(),
  runs: z.array(runSchema),
});

const columnSchema = z.strictObject({
  key: z.string().optional(),
  label: z.string().min(1),
  value: z.string().optional(),
  formula: z.string().optional(),
  format: z.string().optional(),
  width: z.number().positive().optional(),
  align: alignSchema.optional(),
});

const footerSchema = z.strictObject({
  key: z.string().optional(),
  label: z.string().min(1),
  value: z.string().optional(),
  formula: z.string().optional(),
  format: z.string().optional(),
  bold: z.boolean().optional(),
});

type ElementInput = Record<string, unknown>;

export const elementSchema: z.ZodType<ElementInput> = z.lazy(() =>
  z.discriminatedUnion("type", [
    z.strictObject({
      ...common,
      type: z.literal("rect"),
      x: numberOrTemplate,
      y: numberOrTemplate,
      w: numberOrTemplate.optional(),
      width: numberOrTemplate.optional(),
      h: numberOrTemplate.optional(),
      height: numberOrTemplate.optional(),
      radius: z.number().optional(),
      radii: z.array(z.number()).optional(),
    }),
    z.strictObject({
      ...common,
      type: z.enum(["ellipse", "circle"]),
      x: numberOrTemplate,
      y: numberOrTemplate,
      w: numberOrTemplate.optional(),
      width: numberOrTemplate.optional(),
      h: numberOrTemplate.optional(),
      height: numberOrTemplate.optional(),
    }),
    z.strictObject({
      ...common,
      type: z.literal("line"),
      x: numberOrTemplate.optional(),
      y: numberOrTemplate.optional(),
      x1: numberOrTemplate.optional(),
      y1: numberOrTemplate.optional(),
      x2: numberOrTemplate,
      y2: numberOrTemplate,
    }),
    z.strictObject({
      ...common,
      type: z.literal("path"),
      d: z.string().min(1),
    }),
    z.strictObject({
      ...common,
      type: z.literal("polygon"),
      points: z.array(z.union([z.tuple([z.number(), z.number()]), z.number()])),
    }),
    z.strictObject({
      ...common,
      type: z.literal("star"),
      cx: numberOrTemplate,
      cy: numberOrTemplate,
      r: numberOrTemplate,
      r2: numberOrTemplate.optional(),
      points: z.number().optional(),
    }),
    z.strictObject({
      ...common,
      type: z.literal("image"),
      x: numberOrTemplate,
      y: numberOrTemplate,
      w: numberOrTemplate.optional(),
      width: numberOrTemplate.optional(),
      h: numberOrTemplate.optional(),
      height: numberOrTemplate.optional(),
      src: z.string().optional(),
      data: z.string().optional(),
      asset: z.string().optional(),
      fit: z.enum(["fill", "contain", "cover", "none"]).optional(),
      focus: z.tuple([z.number(), z.number()]).optional(),
    }),
    z.strictObject({
      ...common,
      type: z.literal("text"),
      x: numberOrTemplate,
      y: numberOrTemplate,
      text: templatable(z.string()).optional(),
      string: z.string().optional(),
      font: z.string().optional(),
      font_size: numberOrTemplate.optional(),
      size: numberOrTemplate.optional(),
      color: z.union([colorSchema, templateStringSchema]).optional(),
      max_width: numberOrTemplate.optional(),
      width: numberOrTemplate.optional(),
      line_height: z.number().optional(),
      align: alignSchema.optional(),
      wrap: z.boolean().optional(),
      auto_grow: z.boolean().optional(),
      paragraphs: z.array(paragraphSchema).optional(),
    }),
    z.strictObject({
      ...common,
      type: z.enum(["group", "g"]),
      elements: z.array(elementSchema).optional(),
    }),
    z.strictObject({
      ...common,
      type: z.literal("repeat"),
      each: z.string().min(1),
      as: z.string().optional(),
      elements: z.array(elementSchema),
    }),
    z.strictObject({
      ...common,
      type: z.literal("if"),
      when: z.union([z.string(), z.boolean(), z.number(), z.null()]),
      elements: z.array(elementSchema),
    }),
    z.strictObject({
      ...common,
      type: z.literal("table"),
      x: numberOrTemplate,
      y: numberOrTemplate,
      w: numberOrTemplate.optional(),
      width: numberOrTemplate.optional(),
      h: z.number().optional(),
      height: z.number().optional(),
      columns: z.array(columnSchema).min(1),
      rows: z.union([z.array(z.record(z.string(), z.unknown())), templateStringSchema]),
      footer: z.array(footerSchema).optional(),
      header: z.boolean().optional(),
      header_repeat: z.boolean().optional(),
      row_height: z.number().positive().optional(),
      header_height: z.number().positive().optional(),
      font_size: z.number().positive().optional(),
      computed_rows: z.array(z.array(z.string())).optional(),
      computed_footer: z
        .array(
          z.strictObject({
            label: z.string(),
            text: z.string(),
            bold: z.boolean(),
          }),
        )
        .optional(),
    }),
  ]),
);

export const pageSchema = z.strictObject({
  id: z.string().optional(),
  size: z.enum(["A4", "a4"]).optional(),
  margins: z
    .union([
      z.number(),
      z.strictObject({
        top: z.number().optional(),
        right: z.number().optional(),
        bottom: z.number().optional(),
        left: z.number().optional(),
      }),
    ])
    .optional(),
  elements: z.array(elementSchema),
  locked_regions: z
    .array(
      z.strictObject({
        x: z.number(),
        y: z.number(),
        w: z.number(),
        h: z.number(),
      }),
    )
    .optional(),
});

export const documentSchema = z.strictObject({
  version: z.literal(1).optional(),
  dpi: z.number().positive().optional(),
  styles: z.record(z.string(), z.record(z.string(), z.unknown())).optional(),
  fonts: z.record(z.string(), z.string()).optional(),
  assets: z
    .record(
      z.string(),
      z.strictObject({
        src: z.string().optional(),
        data: z.string().optional(),
      }),
    )
    .optional(),
  font_files: z
    .array(
      z.strictObject({
        name: z.string().min(1),
        src: z.string().optional(),
        data: z.string().optional(),
      }),
    )
    .optional(),
  pages: z.array(pageSchema).min(1),
});

export type Document = z.infer<typeof documentSchema>;
export type Page = z.infer<typeof pageSchema>;
export type Element = z.infer<typeof elementSchema>;
