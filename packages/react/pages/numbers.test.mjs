import assert from "node:assert/strict";
import { test } from "node:test";
import { countsOf, whole } from "./numbers.ts";

const said = (pages) => countsOf(pages).map(({ page, pages: all }) => `${page} of ${all}`).join(", ");

test("a page with a number starts to count again, and the count of all ends before it", () => {
  assert.equal(said([{}, {}, {}]), "1 of 3, 2 of 3, 3 of 3");
  assert.equal(said([{}, { number: 1 }, {}, {}]), "1 of 1, 1 of 3, 2 of 3, 3 of 3");
  assert.equal(said([{ number: 7 }, {}, { number: 1 }]), "7 of 8, 8 of 8, 1 of 1");
});

test("a page alone keeps its head and its numbers, and a plain one has no head", () => {
  const every_page = { elements: [{ type: "text", paragraphs: [{ runs: [{ type: "page", bold: true }, { text: ' of "type":"pages" ' }, { type: "pages" }] }] }] };
  const doc = { version: 1, every_page, pages: [{ plain: true, elements: [] }, { elements: [] }, { elements: [{ type: "rect" }] }] };
  assert.deepEqual(whole(doc, 0), { elements: [] });
  assert.deepEqual(whole(doc, 2), { elements: [{ type: "text", paragraphs: [{ runs: [{ text: "3", bold: true }, { text: ' of "type":"pages" ' }, { text: "3" }] }] }, { type: "rect" }] });
});
