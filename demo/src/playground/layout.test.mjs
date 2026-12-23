import assert from "node:assert/strict";
import { anchorAt, arrange, nextBox, pointOf, resist, restAt } from "./layout.ts";

const A4 = { w: 595.28, h: 841.89 };
const edges = { side: 44, top: 30, gap: 60, bottom: 76 };
const room = { w: 988, h: 848 };

// Zoom keeps the point under the pointer, on a page and in the gap between two pages.
const small = arrange([A4, A4, A4], 0.8, room, edges, 2).places;
const large = arrange([A4, A4, A4], 3.1, room, edges, 2).places;
for (const y of [200, 725, 1300]) {
  const anchor = anchorAt(small, 0.8, 420, y);
  const back = pointOf(anchor, small, 0.8);
  assert.ok(Math.abs(back.x - 420) < 1e-9 && Math.abs(back.y - y) < 1e-9);
  assert.deepEqual(anchorAt(large, 3.1, pointOf(anchor, large, 3.1).x, pointOf(anchor, large, 3.1).y).page, anchor.page);
}

// What fits lies in the middle, and it does not scroll.
const plan = arrange([A4], 0.5, room, edges, 2);
assert.equal(plan.h, room.h);
assert.ok(Math.abs(plan.places[0].y - edges.top - (room.h - edges.bottom - plan.places[0].y - plan.places[0].h)) <= 1);
assert.ok(arrange([A4, A4], 1, room, edges, 2).places[0].y === edges.top);

// Arrow keys follow the columns of the page.
const box = (id, x, y, w, h = 12) => ({ id, x, y, w, h });
const boxes = [box("name", 36, 128, 90), box("site", 320, 128, 90), box("item", 44, 232, 200), box("qty", 330, 232, 50), box("total", 470, 340, 80)];
const go = (from, key, all = boxes) => nextBox(all.find((b) => b.id === from), all, key)?.id;
assert.equal(go("name", "ArrowRight"), "site");
assert.equal(go("name", "ArrowDown"), "item");
assert.equal(go("site", "ArrowDown"), "qty");
assert.equal(go("qty", "ArrowLeft"), "item");
assert.equal(go("name", "ArrowUp"), undefined);
const chart = [box("high 1", 10, 100, 8, 44), box("high 2", 25, 108, 8, 44), box("rain 2", 25, 300, 8, 10), box("rain 1", 10, 300, 8, 20)];
assert.equal(go("high 1", "ArrowDown", chart), "rain 1", "not the bar beside it");
assert.equal(go("high 1", "ArrowRight", chart), "high 2");
const cells = [0, 1].flatMap((row) => [0, 1, 2].map((column) => box(`${row}${column}`, column * 80, row * 20, 80, 20)));
assert.equal(go("01", "ArrowDown", cells), "11", "the cell in the same column");

// A sheet: a slow finger goes to the nearest stop, a flick to the next one, a hard flick all the way.
const stops = [130, 420, 740];
assert.equal(restAt(stops, 200, 0), 130);
assert.equal(restAt(stops, 300, 0), 420);
assert.equal(restAt(stops, 150, 500), 420, "a short flick up does not fall back");
assert.equal(restAt(stops, 700, -500), 420, "a short flick down does not fall back");
assert.equal(restAt(stops, 200, 2600), 740);
assert.equal(restAt(stops, 745, 900), 740, "nothing is above the last stop");
assert.equal(resist(300, 130, 740), 300, "1:1 between the ends");
assert.ok(resist(840, 130, 740) > 740 && resist(840, 130, 740) < 790);
assert.ok(resist(30, 130, 740) < 130 && resist(30, 130, 740) > 80);
console.log("layout: ok");
