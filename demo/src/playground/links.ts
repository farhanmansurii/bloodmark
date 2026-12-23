/** The names in the formulas of a template, and the data that they stand for. */

type Scope = Record<string, string>;

const WORDS = new Set(["true", "false", "null"]);

/** The names in a formula, each with what follows it, such as `["lines", "[2].rate"]`. */
export function namesIn(expression: string): [string, string][] {
  const bare = expression.replace(/"(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'/g, " ");
  return [...bare.matchAll(/(?<![\w.])([A-Za-z_]\w*)((?:\.[A-Za-z_]\w*|\[[^\]]*\])*)(?![\w.]*\s*\()/g)]
    .filter(([, head]) => !WORDS.has(head))
    .map(([, head, rest]) => [head, rest]);
}

/** The same names as places in the data, without row numbers. In the scope, `day` can be `days[]`, and "" is a name without data. */
export function names(expression: string, scope: Scope): string[] {
  return namesIn(expression).filter(([head]) => scope[head] !== "").map(([head, rest]) => (scope[head] ?? head) + rest.replace(/\[[^\]]*\]/g, "[]"));
}
