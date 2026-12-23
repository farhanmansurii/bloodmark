import assert from "node:assert/strict";
import { closest, search } from "./command/match.ts";
import { inUnit, numberIn, written } from "./command/values.ts";

const items = [
  { label: "Bold", words: "strong thick heavy weight" },
  { label: "Size of the letters", words: "font text large small" },
  { label: "Align left", words: "edges line up" },
  { label: "Align to the centre", words: "center middle line up horizontal" },
  { label: "Same space from left to right", words: "distribute spread even gap horizontal" },
  { label: "Export PDF", words: "save download print" },
  { label: "Line", words: "rule stroke add" },
  { label: "Text: hello", text: "Mira Sen, José Fernandes", weight: 0.9 },
];
const best = (query) => search(items, query)[0]?.label;

assert.equal(best("distribute"), "Same space from left to right", "another word for it");
assert.equal(best("distribte"), "Same space from left to right", "another word with a slip");
assert.equal(best("algin left"), "Align left", "two letters the wrong way round");
assert.equal(best("exoprt"), "Export PDF");
assert.equal(best("boold"), "Bold", "one letter too many");
assert.equal(best("ep"), "Export PDF", "first letters");
assert.equal(best("line"), "Line", "the whole name wins");
assert.equal(best("left align"), "Align left", "any order");
assert.equal(best("make it bold"), "Bold", "words that say nothing");
assert.equal(best("mira sen"), "Text: hello", "what is written in it");
assert.equal(best("jose"), "Text: hello", "without the accent");
assert.deepEqual(search(items, "xyz"), []);
assert.deepEqual(search([{ label: "Red" }, { label: "Rename the document" }], "red").map(({ label }) => label), ["Red"], "no guess beside a sure thing");
assert.deepEqual(search(items, "put it in the centre of the paper"), []);
assert.equal(closest(items, "put it in the centre of the paper")[0].label, "Align to the centre", "some of the words");
assert.equal(search(items, " ").length, items.length);

const read = (query, unit) => { const typed = numberIn(query); return typed && [typed.rest, inUnit(typed, unit)]; };
assert.deepEqual(read("size 16", "pt"), ["size", 16]);
assert.deepEqual(read("size 16pt", "pt"), ["size", 16]);
assert.deepEqual(read("x 2 cm", "mm"), ["x", 20]);
assert.deepEqual(read("x20", "mm"), ["x", 20]);
assert.deepEqual(read("1 in wide", "mm"), ["wide", 25.4]);
assert.deepEqual(read("turn -45 degrees", "°"), ["turn", -45]);
assert.deepEqual(read("1,5", ""), ["", 1.5]);
assert.deepEqual(read("45°", "mm"), ["", null], "a turn is no length");
assert.equal(numberIn("a5"), null);
assert.equal(numberIn("page"), null);
assert.deepEqual([written(16, "pt"), written(45, "°"), written(0.5, "%"), written(3)], ["16 pt", "45°", "0.5%", "3"]);
console.log("match: ok");
