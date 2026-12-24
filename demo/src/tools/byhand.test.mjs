import assert from "node:assert/strict";
import { test } from "node:test";
import { byHand } from "./byhand.ts";

const rect = (x, y, w, h, more) => ({ type: "rect", x, y, w, h, fill: "#112233", ...more });
const list = (...elements) => byHand({ pages: [{ size: [600, 800], elements }] }).pages[0].elements;

test("shapes that touch become one drawing, and texts stay on their own", () => {
  const text = { type: "text", x: 1, y: 1, text: "a" }, far = rect(400, 400, 9, 9), a = rect(10, 10, 20, 20), b = { type: "path", d: "M 31 12L 40 12L 40 20Z" };
  assert.deepEqual(list(a, far, b, text, rect(12, 12, 5, 5)), [{ type: "group", name: "Drawing", elements: [a, b] }, far, text, rect(12, 12, 5, 5)]);
});
test("a large panel stays apart and keeps its place in the order", () => {
  const panel = rect(0, 100, 600, 60), a = rect(10, 90, 20, 20), b = rect(12, 110, 20, 20);
  assert.deepEqual(list(a, panel, b), [a, panel, b]);
});
test("only a plain sheet over the whole page hides what is under it", () => {
  const under = { type: "text", x: 1, y: 1, text: "old" }, sheet = rect(0, 0, 600, 800), glass = rect(0, 0, 600, 800, { opacity: 0.5 });
  assert.deepEqual(list(under, sheet), [sheet]);
  assert.deepEqual(list(under, glass), [under, glass]);
});
