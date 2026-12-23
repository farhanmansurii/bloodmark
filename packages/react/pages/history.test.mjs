import assert from "node:assert/strict";
import { test } from "node:test";
import { changes, inWords, thin } from "./history.ts";

const text = (id, words, more = {}) => ({ type: "text", id, x: 0, y: 0, text: words, ...more });
const page = (id, elements, more = {}) => ({ size: "A4", id, elements, ...more });
const doc = (...pages) => ({ version: 1, kind: "document", pages });
const say = (before, after) => inWords(changes(before, after).what, (words) => words);

test("counts what changed, in the words of people", () => {
  const before = doc(page("a", [text("t1", "One"), text("t2", "Two"), text("t3", "Three")]), page("b", []));
  assert.equal(say(before, before), "");
  assert.equal(say(before, doc(page("a", [text("t1", "Uno"), text("t2", "Two"), text("t3", "Three")]), page("b", []))), "Text: Uno");
  const after = doc(page("a", [text("t1", "Uno"), text("t2", "Dos"), text("t3", "Tres")]), page("b", []), page("c", [text("t4", "Not counted")]));
  assert.equal(say(before, after), "3 texts, 1 new page");
  assert.equal(say(before, doc(page("a", [text("t1", "One")]))), "2 texts deleted, 1 page deleted");
  assert.equal(say(before, doc(page("b", []), page("a", before.pages[0].elements))), "Pages in another order");
  assert.equal(say(before, doc(page("a", before.pages[0].elements, { size: "A5" }), page("b", []))), "1 page with another look");
  assert.equal(say(before, doc(page("a", before.pages[0].elements.toReversed()), page("b", []))), "Elements in another order");
});

test("a group that moved is one group, one changed text in it is one text", () => {
  const group = (dx, word = "In") => ({ type: "group", id: "group_4f8k2m1x", elements: [text("g1", word, { x: dx }), { type: "rect", id: "g2", x: dx, w: 5 }] });
  assert.equal(say(doc(page("a", [group(0)])), doc(page("a", [group(9)]))), "Group: In");
  assert.equal(say(doc(page("a", [group(0)])), doc(page("a", [group(0, "Out")]))), "Text: Out");
});

test("an element that went to another page counts once, and shows where it is now", () => {
  const { what, spots } = changes(doc(page("a", [text("t1", "One")]), page("b", [])), doc(page("a", []), page("b", [text("t1", "One", { y: 5 })])));
  assert.deepEqual(what.counts, { text: 1 });
  assert.deepEqual(spots, { page: 1, ids: ["t1"] });
});

test("keeps many new versions and a few old ones", () => {
  const minute = 60_000;
  // Three months: a week of work, one version every five minutes for four hours each day.
  const times = Array.from({ length: 90 }, (_, day) => Array.from({ length: 48 }, (_, n) => (day * 24 * 60 + n * 5) * minute)).flat();
  let list = [];
  times.forEach((time, id) => {
    list.unshift({ id, time, ...(id === 100 ? { name: "Sent to Mira" } : {}) });
    const gone = thin(list, time);
    list = list.filter((one) => !gone.includes(one.id));
  });
  const now = times.at(-1);
  assert.equal(list.length, 51);
  assert.equal(list.at(-1).id, 0);
  assert.ok(list.some((one) => one.name));
  const older = (days) => list.filter((one) => now - one.time > days * 24 * 60 * minute).length;
  assert.ok(older(1) >= 20 && older(1) <= 40, `${older(1)} are older than a day`);
  assert.ok(older(30) >= 5, `${older(30)} are older than a month`);
});
