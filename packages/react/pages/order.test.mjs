import assert from "node:assert/strict";
import { test } from "node:test";
import { gapAt, moved, pagesIn, pagesText, range, scaleFor } from "./order.ts";

const pages = ["a", "b", "c", "d", "e"].map((id) => ({ id }));
const order = (list) => list.map(({ id }) => id).join("");

test("pages go together to a gap, and gaps count in the order from before", () => {
  assert.equal(order(moved(pages, ["a"], 3)), "bcade");
  assert.equal(order(moved(pages, ["e"], 0)), "eabcd");
  assert.equal(order(moved(pages, ["d", "b"], 5)), "acebd");
  assert.equal(order(moved(pages, ["b", "c"], 2)), "abcde");
  assert.deepEqual(range(pages, "d", "b"), ["b", "c", "d"]);
});

test("a point finds the gap next to it, in a column and in rows", () => {
  const column = [0, 1, 2].map((i) => ({ x: 10, y: i * 100, w: 80, h: 90 }));
  assert.deepEqual(gapAt(column, { x: 0, y: -50 }, false), { gap: 0, line: { x: 10, y: 0, w: 80, h: 0 } });
  assert.deepEqual(gapAt(column, { x: 0, y: 140 }, false), { gap: 1, line: { x: 10, y: 95, w: 80, h: 0 } });
  assert.equal(gapAt(column, { x: 0, y: 900 }, false).gap, 3);
  const rows = [0, 1, 2, 3, 4].map((i) => ({ x: (i % 3) * 100, y: Math.floor(i / 3) * 200, w: 90, h: 190 }));
  assert.deepEqual(gapAt(rows, { x: 95, y: 20 }, true), { gap: 1, line: { x: 95, y: 0, w: 0, h: 190 } });
  // The end of a row and the start of the next one are the same gap, and the line stands where the pointer is.
  assert.deepEqual(gapAt(rows, { x: 290, y: 20 }, true), { gap: 3, line: { x: 290, y: 0, w: 0, h: 190 } });
  assert.deepEqual(gapAt(rows, { x: 0, y: 220 }, true), { gap: 3, line: { x: 0, y: 200, w: 0, h: 190 } });
  assert.equal(gapAt(rows, { x: 900, y: 900 }, true).gap, 5);
});

test("all pages fit into the room, down to a size that still shows something", () => {
  const page = { w: 600, h: 840 };
  const room = { w: 1000, h: 800 };
  const around = { w: 40, h: 60 };
  const scale = scaleFor(8, page, room, around, [120, 330]);
  const columns = Math.floor(room.w / (page.w * scale + around.w - 0.01));
  assert.ok(Math.ceil(8 / columns) * (page.h * scale + around.h) <= room.h + 0.01);
  assert.equal(scaleFor(1, page, room, around, [120, 330]) * 840, 330);
  // Too many: seven beside each other take the whole width.
  const small = scaleFor(500, page, room, around, [120, 330]);
  assert.ok(small * 840 >= 120);
  assert.equal(Math.round(7 * (page.w * small + around.w)), room.w);
});

test("people write pages as they would on paper", () => {
  assert.deepEqual(pagesIn("1-3, 5", 8), [0, 1, 2, 4]);
  assert.deepEqual(pagesIn(" 5 ; 3 – 1  2", 8), [0, 1, 2, 4]);
  assert.deepEqual(pagesIn("7-", 8), [6, 7]);
  assert.deepEqual(pagesIn("-2", 8), [0, 1]);
  for (const wrong of ["", "-", "0", "9", "2-9", "two", "1-2-3"]) assert.equal(pagesIn(wrong, 8), null, wrong);
  assert.equal(pagesText([0, 1, 2, 4, 6, 7]), "1-3, 5, 7-8");
});
