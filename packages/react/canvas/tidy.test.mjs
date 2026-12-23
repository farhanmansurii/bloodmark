import assert from "node:assert/strict";
import { gapOf, tidy, unitsOf } from "./tidy.ts";

const box = (x, y, w, h) => ({ x, y, w, h });
const near = (a, b) => assert.ok(Math.abs(a - b) < 0.01, `${a} is not ${b}`);
const again = (order) => { const next = tidy(order.to, true); next.to.forEach((one, i) => ["x", "y", "w", "h"].forEach((key) => near(one[key], order.to[i][key]))); };

// Five loose cards become a row: one line, one size, one space. Both ends stay.
const loose = [box(40, 100, 80, 60), box(140, 108, 84, 58), box(226, 96, 78, 63), box(345, 102, 81, 60), box(440, 99, 80, 57)];
const row = tidy(loose, true);
assert.equal(row.y.length, 1);
assert.deepEqual(new Set(row.to.map(({ y, w, h }) => `${y} ${w} ${h}`)), new Set(["100 80 60"]));
near(row.to[0].x, 40);
near(row.to[4].x + 80, 520);
near(gapOf(row.x), 20);
assert.equal(gapOf(row.y), null);
again(row);

// They can come in any order, and a column works in the same way. Without `equal` the sizes stay, and the right sides line up.
const column = tidy([box(60, 300, 40, 20), box(20, 100, 81, 20), box(40, 210, 60, 20)]);
assert.deepEqual(column.to.map(({ x, w }) => x + w), [100, 100, 100]);
near(gapOf(column.y), 80);
again(column);

// A grid with a short last row.
const grid = tidy([box(0, 0, 50, 40), box(62, 3, 50, 40), box(118, -2, 50, 40), box(1, 60, 50, 40), box(60, 58, 50, 40)]);
assert.deepEqual([grid.x.length, grid.y.length], [3, 2]);
near(grid.to[4].x, grid.to[1].x);
near(grid.to[4].y, grid.to[3].y);
again(grid);

// The bars of a chart stay as high as they are. Boxes that lie on each other get a space.
assert.deepEqual(tidy([box(0, 20, 10, 80), box(22, 10, 10, 90), box(39, 15, 10, 85)], true).to.map(({ h }) => h), [80, 90, 85]);
near(gapOf(tidy([box(0, 0, 50, 50), box(30, 2, 50, 50), box(70, 0, 50, 50)]).x), (3 * 72) / 25.4);
// Touching is an order too.
near(gapOf(tidy([box(0, 0, 50, 50), box(50, 0, 50, 50)]).x), 0);
// Words beside a picture are no grid.
assert.equal(tidy([box(0, 0, 100, 300), box(120, 0, 100, 20), box(120, 40, 100, 20), box(120, 80, 100, 20), box(300, 200, 20, 20), box(400, 280, 20, 20)]), null);

// The words on a card belong to the card.
assert.deepEqual(unitsOf([box(10, 10, 30, 10), box(0, 0, 100, 60), box(120, 0, 100, 60)]), [[1, 0], [2]]);

console.log("tidy ok");
