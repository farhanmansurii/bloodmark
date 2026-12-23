import assert from "node:assert/strict";
import { changed, free, piecesOf } from "./words.ts";

const word = (text, x, y, w = 40) => ({ kind: 9, text, size: 10, color: "black", x, y: 800 - y, w, path: [] });
/** Letters of a font file come as a shape. */
const shape = (x, y, high = 7) => ({ kind: 13, text: "", color: "black", gradient: 0, path: [[x, y], [x + 20, y], [x + 20, y + high], [x, y + high]].map(([a, b]) => ({ kind: 2, p: [a, 800 - b] })) });
const page = (...ops) => ({ w: 600, h: 800, ops });

const before = page(word("4 days", 50, 100), word("12.5 km", 300, 100), word("Total", 50, 200), shape(300, 200));
assert.deepEqual(changed(before, page(...before.ops)), [], "the same print has no marks");

const typed = page(word("5 days", 50, 100), word("12.5 km", 300, 100), word("Total", 50, 200), shape(300, 200, 9));
assert.deepEqual(changed(before, typed).map(({ x, y }) => [x, Math.round(y)]), [[50, 91], [300, 200]], "the value and what is worked out from it");

const lower = page(...before.ops.slice(0, 2), word("Total", 50, 220), shape(300, 220));
assert.deepEqual(changed(before, lower), [], "what only moved is not new");

const story = page(word("It is", 50, 300), word("berth 14", 90, 300), word("and free for you", 140, 300), word("from May.", 50, 312));
const shorter = page(word("It is", 50, 300), word("berth 9", 90, 300), word("and free for you from", 135, 300), word("May.", 50, 312));
assert.deepEqual(changed(story, shorter).map(({ x }) => x), [90], "other line breaks are not new words");

const rows = (y) => page(...Array.from({ length: 14 }, (_, i) => word(`row ${i} ${y}`, 50, y + i * 20)));
assert.deepEqual(changed(rows(100), rows(120)), [], "no marks when all is different");
const list = (y, sum) => page(word(sum, 50, 60), ...Array.from({ length: 14 }, (_, i) => word(`row ${i}`, 50, y + i * 20)));
assert.deepEqual(changed(list(100, "14"), list(120, "15")), [], "no marks when the layout moved");

// The highest bar grows, so all the others get lower, and their numbers move with them.
const graph = (top, sum) => page(word(sum, 50, 60), ...Array.from({ length: 14 }, (_, i) => (i ? i : top)).flatMap((value, i) => [shape(i * 40, 300, (value / top) * 100), word(`${value}`, i * 40, 295 - (value / top) * 100)]));
assert.deepEqual(changed(graph(20, "111"), graph(25, "116")).map(({ x }) => x), [50, 0], "a new scale: only the sum and the new number");

assert.equal(free(before, 100, 40, 200), false);
assert.equal(free(before, 100, 100, 290), true, "between two words");
assert.equal(free(before, 150, 0, 600), true);
assert.equal(piecesOf(before).length, 4);
console.log("words ok");
