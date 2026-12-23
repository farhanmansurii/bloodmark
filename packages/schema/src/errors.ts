import type { z } from "zod";

export interface FriendlyError {
  /** Dotted/bracketed path, e.g. `pages[0].elements[2].fill`. */
  path: string;
  message: string;
}

type RawIssue = z.core.$ZodIssue;

/** Turn a Zod issue path into a readable string. */
export function formatPath(path: readonly PropertyKey[]): string {
  let out = "";
  for (const segment of path) {
    if (typeof segment === "number") {
      out += `[${segment}]`;
    } else {
      const key = String(segment);
      out += out.length > 0 ? `.${key}` : key;
    }
  }
  return out.length > 0 ? out : "(root)";
}

function describeInput(input: unknown): string | undefined {
  if (input === undefined) return undefined;
  if (
    input === null ||
    typeof input === "string" ||
    typeof input === "number" ||
    typeof input === "boolean"
  ) {
    return JSON.stringify(input);
  }
  return `a ${typeof input}`;
}

function isRootTypeMismatch(issue: RawIssue): boolean {
  return issue.code === "invalid_type" && issue.path.length === 0;
}

function valueAtPath(root: unknown, path: readonly PropertyKey[]): unknown {
  let current: unknown = root;
  for (const segment of path) {
    if (current === null || typeof current !== "object") return undefined;
    current = (current as Record<PropertyKey, unknown>)[segment];
  }
  return current;
}

function collect(
  issue: RawIssue,
  prefix: readonly PropertyKey[],
  out: FriendlyError[],
  rootInput: unknown,
): void {
  const path = [...prefix, ...issue.path];

  if (issue.code === "invalid_union") {
    if (issue.discriminator !== undefined) {
      const options =
        "options" in issue && Array.isArray(issue.options)
          ? issue.options
          : [];
      const receivedValue =
        issue.input !== undefined ? issue.input : valueAtPath(rootInput, path);
      const received = describeInput(receivedValue);
      const suffix = received ? ` (received ${received})` : "";
      const expected = options.length > 0 ? options.join(", ") : "a valid value";
      out.push({
        path: formatPath(path),
        message: `Invalid value for "${issue.discriminator}": expected one of ${expected}${suffix}`,
      });
      return;
    }

    const branches = (issue.errors ?? []).filter(
      (branch) => branch.length > 0,
    );
    if (branches.length === 0) {
      out.push({
        path: formatPath(path),
        message: issue.message || "Invalid input",
      });
      return;
    }

    // Prefer branches that matched the input's shape and failed on a real
    // constraint (e.g. a negative number) over branches that merely rejected
    // the input's top-level type (e.g. the string branch of a number prop).
    const meaningful = branches.filter((branch) =>
      branch.some((child) => !isRootTypeMismatch(child)),
    );
    const chosen = meaningful.length > 0 ? meaningful : branches;
    for (const branch of chosen) {
      for (const child of branch) collect(child, path, out, rootInput);
    }
    return;
  }

  out.push({ path: formatPath(path), message: issue.message });
}

/** Convert raw Zod issues into friendly `{ path, message }` pairs. */
export function issuesToFriendlyErrors(
  issues: readonly RawIssue[],
  rootInput?: unknown,
): FriendlyError[] {
  const raw: FriendlyError[] = [];
  for (const issue of issues) collect(issue, [], raw, rootInput);

  // Collapse duplicate paths so one field produces one friendly error.
  const byPath = new Map<string, string[]>();
  for (const error of raw) {
    const messages = byPath.get(error.path) ?? [];
    if (!messages.includes(error.message)) messages.push(error.message);
    byPath.set(error.path, messages);
  }
  return [...byPath.entries()].map(([path, messages]) => ({
    path,
    message: messages.join("; "),
  }));
}

/** Render friendly errors as a multi-line string. */
export function formatErrors(errors: readonly FriendlyError[]): string {
  return errors.map((error) => `${error.path}: ${error.message}`).join("\n");
}

export class DocumentValidationError extends Error {
  readonly errors: FriendlyError[];

  constructor(errors: FriendlyError[]) {
    super(`Invalid document:\n${formatErrors(errors)}`);
    this.name = "DocumentValidationError";
    this.errors = errors;
  }
}
