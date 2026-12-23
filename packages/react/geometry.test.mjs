import assert from "node:assert/strict";
import { align, around, carry, corners, inverse, map, matrixOf, pathBox, photoPlace, pull, snap, spread, times } from "./geometry.ts";

const near = (actual, expected) => {
  for (const key of Object.keys(expected)) assert.ok(Math.abs(actual[key] - expected[key]) < 0.05, `${key}: ${actual[key]} is not ${expected[key]}`);
};
const box = { x: 10, y: 20, w: 100, h: 50 };

// The engine prints the point (100, 114.36) at (104.5, 88.8) after this turn.
const turned = matrixOf({ type: "text", x: 100, y: 100, transform: { rotate: 30, origin_x: 150, origin_y: 110 } });
near(map(turned, { x: 100, y: 114.36 }), { x: 104.5, y: 88.8 });
near(map(times(inverse(turned), turned), { x: 7, y: 9 }), { x: 7, y: 9 });
near(around(corners(box, matrixOf({ type: "rect", x: 10, y: 20, transform: { rotate: 90, origin_x: 60, origin_y: 45 } }))), { x: 35, y: -5, w: 50, h: 100 });

// Pull a handle: the other side stays, Shift keeps the proportions, a box can go through itself, a text cannot.
assert.deepEqual(pull(box, "se", 20, 10), { x: 10, y: 20, w: 120, h: 60 });
assert.deepEqual(pull(box, "nw", 20, 10), { x: 30, y: 30, w: 80, h: 40 });
assert.deepEqual(pull(box, "se", 100, 10, true), { x: 10, y: 20, w: 200, h: 100 });
assert.deepEqual(pull(box, "e", 100, 0, true), { x: 10, y: -5, w: 200, h: 100 });
assert.deepEqual(pull(box, "e", -130, 0), { x: -20, y: 20, w: 30, h: 50 });
assert.deepEqual(pull(box, "w", 130, 0, false, 12), { x: 98, y: 20, w: 12, h: 50 });
assert.deepEqual(carry({ x: 60, y: 45, w: 50, h: 25 }, box, { x: 0, y: 0, w: 50, h: 100 }), { x: 25, y: 50, w: 25, h: 50 });

const three = [{ x: 0, y: 0, w: 10, h: 10 }, { x: 70, y: 5, w: 30, h: 20 }, { x: 15, y: 40, w: 20, h: 10 }];
assert.deepEqual(align(three, "right").map((p) => p.x), [90, 0, 65]);
assert.deepEqual(align(three, "middle").map((p) => p.y), [20, 10, -20]);
assert.deepEqual(spread(three, "x").map((p) => p.x), [0, 0, 15]);

// A curve is smaller than the box around its control points.
near(pathBox([[{ kind: 1, p: [0, 0] }, { kind: 3, p: [0, 40, 100, 40, 100, 0] }]], [1, 0, 0, 1, 0, 0]), { x: 0, y: 0, w: 100, h: 30 });

near(photoPlace("cover", { w: 400, h: 200 }, { w: 100, h: 100 }, [0.75, 0.5]), { x: -0.75, y: 0, w: 2, h: 1 });
near(photoPlace("contain", { w: 400, h: 200 }, { w: 100, h: 100 }), { x: 0, y: 0.25, w: 1, h: 0.5 });
near(photoPlace("fill", { w: 400, h: 200 }, { w: 100, h: 100 }), { x: 0, y: 0, w: 1, h: 1 });

// Snap: the nearest side wins, the line reaches over both boxes, and only the lines that may move count.
assert.deepEqual(snap({ x: 12.5, y: 200, w: 40, h: 20 }, [box, { x: 14, y: 0, w: 10, h: 10 }], 5), { x: 1.5, y: 0, lines: [{ axis: "x", at: 14, from: 0, to: 220 }] });
assert.equal(snap({ x: 12, y: 200, w: 96, h: 20 }, [box], 5, { x: [1], y: [] }).x, 2);
assert.deepEqual(snap({ x: 40, y: 200, w: 40, h: 20 }, [box], 5), { x: 0, y: 0, lines: [{ axis: "x", at: 60, from: 20, to: 220 }] });
assert.deepEqual(snap({ x: 300, y: 200, w: 40, h: 20 }, [box], 5), { x: 0, y: 0, lines: [] });

console.log("geometry ok");
