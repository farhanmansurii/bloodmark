// node --experimental-strip-types packages/react/rows.test.mjs
import assert from "node:assert/strict";
import { nameOf } from "./names.ts";
import { doorsTo, rowsOf } from "./rows.ts";

const rect = (id) => ({ type: "rect", id });
const text = (id, words) => ({ type: "text", id, text: words });
const list = [
  text("t1", "First"), rect("rect_aaaaaaa1"), rect("rect_aaaaaaa2"), rect("rect-3"), rect("rect_aaaaaaa4"),
  rect("lighthouse"), rect("rect_aaaaaaa5"), { type: "group", id: "sky", elements: [rect("a1"), text("t2", "Inside")] },
];
const show = (rows) => rows.map((row) => `${" ".repeat(row.depth)}${row.els.length > 1 ? row.els.length : nameOf(row.els[0], String)}@${row.at}`);

// Four neighbours without a name share a row. A name of its own keeps an element out.
assert.deepEqual(show(rowsOf(list, new Set())), ["First@0", "4@1", "Rectangle: lighthouse@5", "Rectangle@6", "Group: sky@7"]);
// What is around an element opens, and the order stays the same.
assert.deepEqual(doorsTo(list, "rect-3"), ["run rect-3"]);
assert.deepEqual(doorsTo(list, "t2"), ["sky"]);
assert.equal(doorsTo(list, "nowhere"), null);
assert.deepEqual(show(rowsOf(list, new Set(["run rect-3", "sky"]))), [
  "First@0", "4@1", " Rectangle@1", " Rectangle@2", " Rectangle@3", " Rectangle@4", "Rectangle: lighthouse@5", "Rectangle@6", "Group: sky@7", " Rectangle@0", " Inside@1",
]);
console.log("rows ok");
