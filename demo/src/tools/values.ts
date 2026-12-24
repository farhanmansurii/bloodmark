/** Small helpers for the Data of a Template: reading, writing and keeping what people typed. */

const stepsOf = (path: string) => path.split(/[.[\]]+/).filter(Boolean);
export const valueAt = (data: unknown, path: string): unknown => stepsOf(path).reduce<any>((at, step) => at?.[step], data);

/** A copy of the data with another value at one place. */
export function put(data: unknown, path: string, value: unknown): any {
  const root = structuredClone(data) as any, steps = stepsOf(path), last = steps.pop()!;
  const at = steps.reduce((one, step) => one?.[step], root);
  if (at) at[last] = value;
  return root;
}

/** The new data, with the values that people typed before. A list in `growing` also keeps its length. */
export function carry(fresh: any, old: any, growing: Set<string>, path = ""): any {
  if (Array.isArray(fresh)) {
    if (!Array.isArray(old)) return fresh;
    const length = growing.has(path) ? old.length : fresh.length;
    return Array.from({ length }, (_, i) => carry(fresh[i] ?? blankRow(fresh[0]), old[i], growing));
  }
  if (fresh && typeof fresh === "object") return Object.fromEntries(Object.entries(fresh).map(([key, value]) => [key, carry(value, old?.[key], growing, path ? `${path}.${key}` : key)]));
  return typeof old === "string" ? old : fresh;
}
export const blankRow = (row: object) => Object.fromEntries(Object.keys(row).map((key) => [key, ""]));

type Row = Record<string, string>;
/** Single values with their paths, and lists of rows. */
export function partsOf(data: object, before = ""): { values: string[]; lists: { path: string; rows: Row[] }[] } {
  const values: string[] = [], lists: { path: string; rows: Row[] }[] = [];
  for (const [key, value] of Object.entries(data)) {
    const path = before + key;
    if (Array.isArray(value)) lists.push({ path, rows: value });
    else if (value && typeof value === "object") { const inner = partsOf(value, `${path}.`); values.push(...inner.values); lists.push(...inner.lists); }
    else values.push(path);
  }
  return { values, lists };
}
