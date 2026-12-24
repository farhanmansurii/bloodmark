import assert from "node:assert/strict";
import { test } from "node:test";
import { carry, partsOf, put, valueAt } from "./values.ts";

test("keeps what people typed when the placeholders change", () => {
  const fresh = { total: "1", to: { name: "Ada" }, lines: [{ a: "x" }, { a: "y" }] };
  const typed = put({ ...put(fresh, "to.name", "Zoë"), lines: [{ a: "x" }, { a: "q" }, { a: "z" }] }, "total", "9");
  assert.equal(valueAt(typed, "lines[2].a"), "z");
  assert.deepEqual(carry({ ...fresh, date: "4 May" }, typed, new Set(["lines"])), { ...typed, date: "4 May" });
  // Rows that stand on the page one by one cannot become more.
  assert.equal(carry(fresh, typed, new Set()).lines.length, 2);
  assert.deepEqual(partsOf(fresh), { values: ["total", "to.name"], lists: [{ path: "lines", rows: fresh.lines }] });
});
