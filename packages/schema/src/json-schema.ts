import { z } from "zod";
import { documentSchema } from "./schema.js";
import type { Template } from "./template.js";

/** JSON Schema for the document format v1. */
export function toJSONSchema(): Record<string, unknown> {
  return z.toJSONSchema(documentSchema) as Record<string, unknown>;
}

/** JSON Schema for a template's input data schema. */
export function templateInputToJSONSchema<TInput>(
  template: Template<TInput>,
): Record<string, unknown> {
  return z.toJSONSchema(template.inputSchema) as Record<string, unknown>;
}

/** Precomputed JSON Schema for the document format v1. */
export const documentJsonSchema: Record<string, unknown> = toJSONSchema();
