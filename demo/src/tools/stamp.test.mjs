import assert from "node:assert/strict";
import { test } from "node:test";
import { numberElement, watermarkElement } from "./stamp.ts";

test("numbers from 5 count to the last number", () => {
  const at = { place: "left", top: false, from: 5, style: "1 / 9" };
  assert.deepEqual(numberElement(at, 0, 9, 595.28, 841.89), {
    type: "text", x: 24, y: 805.89, max_width: 547.28, align: "left", font_size: 10, text: "5 / 13",
  });
  assert.equal(numberElement(at, 8, 9, 595.28, 841.89).text, "13 / 13");
  assert.equal(numberElement({ ...at, style: "Page 1 of 9" }, 0, 9, 595.28, 841.89).text, "Page 5 of 13");
  assert.equal(numberElement({ ...at, style: "1" }, 2, 9, 595.28, 841.89).text, "7");
});

test("a number stands 24 pt from its edge, wherever it stands", () => {
  const top = numberElement({ place: "center", top: true, from: 1, style: "1" }, 0, 3, 400, 600);
  assert.equal(top.y, 24);
  assert.equal(top.x + top.max_width, 376);
  assert.equal(top.align, "center");
  const right = numberElement({ place: "right", top: false, from: 1, style: "1" }, 0, 3, 400, 600);
  assert.equal(right.y, 564);
  assert.equal(right.align, "right");
});

// The box around the turned word must lie on the page, in the middle.
function turned(box) {
  const angle = ((box.transform?.rotate ?? 0) * Math.PI) / 180, wide = box.max_width, tall = box.font_size * 1.2;
  return {
    w: Math.abs(wide * Math.cos(angle)) + Math.abs(tall * Math.sin(angle)),
    h: Math.abs(wide * Math.sin(angle)) + Math.abs(tall * Math.cos(angle)),
    cx: box.x + wide / 2, cy: box.y + tall / 2,
  };
}

test("a slanted watermark stays on a very wide page, and on a small one", () => {
  for (const [w, h, text] of [[1700, 400, "DRAFT"], [595.28, 841.89, "CONFIDENTIAL"], [200, 280, "COPY"]]) {
    const el = watermarkElement({ text, color: "#b3261e", opacity: 0.15, slanted: true }, w, h);
    const box = turned(el);
    assert.ok(box.w <= w && box.h <= h, `${text} on ${w}x${h}: ${box.w}x${box.h}`);
    assert.ok(Math.abs(box.cx - w / 2) < 0.02 && Math.abs(box.cy - h / 2) < 0.02);
    assert.equal(el.transform.rotate, -30);
    assert.equal(el.opacity, 0.15);
    assert.equal(el.color, "#b3261e");
  }
  const flat = watermarkElement({ text: "DRAFT", color: "#000000", opacity: 2, slanted: false }, 595.28, 841.89);
  assert.equal(flat.transform, undefined);
  assert.equal(flat.opacity, 1);
});
