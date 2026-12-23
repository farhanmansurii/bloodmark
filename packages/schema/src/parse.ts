import { problemsOf, type Problem } from "./errors.js";
import { formatSchema } from "./schema.js";

/** The engine reads `null` like a key that is not there, and filling can leave one. */
function withoutNull(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(withoutNull);
  if (typeof value !== "object" || value === null) return value;
  return Object.fromEntries(
    Object.entries(value)
      .filter(([, inner]) => inner !== null)
      .map(([key, inner]) => [key, withoutNull(inner)]),
  );
}

/**
 * Lists what is wrong with the keys and values of a template or a document.
 * It does not look at the data, the files or the page. The check of the engine does.
 */
export function checkShape(input: unknown): { ok: boolean; problems: Problem[] } {
  const file = withoutNull(input);
  const result = formatSchema.safeParse(file);
  const problems = result.success ? [] : problemsOf(result.error.issues, file);
  return { ok: problems.every((problem) => problem.level === "warning"), problems };
}
