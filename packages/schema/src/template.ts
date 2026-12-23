import { z } from "zod";
import { checkShape } from "./parse.js";
import type { Template } from "./schema.js";

export interface DefinedTemplate<TData> {
  readonly dataSchema: z.ZodType<TData>;
  readonly template: Template;
  parse(data: unknown): TData;
  safeParse(data: unknown): z.ZodSafeParseResult<TData>;
  toJSONSchema(): Record<string, unknown>;
}

export interface TemplateConfig<S extends z.ZodType> {
  data: S;
  template: unknown;
}

/** Joins a template with a Zod schema for its data. The template is checked once, here. */
export function defineTemplate<S extends z.ZodType>(
  config: TemplateConfig<S>,
): DefinedTemplate<z.infer<S>> {
  const dataSchema = config.data as z.ZodType<z.infer<S>>;
  const { ok, problems } = checkShape(config.template);
  if (!ok) {
    throw new Error(
      problems.map(({ path, message }) => (path ? `${path}: ${message}` : message)).join("\n"),
    );
  }
  return {
    dataSchema,
    template: config.template as Template,
    parse: (data) => dataSchema.parse(data),
    safeParse: (data) => dataSchema.safeParse(data),
    toJSONSchema: () => z.toJSONSchema(dataSchema) as Record<string, unknown>,
  };
}
