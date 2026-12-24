import type { z } from "zod";

/** The same shape as the problems of the engine. */
export interface Problem {
  /** An error stops the PDF, a warning does not. */
  level: "error" | "warning";
  code: "bad_version" | "wrong_kind" | "bad_type" | "missing_key" | "unknown_key" | "bad_value";
  in: "template";
  /** Like `pages[0].elements[2].fill`. Empty for the whole file. */
  path: string;
  message: string;
}

type Issue = z.core.$ZodIssue;
type Path = readonly PropertyKey[];

const TYPES: Record<string, string> = {
  number: "a number",
  int: "a whole number",
  string: "a text",
  boolean: "true or false",
  array: "a list",
  tuple: "a list",
  object: "an object",
  record: "an object",
};

/** What would be right in this place, in words. */
function fits(issue: Issue): string[] {
  switch (issue.code) {
    case "invalid_type":
      // Texts with a form of their own bring their own words.
      return [
        issue.message.startsWith("Invalid")
          ? (TYPES[issue.expected] ?? issue.expected)
          : issue.message,
      ];
    case "invalid_value":
      return issue.values.map((value) => JSON.stringify(value));
    case "invalid_union":
      // Only the unions that look at `type` or `kind` have options.
      return ("options" in issue ? (issue.options ?? []) : [])
        .filter(Boolean)
        .map((name) => JSON.stringify(name));
    case "too_small":
    case "too_big": {
      const size = issue.code === "too_small" ? issue.minimum : issue.maximum;
      const least = issue.code === "too_small" ? "at least" : "at most";
      if (issue.origin === "string") return ["a text that is not empty"];
      if (issue.origin === "number")
        return [`a number ${issue.inclusive ? `of ${least}` : "above"} ${size}`];
      return [
        size === 1
          ? "a list that is not empty"
          : `a list with ${issue.exact ? "exactly" : least} ${size} entries`,
      ];
    }
    case "invalid_key":
      return issue.issues.flatMap(fits);
    default:
      return [issue.message];
  }
}

/** What each choice of a union says against a value. Empty for any other finding. */
const choicesOf = (issue: Issue): Issue[][] => (issue.code === "invalid_union" ? issue.errors : []);

const leavesOf = (issue: Issue): Issue[] => {
  const inner = choicesOf(issue).flat();
  return inner.length ? inner.flatMap(leavesOf) : [issue];
};

/** True when a text stands where a number belongs, and so on. */
const isOfAnotherKind = (issue: Issue, value: unknown): boolean =>
  issue.code === "invalid_type" ||
  issue.message.includes("{{") ||
  (issue.code === "invalid_union" && typeof value !== "string") ||
  (issue.code === "invalid_value" && typeof value !== typeof issue.values[0]);

/** True when the value has the right form and only something inside it is wrong. */
const isInside = (issue: Issue): boolean =>
  issue.path.length > 0 ||
  issue.code === "unrecognized_keys" ||
  choicesOf(issue).flat().some(isInside);

/** The types that only a template has, because filling takes them out. */
const isFilled = (type: unknown): boolean =>
  ["repeat", "if", "stack", "row"].includes(type as string);

function read(issue: Issue, parent: Path, input: unknown): Problem[] {
  const path = [...parent, ...issue.path];
  const problem = (
    level: Problem["level"],
    code: Problem["code"],
    at: Path,
    message: string,
  ): Problem => ({
    level,
    code,
    in: "template",
    path: at
      .map((part) => (typeof part === "number" ? `[${part}]` : `.${String(part)}`))
      .join("")
      .replace(/^\./, ""),
    message,
  });
  const value = path.reduce<unknown>(
    (here, part) => (here as Record<PropertyKey, unknown> | null)?.[part],
    input,
  );
  const wrongKind = (type: unknown, at: Path) =>
    problem("error", "wrong_kind", at, `A document cannot hold a "${type}".`);
  if (issue.code === "unrecognized_keys") {
    const { type } = value as { type?: unknown };
    // Only a page of a document has no `type` at all.
    if (issue.keys.includes("type") && isFilled(type)) return [wrongKind(type, [...path, "type"])];
    return issue.keys.map((key) =>
      problem("warning", "unknown_key", [...path, key], `The key "${key}" does nothing here.`),
    );
  }
  const near = choicesOf(issue).filter((choice) => choice.some(isInside));
  if (near.length) return near.flat().flatMap((inner) => read(inner, path, input));
  const key = path.at(-1);
  if (value === undefined) {
    return [
      problem("error", "missing_key", path.slice(0, -1), `The key "${String(key)}" is missing.`),
    ];
  }
  if (key === "type" && isFilled(value)) return [wrongKind(value, path)];
  const leaves = leavesOf(issue);
  const words = [...new Set(leaves.flatMap(fits))];
  const code =
    path[0] === "version"
      ? "bad_version"
      : path[0] === "kind"
        ? "wrong_kind"
        : leaves.every((leaf) => isOfAnotherKind(leaf, value))
          ? "bad_type"
          : "bad_value";
  return [
    problem(
      "error",
      code,
      path,
      `This must be ${words.join(", ").replace(/, (?=[^,]*$)/, " or ")}.`,
    ),
  ];
}

/** Turns what Zod found into problems. */
export function problemsOf(issues: readonly Issue[], input: unknown): Problem[] {
  const problems = issues.flatMap((issue) => read(issue, [], input));
  // Two choices can say the same thing.
  return [
    ...new Map(problems.map((problem) => [problem.path + problem.message, problem])).values(),
  ];
}
