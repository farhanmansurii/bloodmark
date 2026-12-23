import { z } from "zod";
import { formatSchema } from "./schema.js";

/** The format, version 1, as JSON Schema. */
export function toJSONSchema(): Record<string, unknown> {
  return {
    $schema: "https://json-schema.org/draft/2020-12/schema",
    $id: "https://example.local/document-v1.schema.json",
    title: "Bloodmark format, version 1",
    ...z.toJSONSchema(formatSchema),
  };
}
