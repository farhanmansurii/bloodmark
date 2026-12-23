import assert from "node:assert/strict";
import { search } from "./fuzzy.ts";

const items = [
  { label: "Export PDF", words: "download save" },
  { label: "Open Report", words: "example" },
  { label: "Open Letter", words: "example" },
  { label: "Go to page 1" },
  { label: "Go to page 12" },
  { label: "Show in template", words: "find element" },
  { label: "Dark", words: "theme night mode" },
  { label: "Tidy up the JSON", words: "format indent pretty" },
];
const best = (query) => search(items, query)[0]?.label;

assert.equal(best("exp"), "Export PDF");
assert.equal(best("ep"), "Export PDF", "first letters");
assert.equal(best("save"), "Export PDF", "another word for it");
assert.equal(best("open"), "Open Report", "keeps the given order when two fit the same");
assert.equal(best("page 12"), "Go to page 12");
assert.equal(best("page 1"), "Go to page 1", "a whole word wins");
assert.equal(best("12"), "Go to page 12");
assert.equal(best("tmplt"), "Show in template", "skipped letters");
assert.equal(best("exprot"), "Export PDF", "two letters the wrong way round");
assert.equal(best("theme dark"), "Dark", "any order");
assert.deepEqual(search(items, "xyz"), []);
assert.equal(search(items, "").length, items.length);
console.log("fuzzy: ok");
