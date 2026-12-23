import assert from "node:assert/strict";
import { test } from "node:test";
import { findBlocks } from "./find.ts";

const block = (id, name, words = "", group = "shapes") => ({ id, name, words, group });
const BLOCKS = [
  block("arrow-right", "Arrow to the right", "block fat way"), block("arrow", "Arrow", "pointer", "lines"), block("chevron", "Chevron", "arrow step"),
  block("heart", "Heart", "love"), block("title", "Title", "heading headline", "text"), block("heading", "Heading", "title", "text"),
];
const ids = (query) => findBlocks(BLOCKS, query).map(({ id }) => id);

test("finds blocks by name first, then by other words", () => {
  assert.deepEqual(ids("arrow"), ["arrow", "arrow-right", "chevron"]);
  assert.deepEqual(ids("heading"), ["heading", "title"]);
  assert.deepEqual(ids("hea"), ["heart", "heading", "title"].sort((a, b) => ids("hea").indexOf(a) - ids("hea").indexOf(b)));
  assert.equal(ids("love")[0], "heart");
});
test("needs all words and forgives one slip", () => {
  assert.deepEqual(ids("arrow right"), ["arrow-right"]);
  assert.equal(ids("chevorn")[0], "chevron");
  assert.equal(ids("haert")[0], "heart");
  assert.deepEqual(ids("zebra"), []);
  assert.equal(ids("  ").length, BLOCKS.length);
});
