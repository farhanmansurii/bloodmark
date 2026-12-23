import {
  DocumentValidationError,
  issuesToFriendlyErrors,
  type FriendlyError,
} from "./errors.js";
import { documentSchema, type Document } from "./schema.js";

export type ParseDocumentResult =
  | { ok: true; document: Document }
  | { ok: false; errors: FriendlyError[] };

/** Validate a document without throwing. */
export function parseDocument(input: unknown): ParseDocumentResult {
  const result = documentSchema.safeParse(input);
  if (result.success) return { ok: true, document: result.data };
  return { ok: false, errors: issuesToFriendlyErrors(result.error.issues, input) };
}

/** Validate a document and return it, throwing `DocumentValidationError` on failure. */
export function validateDocument(input: unknown): Document {
  const result = parseDocument(input);
  if (!result.ok) throw new DocumentValidationError(result.errors);
  return result.document;
}
