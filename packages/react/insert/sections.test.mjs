import assert from "node:assert/strict";
import { test } from "node:test";
import { BLOCKS } from "./blocks.ts";
import { partsOf, SECTIONS } from "./sections.ts";

test("every block has its own id and stands once in a named group", () => {
  assert.equal(new Set(BLOCKS.map(({ id }) => id)).size, BLOCKS.length);
  const parts = SECTIONS.flatMap((section) => partsOf(section, BLOCKS));
  assert.deepEqual(parts.flatMap(({ list }) => list.map(({ id }) => id)).sort(), BLOCKS.map(({ id }) => id).sort());
  assert.deepEqual(parts.filter(({ title }) => title === "More"), []);
});
