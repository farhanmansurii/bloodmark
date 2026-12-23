import { z } from "zod";
import { validateDocument } from "./parse.js";
import type { Document } from "./schema.js";

export interface Template<TInput> {
  readonly inputSchema: z.ZodType<TInput>;
  readonly document: Document;
  parse(data: unknown): TInput;
  safeParse(data: unknown): z.ZodSafeParseResult<TInput>;
  toJSONSchema(): Record<string, unknown>;
}

export interface TemplateConfig<S extends z.ZodType> {
  input: S;
  document: unknown;
}

/**
 * Define a reusable document template:
 * - validates the document once, at definition time;
 * - parses template input data against the Zod schema;
 * - exposes JSON Schema for both the input schema and the document format.
 */
export function defineTemplate<S extends z.ZodType>(
  config: TemplateConfig<S>,
): Template<z.infer<S>> {
  const inputSchema = config.input as z.ZodType<z.infer<S>>;
  const document = validateDocument(config.document);

  return {
    inputSchema,
    document,
    parse(data: unknown): z.infer<S> {
      return inputSchema.parse(data);
    },
    safeParse(data: unknown) {
      return inputSchema.safeParse(data);
    },
    toJSONSchema(): Record<string, unknown> {
      return z.toJSONSchema(inputSchema) as Record<string, unknown>;
    },
  };
}
