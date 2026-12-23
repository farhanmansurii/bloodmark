import assert from "node:assert/strict";
import { distances, lineUp, marginOf } from "./smart.ts";

const box = (x, y, w, h) => ({ x, y, w, h });
const page = box(0, 0, 600, 800);
const around = (...others) => ({ page, margin: box(40, 40, 520, 720), others });
const spaces = ({ lines }) => lines.filter((line) => line.gap).map(({ axis, from, to }) => [axis, from, to]);

// The third card takes the space between the first two, and the other two spaces of the row show it.
const cards = around(box(50, 100, 80, 60), box(150, 100, 80, 60));
const third = lineUp(box(253, 104, 80, 60), cards, 6);
assert.deepEqual([third.x, third.y], [-3, -4]);
assert.deepEqual(spaces(third).filter(([axis]) => axis === "y"), [["y", 230, 250], ["y", 130, 150]]);

// Between two others it stops in the middle. The words on a card belong to the card.
const middle = lineUp(box(163, 300, 40, 20), around(box(50, 290, 50, 40), box(60, 300, 30, 10), box(260, 290, 50, 40)), 6);
assert.equal(middle.x, -3);
assert.deepEqual(spaces(middle).filter(([axis]) => axis === "y"), [["y", 100, 160], ["y", 200, 260]]);

// The nearest one wins: here a side is nearer than the same space.
assert.equal(lineUp(box(252, 304, 80, 60), around(box(50, 300, 80, 60), box(150, 300, 80, 60), box(253, 500, 90, 10)), 6).x, 1);

// A side stops where the box is as wide as another one.
const wide = lineUp(box(300, 300, 78, 33), cards, 6, { how: "size", own: { x: [1], y: [] } });
assert.equal(wide.x, 2);
assert.deepEqual(spaces(wide), [["y", 150, 230]]);
assert.equal(lineUp(box(300, 300, 78, 33), cards, 6, { how: "size", own: { x: [0], y: [] } }).x, -2);

// The margin tells how wide it is, on both sides.
assert.deepEqual(spaces(lineUp(box(43, 500, 100, 20), around(), 6)), [["y", 0, 40]]);
assert.deepEqual(spaces(lineUp(box(458, 500, 100, 20), around(), 6)), [["y", 560, 600]]);
assert.equal(marginOf([0, 46, 46, 46, 90, 90], page), 46);
assert.equal(Math.round(marginOf([], { w: 595, h: 842 }) / (72 / 25.4)), 15);

// Distances: to one beside and below, and to the page around.
assert.deepEqual(distances(box(10, 10, 20, 20), box(50, 60, 20, 20)), [
  { axis: "y", at: 20, from: 30, to: 50, gap: true }, { axis: "x", at: 50, from: 20, to: 60, thin: true },
  { axis: "x", at: 20, from: 30, to: 60, gap: true }, { axis: "y", at: 60, from: 20, to: 50, thin: true },
]);
assert.deepEqual(distances(box(50, 100, 100, 100), page).map(({ from, to }) => [from, to]), [[0, 50], [150, 600], [0, 100], [200, 800]]);

console.log("smart lines ok");
